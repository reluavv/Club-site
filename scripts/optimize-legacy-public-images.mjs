// Migrate only published, first-party image references. Dry run unless --apply.
import { createHash } from 'node:crypto';
import { register } from 'node:module';
register('../tests/alias-resolver.mjs', import.meta.url);
const { getAdminFirestore } = await import('../src/lib/firebaseAdmin.ts');
const { getStorageConfig, uploadObject } = await import('../src/lib/objectStorage.ts');
const { optimizeImage } = await import('../src/lib/mediaImages.ts');
const { sniffMediaUpload } = await import('../src/lib/mediaUploadServer.ts');
const project = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
const bucket = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
const apply = process.argv.includes('--apply');
if (!project || !process.argv.includes(`--project=${project}`) ||
    ![`${project}.appspot.com`, `${project}.firebasestorage.app`].includes(bucket)) throw Error('Confirm the source project via --project');
const config = getStorageConfig();
if (!config) throw Error('Missing private B2 configuration');
const db = getAdminFirestore();
const sources = {
    events: [['image', 'event-covers', /^(?:event-images|event-covers)\//]],
    resources: [['thumbnailUrl', 'resource-thumbnails', /^(?:resource-thumbnails|resources\/(?:images|thumbnails))\//],
        ['url', 'resources/images', /^resources\/images\//]],
    alumni: [['photoURL', 'alumini', /^(?:alumni|alumini)\//]],
};
const isPublished = (collection, data) => Boolean(data && (collection !== 'events' || data.publication === undefined || data.publication === 'published'));
const maxBytes = 10 * 1024 * 1024;
const report = { applied: apply, matched: 0, saved: 0, beforeBytes: 0, afterBytes: 0, failures: 0 };
try {
    for (const [collection, fields] of Object.entries(sources)) {
        const select = [...fields.map(([field]) => field), ...(collection === 'events' ? ['publication'] : [])];
        const snap = await db.collection(collection).select(...select).limit(501).get();
        if (snap.size > 500) throw Error('Migration scope exceeds 500 rows; narrow the selection');
        for (const doc of snap.docs) {
            const row = doc.data();
            if (!isPublished(collection, row)) continue;
            for (const [field, namespace, path] of fields) {
                const original = row[field];
                if (typeof original !== 'string' || !original.startsWith('https://firebasestorage.googleapis.com/')) continue;
                const url = new URL(original);
                const prefix = `/v0/b/${bucket}/o/`;
                if (!url.pathname.startsWith(prefix) || !path.test(decodeURIComponent(url.pathname.slice(prefix.length))) || url.searchParams.get('alt') !== 'media') continue;
                report.matched++;
                try {
                    const r = await fetch(original, { redirect: 'error', signal: AbortSignal.timeout(15000) });
                    if (!r.ok || !r.body || Number(r.headers.get('content-length')) > maxBytes) {
                        await r.body?.cancel(); throw Error('Source unavailable');
                    }
                    const chunks = []; let length = 0;
                    for await (const chunk of r.body) { length += chunk.length; if (length > maxBytes) throw Error('Source too large'); chunks.push(chunk); }
                    const bytes = Buffer.concat(chunks);
                    if ((await sniffMediaUpload(bytes))?.type !== 'image') continue;
                    const optimized = await optimizeImage(bytes, namespace);
                    if (optimized.animated || optimized.data.length >= bytes.length * .85) continue;
                    // Do not deduplicate across records: their existing deletion workflows
                    // can own and delete the uploaded object independently.
                    const hash = createHash('sha256').update(doc.ref.path).update('\0').update(field)
                        .update('\0').update(optimized.data).digest('hex');
                    const key = `${namespace}/legacy-${hash}${optimized.ext}`;
                    if (apply) {
                        // Keep the old reference server-only for guarded rollback; never delete source bytes.
                        const journalId = createHash('sha256').update(`${doc.ref.path}\0${field}\0${original}`).digest('hex');
                        const journal = db.collection('_legacy_image_migrations').doc(journalId);
                        const replacement = await uploadObject(config, key, optimized.data, optimized.contentType);
                        await db.runTransaction(async tx => {
                            const current = (await tx.get(doc.ref)).data();
                            if (!isPublished(collection, current) || current[field] !== original) throw Error('Reference changed');
                            tx.create(journal, { path: doc.ref.path, field, original, replacement, key });
                            tx.update(doc.ref, { [field]: replacement });
                        });
                    }
                    report.saved++; report.beforeBytes += length; report.afterBytes += optimized.data.length;
                } catch { report.failures++; } // Do not log download tokens or identifiers.
            }
        }
    }
} finally { await db.terminate(); }
console.log(JSON.stringify(report));
if (report.failures) process.exitCode = 1;
