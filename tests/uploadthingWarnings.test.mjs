import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { validateKey } from '../src/lib/storageValidation.ts';

const UT_URL_WARN = '⚠️ [uploadthing][deprecated] `file.url` is deprecated and will be removed in uploadthing v9. Use `file.ufsUrl` instead.';
const UT_APP_WARN = '⚠️ [uploadthing][deprecated] `file.appUrl` is deprecated and will be removed in uploadthing v9. Use `file.ufsUrl` instead.';
const OTHER_WARN = '⚠️ [uploadthing] unrelated warning that must still be shown';

const js = ts.transpileModule(readFileSync(new URL('../src/lib/imageStorage.ts', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

// Helper builds service exports cleanly from a single evaluation
function buildService(uploadImpl) {
    const records = new Map();
    const captured = [];
    const originalWarn = (...args) => captured.push(args);
    const sandboxConsole = { warn: originalWarn };
    const bucket = { file: () => ({ save: async () => {}, delete: async () => {}, getMetadata: async () => [{ contentType: 'image/png', generation: '1', metadata: {} }] }) };
    const db = {
        collection: () => ({
            doc: id => ({
                create: async row => { records.set(id, row); },
                get: async () => ({ exists: records.has(id), updateTime: 1, get: k => records.get(id)?.[k] }),
                delete: async () => { records.delete(id); },
            }),
        }),
    };
    const exports = {};
    runInNewContext(js, {
        exports,
        Buffer,
        Uint8Array,
        URL,
        console: sandboxConsole,
        setTimeout,
        clearTimeout,
        performance,
        process: { env: { UPLOADTHING_TOKEN: 'test-only' } },
        require(id) {
            if (id === '@/lib/firebaseAdmin') return { getAdminStorageBucket: () => bucket, getAdminFirestore: () => db };
            if (id === '@/lib/storageValidation') return { validateKey };
            if (id === 'uploadthing/server') {
                return {
                    UTFile: class {},
                    UTApi: class {
                        async uploadFiles(file) { return uploadImpl(file, sandboxConsole); }
                        async deleteFiles() { return { success: true }; }
                    },
                };
            }
            throw new Error(`Unexpected import: ${id}`);
        },
    });
    return { service: exports, captured, originalWarn, sandboxConsole };
}

const publicInput = id => ({
    key: `image-stash/managed-v1-${id}.png`,
    bytes: Buffer.from([1, 2, 3]),
    contentType: 'image/png',
    visibility: 'public',
});

test('suppresses only the two upstream self-trigger warnings and restores console.warn', async () => {
    const { service, captured, originalWarn, sandboxConsole } = buildService(async (_file, con) => {
        await new Promise(r => setTimeout(r, 15));
        con.warn(UT_URL_WARN);
        con.warn(UT_APP_WARN);
        con.warn(OTHER_WARN);
        return { data: { key: 'provider-1', ufsUrl: 'https://a.ufs.sh/f/provider-1' }, error: null };
    });

    await service.storeImage(publicInput('one'));
    assert.deepEqual(captured, [[OTHER_WARN]]);
    assert.equal(sandboxConsole.warn, originalWarn);
});

test('concurrent overlapping uploads stay reference-counted and restore console.warn once', async () => {
    let delay = 0;
    const { service, captured, originalWarn, sandboxConsole } = buildService(async (_file, con) => {
        const myDelay = 20 + delay * 10;
        delay += 1;
        await new Promise(r => setTimeout(r, myDelay));
        con.warn(UT_URL_WARN);
        con.warn(UT_APP_WARN);
        con.warn(OTHER_WARN);
        return { data: { key: 'provider-x', ufsUrl: 'https://a.ufs.sh/f/provider-x' }, error: null };
    });

    await Promise.all([service.storeImage(publicInput('a')), service.storeImage(publicInput('b')), service.storeImage(publicInput('c'))]);
    assert.equal(captured.filter(args => args[0] === UT_URL_WARN || args[0] === UT_APP_WARN).length, 0);
    assert.equal(captured.filter(args => args[0] === OTHER_WARN).length, 3);
    assert.equal(sandboxConsole.warn, originalWarn);
});

test('console.warn is restored even when uploadFiles rejects', async () => {
    const { service, captured, originalWarn, sandboxConsole } = buildService(async (_file, con) => {
        await new Promise(r => setTimeout(r, 10));
        con.warn(UT_URL_WARN);
        throw new Error('simulated upstream failure');
    });

    await assert.rejects(service.storeImage(publicInput('fail')), /Public image upload failed|simulated upstream failure/);
    assert.deepEqual(captured, []);
    assert.equal(sandboxConsole.warn, originalWarn);
});

