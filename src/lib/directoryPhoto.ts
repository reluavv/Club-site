// Reserved for server-generated derivatives, never the original personal photo.
export function isDirectoryPhotoKey(key: string) {
    return /^\/?directory-portraits\//.test(key);
}

export function currentDirectoryPhotoKey(data: Record<string, unknown>): string | null {
    const photo = data.directoryPhoto;
    if (!photo || typeof photo !== 'object' || !('source' in photo) || !('key' in photo)) return null;
    return typeof data.photoURL === 'string' && photo.source === data.photoURL && typeof photo.key === 'string' &&
        /^directory-portraits\/v1\/[0-9a-f]{32}\.webp$/.test(photo.key) ? photo.key : null;
}
