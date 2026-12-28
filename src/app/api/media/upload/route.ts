import { compressVideo } from "@/lib/videoCompress";
import { optimizeImage } from "@/lib/mediaImages";
import { MediaUploadError, readMediaForm, sniffMediaUpload } from '@/lib/mediaUploadServer';
import { NextResponse } from 'next/server';
import { getAdminContext, hasPermission, unauthorized, forbidden, logServerActivity } from '@/lib/serverAuthz';
import {
    getStorageConfig, validateKey, uploadObject, MAX_GALLERY_UPLOAD_BYTES,
    extFor,
} from '@/lib/objectStorage';
import { storeImage } from '@/lib/imageStorage';
import { mediaUrl as deliveryUrl } from '@/lib/mediaVariants';
import { generateVideoThumbnail } from '@/lib/videoThumbnail';

export const dynamic = 'force-dynamic';

/** Approved upload namespaces for B2 object keys. */
const ALLOWED_PATHS = [
    'profiles',
    'avatars',
    'team_profiles',
    'gallery',
    'event-covers',
    'event-images',
    'resources',
    'resources/pdfs',
    'resources/images',
    'resource-thumbnails',
] as const;

type AllowedPath = typeof ALLOWED_PATHS[number];

function isValidPath(path: string): path is AllowedPath {
    return ALLOWED_PATHS.includes(path as AllowedPath);
}

function sanitizeFilename(name: string): string {
    return name.replace(/[^\w.-]+/g, '-').slice(0, 80).replace(/^[.-]+/, '') || 'file';
}

/**
 * Admin media upload to Backblaze B2. Serves every approved namespace
 * (profiles, avatars, team_profiles, gallery, event-covers, event-images,
 * resources, resource-thumbnails).
 *
 * Authorize the selected namespace server-side. Personal images are isolated
 * by the verified UID, never a folder supplied by the browser.
 *
 * Content is validated by magic bytes; the browser's MIME type is ignored.
 * Object keys are server-generated `<path>/<uuid>-<safeName><ext>` so an
 * upload can never overwrite another admin's object.
 *
 * Returns a private-bucket-safe delivery URL (/api/gallery/media?key=…).
 */
