import { cookies } from 'next/headers';
import { managedImageKey, getPublicImageUrl, readRestrictedImage } from '@/lib/imageStorage';
import { sessionAccount, SESSION_COOKIE } from '@/lib/workspaceSession';
import { getAdminFirestore } from '@/lib/firebaseAdmin';
import { projectTeamCard } from '@/services/teamProjection';
import { getAdminContext, hasPermission } from "@/lib/serverAuthz";
import { deliveryHeaders, resolveMediaRange } from "@/lib/mediaDelivery";
import { canShareDelivery, DELIVERY_VARY, privateHeaders, PRIVATE_NO_STORE, PUBLIC_MEDIA } from "@/lib/cachePolicy";
import { isPublicMedia, isPublishedDirectoryPhoto } from "@/lib/publicMedia";
import { isDirectoryPhotoKey } from "@/lib/directoryPhoto";
import { PUBLIC_STASH } from "@/lib/cachePolicy";
import { isRestrictedRecoveryKey } from "@/lib/storageValidation";
import { getStorageConfig, streamObject, headObject, validateKey } from "@/lib/objectStorage";

/**
 * Delivery path for media stored on the private Backblaze B2 bucket. The
 * bucket itself is never exposed; this route reads the object server-side and
 * streams it with correct content type / cache headers.
 *
 * A valid storage key preserves existing delivery access, not shared-cache
 * eligibility. Only a public Firestore reference can grant that eligibility.
 *
 * HTTP Range requests are supported so video/audio implementations can seek.
 */
export async function GET(request: Request) {
    try {
        return await deliver(request);
    } catch {
        return Response.json({ error:'Media storage is temporarily unavailable.' }, { status:503, headers:privateHeaders });
    }
}

async function deliver(request: Request) {
    const fail = (error: string, status: number) => Response.json({ error }, { status, headers: privateHeaders });
    const { search, searchParams } = new URL(request.url);
    const keys = searchParams.getAll("key");
    const key = keys[0];
    if (keys.length !== 1 || !validateKey(key)) return fail("Invalid object key.", 400);

    if (managedImageKey(key)) {
        try {
            const [folder, owner, name] = key.split('/');
            if (name?.startsWith('managed-v1-private-')) {
                // The onboarding original stays server-only. Once the staff directory
                // actually publishes this exact portrait, the same alias can serve it.
                const account = await getAdminContext(request) ?? await sessionAccount((await cookies()).get(SESSION_COOKIE)?.value);
                if (account?.uid !== owner) {
                    if (folder !== 'team_profiles') return fail('Item not found.', 404);
                    const db = getAdminFirestore();
                    const profile = (await db.collection('admins').doc(owner).get()).data();
                    const url = `/api/gallery/media?key=${encodeURIComponent(key)}`;
                    if (!profile || projectTeamCard(profile, 0)?.photoURL !== url) {
                        const linked = await db.collection('ex_core_members').where('linkedUserId', '==', owner).limit(2).get();
                        if (!linked.docs.some(member => member.get('photoURL') === url)) return fail('Item not found.', 404);
                    }
                }
                const image = await readRestrictedImage(key);
                if (!image) return fail('Item not found.', 404);
                const headers = deliveryHeaders(image.contentType, key.split('/').at(-1)!, true);
                headers.set('Cache-Control', PRIVATE_NO_STORE);
                headers.set('Vary', DELIVERY_VARY);
                return new Response(image.body, { headers });
            }
            const target = await getPublicImageUrl(key);
            return target ? new Response(null, { status:307, headers:{ ...privateHeaders, Location:target.href } })
                : fail('Item not found.', 404);
        } catch (error) {
            console.warn('Managed image delivery failed:', (error as { code?: string })?.code ?? (error as Error)?.name);
            return fail('Image storage is unavailable.', 503);
        }
    }
    const directoryPhoto = isDirectoryPhotoKey(key);
    if (directoryPhoto && !await isPublishedDirectoryPhoto(key)) return fail("Item not found.", 404);
    const recovery = isRestrictedRecoveryKey(key);
    if (recovery) {
        const ctx = await getAdminContext(request);
        if (!ctx?.isAdmin || !hasPermission(ctx, "gallery.manage")) {
            return new Response(null, { status: 403, headers: privateHeaders });
        }
    }
    const config = getStorageConfig();
    if (!config) {
        return fail("Media object storage is not configured on this server.", 503);
    }

    const range = request.headers.get("range");
    let selection = null;
    if (range !== null) {
        const head = await headObject(config, key);
        const size = head?.contentLength;
        if (size === undefined) return fail("Item not found.", 404);
        selection = resolveMediaRange(range, size);
        if (!selection) {
            return new Response(null, { status: 416, headers: { ...privateHeaders, "Content-Range": `bytes */${size}`, "Accept-Ranges": "bytes" } });
        }
    }

    let object = await streamObject(config, key, selection?.request);
    // A provider without range support may still return a full 200.
    if (!object && selection) object = await streamObject(config, key);
    if (!object) return fail("Item not found.", 404);

    const headers = deliveryHeaders(object.contentType, key.split("/").pop() || "media");
    headers.set("Accept-Ranges", "bytes");
    const partial = object.contentRange !== undefined;
    if (partial ? !selection || object.contentRange !== selection.response || object.contentLength !== selection.length
        : selection && object.contentLength !== selection.size) {
        await object.body.cancel();
        return fail("Unexpected storage response.", 502);
    }
    if (partial && selection) headers.set("Content-Range", selection.response);
    if (object.contentLength !== undefined) headers.set("Content-Length", String(object.contentLength));
    headers.set("Vary", DELIVERY_VARY);
    const cacheable = !partial && !recovery && canShareDelivery(request) &&
        search === `?key=${encodeURIComponent(key)}` && headers.get("Content-Disposition")?.startsWith("inline;") &&
        !!object.contentLength && (directoryPhoto || await isPublicMedia(key));
            headers.set("Cache-Control", cacheable ? (directoryPhoto ? PUBLIC_STASH : PUBLIC_MEDIA) : PRIVATE_NO_STORE);
    return new Response(object.body, { status: partial ? 206 : 200, headers });
}