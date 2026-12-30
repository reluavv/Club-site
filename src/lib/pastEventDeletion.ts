import type { Firestore, Query } from 'firebase-admin/firestore';
import { deleteObjectPermanent, getStorageConfig } from '@/lib/objectStorage';
import { galleryPhoto, mobileVideoKey } from '@/lib/mediaVariants';
import { managedImageKey, removeManagedImage } from '@/lib/imageStorage';

async function drain(query: Query) {
    for (;;) {
        const page = await query.limit(200).get();
        if (page.empty) return;
        for (const row of page.docs) await row.ref.firestore.recursiveDelete(row.ref);
    }
}

/** The owning event is made non-public before this retryable cleanup runs. */
export async function purgeEventRecords(db: Firestore, eventId: string) {
    const scoped = (collection: string) => db.collection(collection).where('eventId', '==', eventId);
    for (const name of ['registrations', 'invitations', 'attendance_sessions', 'attendance_records', 'feedbacks', 'form_submissions']) {
        await drain(scoped(name));
    }
    for (const form of (await scoped('forms').get()).docs) {
        await form.ref.update({ status: 'closed', deleting: true });
        await drain(db.collection('form_submissions').where('formId', '==', form.id));
        await db.recursiveDelete(form.ref);
    }
    const prefix = `gallery/${eventId}/`;
    for (;;) {
        const page = await scoped('gallery').limit(100).get();
        if (page.empty) break;
        for (const item of page.docs) {
            const { key, thumbnailKey, originalKey } = item.data();
            const variants = typeof key === 'string' ? [...(galleryPhoto(key)?.variants.map(v => v.key) ?? []), mobileVideoKey(key)] : [];
            const owned = [...new Set([key, thumbnailKey, originalKey, ...variants].flatMap(value =>
                typeof value === 'string' && value.replace(/^\//, '').startsWith(prefix) ? [value.replace(/^\//, '')] : []))];
            if (owned.length) {
                for (const object of owned) {
                    if (managedImageKey(object)) await removeManagedImage(object);
                    else {
                        const config = getStorageConfig();
                        if (!config) throw new Error('Event gallery storage is not configured.');
                        await deleteObjectPermanent(config, object, false, true);
                    }
                }
            }
            await db.recursiveDelete(item.ref);
        }
    }
    await db.recursiveDelete(db.collection('event_secrets').doc(eventId));
}