export async function POST(request: Request) {
    const started = performance.now();
    try {
        // Authentication + authorization (server-side; never client-checked).
        const ctx = await getAdminContext(request);
        if (!ctx) return unauthorized();
        const onboarding = ctx.scope === 'onboarding' && ctx.role !== 'pending';
        if (!ctx.isAdmin && !ctx.isExCore && !onboarding) return forbidden('approved account');

        const authorized = performance.now();
        const { file, value: path } = await readMediaForm(request, 'path');
        const received = performance.now();

        // Validate namespace
        if (!isValidPath(path)) {
            return NextResponse.json({
                error: `Invalid upload path. Allowed: ${ALLOWED_PATHS.join(', ')}`
            }, { status: 400 });
        }

        const personal = ['profiles', 'avatars', 'team_profiles'].includes(path);
        const eventImage = path === 'event-images' || path === 'event-covers';
        const resource = path === 'resource-thumbnails' || path === 'resources' || path.startsWith('resources/');
        if (personal) {
            if (!/^[\w-]{1,64}$/.test(ctx.uid || '') ||
                (ctx.isExCore && path === 'team_profiles') || (onboarding && path !== 'team_profiles')) {
                return forbidden('personal image');
            }
        } else if (eventImage) {
            if (!['gallery.manage', 'events.manage', 'events.create', 'events.edit'].some(grant => hasPermission(ctx, grant))) return forbidden('event image upload');
        } else if (resource) {
            if (!hasPermission(ctx, 'gallery.manage') && !hasPermission(ctx, 'resources.manage')) return forbidden('resources.manage');
        } else if (!hasPermission(ctx, 'gallery.manage')) {
            return forbidden('gallery.manage');
        }

        // Read and sniff real content — never trust the browser-provided type.
        const bytes = await file.arrayBuffer();
        const buf = Buffer.from(bytes);
        const sniffed = await sniffMediaUpload(buf);
        if (!sniffed) {
            return NextResponse.json({ error: 'Unsupported file content (jpg/png/gif/webp/avif/mp4/webm/pdf only).' }, { status: 400 });
        }

        const imageOnly = (eventImage && !hasPermission(ctx, 'gallery.manage')) || ['profiles', 'avatars', 'team_profiles', 'resource-thumbnails', 'resources/images'].includes(path);
        if ((imageOnly && sniffed.type !== 'image') || (path === 'resources/pdfs' && sniffed.type !== 'pdf')) {
            return NextResponse.json({ error: 'File type is not allowed for this upload path.' }, { status: 400 });
        }

        const validated = performance.now();
        const video = sniffed.type === 'video' ? await compressVideo(buf, sniffed.contentType, false) : null;
        const normalized = video?.data?.length && video.data.length <= MAX_GALLERY_UPLOAD_BYTES;
        const optimized = sniffed.type === 'image'
            ? sniffed.contentType === 'image/gif' ? { data:buf, contentType:sniffed.contentType } : await optimizeImage(buf, path)
            : normalized && video?.data ? { data: video.data, contentType: video.contentType }
            : { data: buf, contentType: sniffed.contentType };

        // Server-generated, traversal-proof object key: {path}/{uuid}-{safeName}{ext}
        const safeName = sanitizeFilename(file.name.replace(/\.[^.]+$/, ''));
        const ext = extFor(optimized.contentType) || extFor(sniffed.contentType) || '.bin';
        const folder = personal ? `${path}/${ctx.uid}` : path;
        const isImage = sniffed.type === 'image';
        const restricted = path === 'avatars' || onboarding;
        const key = `${folder}/${isImage ? `managed-v1-${restricted ? 'private-' : ''}` : ''}${crypto.randomUUID()}-${safeName}${ext}`;
        if (!validateKey(key)) {
            return NextResponse.json({ error: 'Generated object key failed validation.' }, { status: 500 });
        }

        const timing: Record<string, number> = { auth:authorized-started, multipart:received-authorized, validate:validated-received, optimize:performance.now()-validated };
        const config = isImage ? null : getStorageConfig();
        if (!isImage && !config) return NextResponse.json({ error:'Video/PDF storage is not configured.' }, { status:503 });
        if (config) await uploadObject(config, key, optimized.data, optimized.contentType);
        else await storeImage({ visibility:restricted ? 'restricted' : 'public', key, bytes:optimized.data, contentType:optimized.contentType, timing });
        const mediaUrl = deliveryUrl(key);
        let videoThumbnailKey: string | undefined;
        if (sniffed.type === 'video' && config) {
            try {
                const thumb = await generateVideoThumbnail(buf, sniffed.contentType);
                if (thumb) {
                    const thumbKey = `${path}/managed-v1-${crypto.randomUUID()}-${safeName}-thumb${thumb.ext}`;
                    if (validateKey(thumbKey)) {
                        await storeImage({ visibility:'public', key:thumbKey, bytes:thumb.data, contentType:thumb.contentType });
                        videoThumbnailKey = thumbKey;
                    }
                }
            } catch {
                // Thumbnail generation is best-effort; the video itself still uploads.
                console.warn('Video thumbnail generation skipped.');
            }
        }

        const auditStarted = performance.now();
        await logServerActivity(ctx.uid, ctx.name, 'Uploaded media', { namespace: path, contentType: optimized.contentType, key });

        // Return the original profile/media delivery URL, not the derivative.

        return NextResponse.json({ url: mediaUrl, key, ...(video ? {processingStatus: normalized && videoThumbnailKey ? 'done' : 'partial'} : {}), ...(videoThumbnailKey ? { thumbnailKey: videoThumbnailKey } : {}) }, { status: 200, ...(isImage ? { headers: {
            'Server-Timing': Object.entries({ ...timing, audit:performance.now()-auditStarted }).map(([name, duration]) => `${name};dur=${duration.toFixed(1)}`).join(', '),
        } } : {}) });

    } catch (error) {
        if (error instanceof MediaUploadError) return NextResponse.json({ error: error.message }, { status: error.status });
        console.error('Media upload failed.');
        return NextResponse.json({ error: 'Upload failed. Please try again.' }, { status: 500 });
    }
}
