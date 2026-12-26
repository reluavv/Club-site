// Reserved for server-generated derivatives, never the original personal photo.
export function isDirectoryPhotoKey(key: string) {
    return /^\/?directory-portraits\//.test(key);
}

export function currentDirectoryPhotoKey(data: Record<string, unknown>): string | null {
    if (typeof data.photoURL !== 'string') return null;
    const matches = (photo: unknown, version: 'v1' | 'v2') => {
        if (!photo || typeof photo !== 'object' || !('source' in photo) || !('key' in photo)) return null;
        return photo.source === data.photoURL && typeof photo.key === 'string' &&
            /^directory-portraits\/v[12]\/[0-9a-f]{32}\.webp$/.test(photo.key) &&
            photo.key.startsWith(`directory-portraits/${version}/`) ? photo.key : null;
    };
    const auto = Array.isArray(data.autoDirectoryPhotos) ? data.autoDirectoryPhotos : [];
    for (const candidate of auto.slice(0, 2)) {
        const key = matches(candidate, 'v2');
        if (key) return key;
    }
    return matches(data.directoryPhoto, 'v1');
}
