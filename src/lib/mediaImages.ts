import sharp from "sharp";
import { buildGalleryKey } from '@/lib/objectStorage';
import { removeManagedImage, storeImage } from '@/lib/imageStorage';
import { galleryPhoto, mediaUrl } from "@/lib/mediaVariants";

// Share slots across route bundles. Bound queued buffers as well as native work.
const globalState = globalThis as typeof globalThis & { __reluImageJobs?: number };
async function withImageSlot<T>(job: () => Promise<T>) {
    if ((globalState.__reluImageJobs ?? 0) >= 3) throw new Error("Image workers busy");
    globalState.__reluImageJobs = (globalState.__reluImageJobs ?? 0) + 1;
    try { return await job(); } finally { globalState.__reluImageJobs--; }
}

/** Sharp drops EXIF/XMP/ICC by default. Never fall back to unchecked source bytes. */
export function optimizeImage(bytes: Buffer, path: string) {
    return withImageSlot(async () => {
        const image = sharp(bytes, { limitInputPixels: 64 * 1024 * 1024, failOn: "error", animated: true });
        const metadata = await image.metadata();
        const animated = (metadata.pages ?? 1) > 1;
        const profile = ["profiles", "avatars", "team_profiles"].includes(path);
        const gallery = path === "gallery" && !animated;
        const limits: Record<string, number> = {
            "directory-portraits": 256, profiles: 512, avatars: 512, team_profiles: 512,
            alumini: 640, "resource-thumbnails": 640, "resources/images": 1440,
            "event-covers": 1600, "event-images": 1600,
        };
        const max = animated ? Math.min(limits[path] ?? 960, 960) : limits[path] ?? (gallery ? 2560 : 1920);
        if (!animated) image.autoOrient();
        image.resize(max, max, { fit: "inside", withoutEnlargement: true });
        const jpeg = gallery && !metadata.hasAlpha;
        const encoded = jpeg ? image.jpeg({ quality: 88, progressive: true })
            : image.webp({ quality: profile ? 84 : 86, effort: 3, alphaQuality: 100,
                ...(animated ? { loop: metadata.loop, delay: metadata.delay } : {}) });
        // Try the preferred lossless rendition first; skip the lossy encode when it wins.
        if (!animated && metadata.format === "png" && metadata.hasAlpha &&
            Math.max(metadata.width, metadata.height) <= max) {
            const lossless = await sharp(bytes, { limitInputPixels: 64 * 1024 * 1024 })
                .autoOrient().webp({ lossless: true, effort: 3 }).toBuffer({ resolveWithObject: true });
            if (lossless.data.length < bytes.length) return { data:lossless.data, width:lossless.info.width,
                height:lossless.info.height, animated:false, ext:'.webp', contentType:'image/webp' };
        }
        const { data, info } = await encoded.toBuffer({ resolveWithObject: true });
        return { data, width: info.width, height: info.height, animated,
            ext: jpeg ? ".jpg" : ".webp", contentType: jpeg ? "image/jpeg" : "image/webp" };
    });
}

export async function publishPhoto(eventId: string, bytes: Buffer, contentType?: string, timing?: Record<string, number>) {
    if (contentType === 'image/gif') {
        const raw = buildGalleryKey(eventId, 'animation', '.gif');
        if (!raw) throw new Error('Invalid photo key');
        const key = raw.replace(/([^/]+)$/, 'managed-v1-$1');
        if (timing) timing.optimize = 0;
        await storeImage({ visibility:'public', key, bytes, contentType, timing });
        return { key, url:mediaUrl(key), storedSize:bytes.length, contentType };
    }
    const processing = performance.now();
    const image = await optimizeImage(bytes, "gallery");
    const name = image.animated ? "animation" : `r1-${image.width}x${image.height}`;
    const raw = buildGalleryKey(eventId, name, image.ext);
    if (!raw) throw new Error("Invalid photo key");
    const key = raw.replace(/([^/]+)$/, "managed-v1-$1");
    const variants = galleryPhoto(key)?.variants ?? [];
    // Resize the already oriented, bounded master, never the large source again.
    const { previews, blurDataURL } = await withImageSlot(async () => {
        const previews = [];
        for (const variant of variants) {
            const data = await sharp(image.data).resize(variant.width).webp({ quality: variant.width === 384 ? 76 : 82 }).toBuffer();
            previews.push({ ...variant, data });
        }
        const blur = await sharp(previews[0]?.data ?? image.data).resize(12, 12, { fit: "inside" }).webp({ quality: 35 }).toBuffer();
        return { previews, blurDataURL: `data:image/webp;base64,${blur.toString("base64")}` };
    });
    if (timing) timing.optimize = performance.now() - processing;
    const uploaded: string[] = [];
    try {
        for (const preview of previews) {
            await storeImage({ visibility:'public', key:preview.key, bytes:preview.data, contentType:'image/webp', timing });
            uploaded.push(preview.key);
        }
        await storeImage({ visibility:'public', key, bytes:image.data, contentType:image.contentType, timing });
        const url = mediaUrl(key);
        return { key, url, blurDataURL, storedSize: image.data.length, contentType: image.contentType };
    } catch (error) {
        for (const sibling of uploaded) {
            await removeManagedImage(sibling).catch(() => console.warn("Gallery rollback incomplete."));
        }
        throw error;
    }
}
