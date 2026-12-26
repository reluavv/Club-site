// Dry run unless --apply is passed. Use the explicit project confirmation.
import { register } from 'node:module';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
register('../tests/alias-resolver.mjs', import.meta.url);
const { getAdminFirestore } = await import('../src/lib/firebaseAdmin.ts');
const { projectTeamCard } = await import('../src/services/teamProjection.ts');
const { currentDirectoryPhotoKey } = await import('../src/lib/directoryPhoto.ts');
const { getStorageConfig, uploadObject } = await import('../src/lib/objectStorage.ts');
const project = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
const apply = process.argv.includes('--apply');
const config = getStorageConfig();
if (!project || !process.argv.includes(`--project=${project}`) || !config) throw new Error('Explicit matching --project and B2 configuration required');
const bucket = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
if (!bucket || ![`${project}.appspot.com`, `${project}.firebasestorage.app`].includes(bucket)) throw new Error('Unexpected source bucket');
const maxBytes = 10 * 1024 * 1024;
function legacySource(value) {
    if (!value?.startsWith('https://firebasestorage.googleapis.com/')) return false;
    const u = new URL(value);
    const prefix = `/v0/b/${bucket}/o/`;
    return u.pathname.startsWith(prefix) && /^(?:profiles|team_profiles)\//.test(decodeURIComponent(u.pathname.slice(prefix.length))) && u.searchParams.get('alt') === 'media';
}
const db = getAdminFirestore();
let count = 0, before = 0, after = 0, failed = 0;
try {
    const rows = await db.collection('admins').where('status', '==', 'active').select('role', 'status', 'createdAt', 'approvedAt', 'exCoreAt', 'photoURL', 'directoryPhoto').get();
    for (const doc of rows.docs) {
        const data = doc.data(), source = projectTeamCard(data, 0)?.photoURL;
        if (!source || !legacySource(source) || currentDirectoryPhotoKey(data)) continue;
        try {
            const response = await fetch(source, { redirect: 'error', signal: AbortSignal.timeout(15_000) });
            if (!response.ok || !response.body || Number(response.headers.get('content-length')) > maxBytes) {
                await response.body?.cancel(); throw new Error('Source unavailable or oversized');
            }
            const chunks = []; let size = 0;
            for await (const chunk of response.body) {
                size += chunk.length;
                if (size > maxBytes) throw new Error('Source oversized');
                chunks.push(chunk);
            }
            const image = sharp(Buffer.concat(chunks), { limitInputPixels: 40_000_000, failOn: 'error' });
            const meta = await image.metadata();
            if ((meta.pages ?? 1) > 1 || !['jpeg', 'png', 'webp', 'heif'].includes(meta.format)) throw new Error('Unsupported source image');
            const bytes = await image.autoOrient().resize(256, 256, { position: 'centre', withoutEnlargement: true }).webp({ quality: 87, alphaQuality: 100 }).toBuffer();
            if (bytes.length >= size) continue;
            const hash = createHash('sha256').update(doc.id).update('\0').update(source).update('\0').update(bytes).digest('hex').slice(0, 32);
            const key = `directory-portraits/v1/${hash}.webp`;
            if (apply) {
                await uploadObject(config, key, bytes, 'image/webp');
                await db.runTransaction(async tx => {
                    const latest = (await tx.get(doc.ref)).data();
                    if (!latest || latest.status !== 'active' || projectTeamCard(latest, 0)?.photoURL !== source) throw new Error('Directory changed');
                    tx.update(doc.ref, { directoryPhoto: { key, source: latest.photoURL } });
                });
            }
            count++; before += size; after += bytes.length;
        } catch {
            // Do not log personal identifiers, original URLs or download tokens.
            failed++;
        }
    }
} finally { await db.terminate(); }
console.log(`${apply ? 'Published' : 'Dry run:'} ${count} directory derivatives; ${before} → ${after} bytes; ${failed} skipped due to source/write errors`);
if (failed) process.exitCode = 1;
