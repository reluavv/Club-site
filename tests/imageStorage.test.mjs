import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { validateKey } from '../src/lib/storageValidation.ts';
import { galleryPhoto } from '../src/lib/mediaVariants.ts';

const js = ts.transpileModule(readFileSync(new URL('../src/lib/imageStorage.ts', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
function fixture({ anonymous = 403, token } = {}) {
    const records = new Map();
    const calls = [];
    let status = 200;
    const exports = {};
    const bucket = { name:'test-bucket', file(path) { return {
        async save(bytes, config) { calls.push(['save', path, config, bytes.length]); },
        async delete() { calls.push(['privateDelete', path]); },
        async getMetadata() { return [{ contentType:'image/png', generation:'1', metadata:token ? { firebaseStorageDownloadTokens:token } : {} }]; },
        async download() { return [Buffer.from([1])]; },
    }; } };
    const db = { collection(name) { assert.equal(name, 'managed_image_objects'); return { doc(id) { return {
        async create(row) { records.set(id, row); },
        async get() { return { exists:records.has(id), updateTime:1, get:k=>records.get(id)?.[k] }; },
        async delete() { records.delete(id); },
    }; } }; } };
    runInNewContext(js, { exports, Buffer, Uint8Array, URL, AbortSignal, process:{ env:{ UPLOADTHING_TOKEN:'test-only' } },
        fetch:async url => {
            const code = new URL(url).hostname.endsWith('.ufs.sh') ? status : anonymous;
            return new Response(code === 200 ? new Uint8Array([1]) : null, { status:code });
        },
        require(id) {
            if (id === '@/lib/firebaseAdmin') return { getAdminStorageBucket:()=>bucket, getAdminFirestore:()=>db };
            if (id === '@/lib/storageValidation') return { validateKey };
            if (id === 'uploadthing/server') return { UTFile:class {}, UTApi:class {
                async uploadFiles(_file, config) { calls.push(['upload', config.acl]); return { data:{ key:'provider-key', ufsUrl:'https://example.ufs.sh/f/provider-key' } }; }
                async deleteFiles(key) { calls.push(['publicDelete', key]); return { success:true }; }
            } };
            throw new Error(`Unexpected import: ${id}`);
        },
    });
    return { service:exports, calls, records, setStatus:s=>{status=s;} };
}
const img = { key:'image-stash/managed-v1-example.png', bytes:Buffer.from([1]), contentType:'image/png' };

test('public images persist the provider key, retain the app key, and delete the matching object', async () => {
    const { service, calls, records, setStatus } = fixture();
    assert.equal((await service.storeImage({ ...img, visibility:'public' })).key, img.key);
    assert.equal(records.get(encodeURIComponent(img.key)).fileKey, 'provider-key');
    assert.equal((await service.readPublicImage(img.key)).contentType,'image/png');
    setStatus(502);
    await assert.rejects(service.readPublicImage(img.key), /delivery failed/);
    setStatus(404);
    assert.equal(await service.readPublicImage(img.key),null);
    await service.removeManagedImage(img.key);
    assert.deepEqual(calls,[['upload','public-read'],['publicDelete','provider-key']]);
    assert.equal(records.size,0);
});

test('restricted images cannot be sent to UploadThing and are stored without a download token', async () => {
    const { service, calls } = fixture();
    const key = 'avatars/owner/managed-v1-private-example.png';
    await assert.rejects(service.storeImage({ ...img, key, visibility:'public' }), /Invalid public/);
    await service.storeImage({ ...img, key, visibility:'restricted' });
    assert.equal(calls[0][1], `managed-images/v1/${key}`);
    assert.equal(calls[0][2].metadata.cacheControl, 'private, no-store');
    assert.equal(Object.keys(calls[0][2].metadata.metadata).length, 0);
    assert.equal(calls[1][2].preconditionOpts.ifGenerationMatch, '1');
    assert.equal(calls[1][3], img.bytes.length);
    assert.equal((await service.readRestrictedImage(key)).length,1);
    await service.removeManagedImage(key);
    assert.equal(calls[2][0], 'privateDelete');
});

test('anonymous reads or a download token block image bytes and remove only the harmless probe', async () => {
    for (const options of [{ anonymous:200 }, { token:'unexpected' }]) {
        const { service, calls } = fixture(options);
        const key = 'avatars/owner/managed-v1-private-example.png';
        await assert.rejects(service.storeImage({ ...img, key, visibility:'restricted' }), /access.*not denied|download token/);
        assert.deepEqual(calls.map(c=>c[0]), ['save','privateDelete']);
        assert.notEqual(calls[0][3], img.bytes.length);
    }
});

test('managed gallery keys continue to generate responsive variants and legacy keys still resolve', () => {
    const plain = 'gallery/event/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa-r1-1200x900.jpg';
    const managed = plain.replace('/aaaaaaaa-', '/managed-v1-aaaaaaaa-');
    for (const key of [plain,managed]) {
        assert.deepEqual(galleryPhoto(key)?.variants.map(v=>v.key), [`${key}.384.webp`,`${key}.960.webp`]);
    }
});
