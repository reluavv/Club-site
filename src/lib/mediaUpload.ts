/** Send media to the authenticated upload endpoint; the server chooses the provider. */

// Large still portraits are resized before transfer. The server still validates
// and optimizes the result. Leave small files and animated formats untouched.
export async function preparePortrait(file: File, path: string): Promise<File> {
    if (!['profiles','team_profiles','avatars'].includes(path) || file.size <= 2 * 1024 * 1024 ||
        !['image/png','image/jpeg','image/webp','image/avif'].includes(file.type) || !globalThis.createImageBitmap) return file;
    let bitmap: ImageBitmap | undefined;
    try {
        bitmap = await createImageBitmap(file);
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 1024 / Math.max(bitmap.width, bitmap.height));
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const context = canvas.getContext('2d');
        if (!context) return file;
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const result = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/webp', .88));
        return result?.type === 'image/webp' && result.size < file.size
            ? new File([result], `${file.name.replace(/\.[^.]+$/, '')}.webp`, { type:result.type }) : file;
    } catch {
        return file;
    } finally { bitmap?.close(); }
}

/** Remove an owned upload only when the server finds no saved references. */
export async function cleanupOwnedPhoto(url: string, uid: string) {
    const { extractMediaKey } = await import('@/lib/storageValidation');
    const key = extractMediaKey(url, window.location.href);
    if (!key || !['profiles','team_profiles','avatars'].some(ns => key.startsWith(`${ns}/${uid}/`))) return;
    const { getAuthHeaders } = await import('@/lib/authHeaders');
    const response = await fetch('/api/admin/delete-avatar', {
        method:'POST', headers:{ 'Content-Type':'application/json', ...(await getAuthHeaders()) }, body:JSON.stringify({ key }),
    });
    // A shared image, or a save whose acknowledgement was lost, must stay put.
    if (!response.ok && response.status !== 409) throw new Error('The previous photo could not be cleaned up.');
}

export interface MediaUploadResult {
    url: string;
    key: string;
}

export async function uploadMedia(
    file: File,
    path: string,
    onProgress?: (pct: number) => void,
): Promise<MediaUploadResult> {
    const { getAuthToken } = await import("@/lib/authHeaders");
    const token = await getAuthToken();
    if (!token) throw new Error("Not signed in — sign in again to upload.");

    const prepared = await preparePortrait(file, path);
    return new Promise<MediaUploadResult>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        const data = new FormData();
        data.append("file", prepared);
        data.append("path", path);

        xhr.open("POST", "/api/media/upload");
        xhr.timeout = 90000;
        xhr.ontimeout = () => reject(new Error("The upload timed out. Check your connection and try again with a smaller image."));
        xhr.setRequestHeader("Authorization", `Bearer ${token}`);
        if (onProgress) {
            xhr.upload.onprogress = (e) =>
                e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
        }
        xhr.onload = () => {
            let json: { url?: string; key?: string; error?: string } = {};
            try {
                json = JSON.parse(xhr.responseText || "{}");
            } catch {
                /* handled below by status check */
            }
            if (xhr.status >= 200 && xhr.status < 300 && json.url && json.key) {
                resolve({ url: json.url, key: json.key });
            } else if (xhr.status === 413) {
                reject(new Error(json.error || "This file exceeds the 25 MB upload limit."));
            } else {
                reject(new Error(json.error || `Upload failed (${xhr.status})`));
            }
        };
        xhr.onerror = () => reject(new Error("Upload failed — network error."));
        xhr.send(data);
    });
}
