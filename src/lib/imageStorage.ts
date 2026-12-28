import { UTApi, UTFile } from 'uploadthing/server';
import { getAdminFirestore, getAdminStorageBucket } from '@/lib/firebaseAdmin';
import { validateKey } from '@/lib/storageValidation';

const PRIVATE_PREFIX = 'managed-images/v1/';
const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif']);
const typePattern = /^image\/(?:jpeg|png|webp|avif|gif)$/;
export const managedImageKey = (key: string) => validateKey(key) && /^([^/]+\/)(?:[\w-]+\/)?managed-v1-/.test(key);
export type StoredImage = { provider: 'firebase' | 'uploadthing'; key: string; contentType: string; size: number };

export const restrictedImageKey = (key: string) => managedImageKey(key) && key.split('/').at(-1)?.startsWith('managed-v1-private-') === true;

function privatePath(key: string) {
    if (!restrictedImageKey(key)) throw new Error('Invalid managed image key');
    return PRIVATE_PREFIX + key;
}

const publicRecord = (key: string) => getAdminFirestore().collection('managed_image_objects').doc(encodeURIComponent(key));

function uploadThing() {
    const token = process.env.UPLOADTHING_TOKEN;
    if (!token) throw new Error('UploadThing is not configured');
    return new UTApi({ token, logLevel: 'None' });
}

/** Visibility is decided by the calling server workflow, not by the upload request.
 * In particular, uploading or attaching to an editable document is not publication. */
export async function storeImage(input: { visibility: 'restricted' | 'public'; key: string; bytes: Buffer; contentType: string; timing?: Record<string, number> }): Promise<StoredImage> {
    const { visibility, key, bytes, contentType, timing } = input;
    const recordDuration = (name: string, start: number) => {
        if (timing) timing[name] = (timing[name] ?? 0) + performance.now() - start;
    };
    if (!bytes.length || !imageTypes.has(contentType)) throw new Error('Invalid optimized image');
    if (visibility === 'public') {
        if (!managedImageKey(key) || restrictedImageKey(key)) throw new Error('Invalid public image key');
        const file = new UTFile([new Uint8Array(bytes)], key.split('/').at(-1)!, { type: contentType });
        const storageStarted = performance.now();
        const result = await uploadThing().uploadFiles(file, { acl: 'public-read' });
        recordDuration('storage', storageStarted);
        if (result.error || !result.data?.key) throw new Error('Public image upload failed');
        const fileKey = result.data.key;
        const url = result.data.ufsUrl;
        try {
            publicUrl(url);
            const mappingStarted = performance.now();
            await publicRecord(key).create({ fileKey, url, contentType, size: bytes.length });
            recordDuration('mapping', mappingStarted);
        } catch (error) {
            const record = await publicRecord(key).get();
            if (record.get('fileKey') !== fileKey) {
                await removeStoredImage({ provider: 'uploadthing', key: fileKey });
                throw error;
            }
        }
        return { provider: 'uploadthing', key, contentType, size: bytes.length };
    }
    const bucket = getAdminStorageBucket();
    const path = privatePath(key);
    const file = bucket.file(path);
    await file.save(bytes, {
        resumable: false, validation: 'crc32c', preconditionOpts: { ifGenerationMatch: 0 },
        metadata: { contentType, cacheControl: 'private, no-store', metadata: {} },
    });
    const [metadata] = await file.getMetadata();
    if (metadata.metadata?.firebaseStorageDownloadTokens) {
        if (metadata.generation) await bucket.file(path, { generation:metadata.generation }).delete({ ignoreNotFound:true });
        throw new Error('Private image has a Firebase download token');
    }
    return { provider: 'firebase', key, contentType, size: bytes.length };
}

export async function removeStoredImage(image: Pick<StoredImage, 'provider' | 'key'>) {
    if (image.provider === 'uploadthing') {
        if (!/^[\w-]{1,256}$/.test(image.key)) throw new Error('Invalid UploadThing key');
        if (!(await uploadThing().deleteFiles(image.key)).success) throw new Error('Public image deletion failed');
        return;
    }
    await getAdminStorageBucket().file(privatePath(image.key)).delete({ ignoreNotFound: true });
}

function publicUrl(raw: string) {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || !/^[a-z0-9]+\.ufs\.sh$/.test(url.hostname) || url.port || url.username || url.password || url.search || url.hash) throw new Error('Unexpected UploadThing URL');
    return url;
}

export async function removeManagedImage(key: string) {
    if (!managedImageKey(key)) throw new Error('Invalid managed image key');
    if (restrictedImageKey(key)) return removeStoredImage({ provider:'firebase', key });
    const ref = publicRecord(key);
    const record = await ref.get();
    if (!record.exists) return;
    await removeStoredImage({ provider: 'uploadthing', key: record.get('fileKey') });
    await ref.delete({ lastUpdateTime: record.updateTime! });
}

/** Stable application aliases redirect to the public UploadThing CDN. */
export async function getPublicImageUrl(key: string) {
    if (!managedImageKey(key) || restrictedImageKey(key)) throw new Error('Invalid public image key');
    const record = await publicRecord(key).get();
    return record.exists ? publicUrl(record.get('url')) : null;
}

/** Call only after checking access at the delivery endpoint. Never issue a Firebase download token. */
export async function readRestrictedImage(key: string) {
    try {
        const file = getAdminStorageBucket().file(privatePath(key));
        const [metadata] = await file.getMetadata();
        const contentType = metadata.contentType;
        if (!contentType || !typePattern.test(contentType) || !metadata.generation || metadata.metadata?.firebaseStorageDownloadTokens) throw new Error('Unexpected image metadata');
        const [bytes] = await getAdminStorageBucket().file(privatePath(key), { generation: metadata.generation }).download();
        return { body: new Uint8Array(bytes), contentType, length: bytes.length };
    } catch (error) {
        if (Number((error as { code?: unknown }).code) === 404) return null;
        throw error;
    }
}
