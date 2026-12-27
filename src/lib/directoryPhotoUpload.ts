import { randomUUID } from 'node:crypto';
import { getAdminFirestore } from '@/lib/firebaseAdmin';
import { currentDirectoryPhotoKey } from '@/lib/directoryPhoto';
import { optimizeImage } from '@/lib/mediaImages';
import { deleteObjectPermanent, uploadObject, type StorageConfig } from '@/lib/objectStorage';

/** Stage a private preview. The live admin photo reference, not upload, publishes it. */
export async function stageDirectoryPhoto(config: StorageConfig, uid: string, source: string, master: Buffer) {
    const preview = await optimizeImage(master, 'directory-portraits');
    if (preview.animated || preview.data.length >= master.length) return;
    const key = `directory-portraits/v2/${randomUUID().replaceAll('-', '')}.webp`;
    const db = getAdminFirestore();
    const ref = db.collection('admins').doc(uid);
    await uploadObject(config, key, preview.data, preview.contentType);
    try {
        const discarded = await db.runTransaction<string[]>(async tx => {
            const data = (await tx.get(ref)).data();
            if (!data || !['active', 'onboarding'].includes(data.status)) throw new Error('Directory account not eligible');
            const active = currentDirectoryPhotoKey(data);
            const autoDirectoryPhotos = active?.startsWith('directory-portraits/v2/')
                ? [{ key: active, source: data.photoURL }, { key, source }] : [{ key, source }];
            tx.update(ref, { autoDirectoryPhotos, autoDirectoryPhotoKeys: autoDirectoryPhotos.map(photo => photo.key) });
            return Array.isArray(data.autoDirectoryPhotoKeys) ? data.autoDirectoryPhotoKeys.filter((prior): prior is string =>
                typeof prior === 'string' && /^directory-portraits\/v2\/[a-f0-9]{32}\.webp$/.test(prior) && prior !== active && prior !== key) : [];
        });
        // The transaction drops old candidates before deletion. Never delete
        // the currently displayed derivative or any original profile image.
        await Promise.all([...new Set(discarded)].map(prior => deleteObjectPermanent(config, prior)
            .catch(() => console.warn('Obsolete directory preview cleanup deferred.'))));
    } catch (error) {
        // A transaction can fail after an ambiguous commit. Only delete if we
        // can establish the candidate is not referenced by that account.
        try {
            const data = (await ref.get()).data();
            if (!data?.autoDirectoryPhotoKeys?.includes(key)) await deleteObjectPermanent(config, key);
        } catch { /* Existing orphan maintenance handles unavailable storage. */ }
        throw error;
    }
}
