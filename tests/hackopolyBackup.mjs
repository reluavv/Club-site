// Portable logical backup drill. Only the isolated demo project can be read or written.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const [mode, filename, target] = process.argv.slice(2);
assert.ok(['capture', 'restore'].includes(mode) && filename, 'Usage: node tests/hackopolyBackup.mjs capture <file> | restore <file> restore-hackopoly-<suffix>');
const source = 'demo-db';
const prefix = 'projects/demo-relu/databases/';
const root = database => `http://127.0.0.1:8197/v1/${prefix}${database}/documents`;
const auth = { Authorization: 'Bearer owner' };
async function get(url, payload) {
    const result = await fetch(url, { headers: { ...auth, ...(payload ? { 'Content-Type': 'application/json' } : {}) }, signal: AbortSignal.timeout(15000),
        ...(payload ? { method: 'POST', body: JSON.stringify(payload) } : {}) });
    assert.equal(result.status, 200, url);
    return result.json();
}
async function pages(url, selector, payload) {
    const results = [];
    let cursor;
    do {
        const link = new URL(url);
        if (!payload) { link.searchParams.set('pageSize', '100'); if (cursor) link.searchParams.set('pageToken', cursor); }
        const page = await get(link, payload ? { pageSize: 100, ...(cursor ? { pageToken: cursor } : {}) } : undefined);
        results.push(...(page[selector] ?? []));
        cursor = page.nextPageToken;
    } while (cursor);
    return results;
}
const list = (database, path) => pages(`${root(database)}/${path}`, 'documents');
const subcollections = (database, path) => pages(`${root(database)}/${path}:listCollectionIds`, 'collectionIds', true);
const path = document => document.name.split('/documents/')[1];
const normalize = value => Array.isArray(value) ? value.map(normalize) : value && typeof value === 'object'
    ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, entry]) => [key, normalize(entry)])) : value;
const fingerprint = documents => createHash('sha256').update(JSON.stringify(normalize(Object.fromEntries(documents.map(doc => [path(doc), doc.fields ?? {}]))))).digest('hex');

async function scan(database) {
    const editions = (await list(database, 'hackopoly')).filter(row => row.fields.status?.stringValue === 'archived' && /^TEST-/.test(row.fields.code?.stringValue));
    assert.ok(editions.length >= 2, 'Need at least two completed synthetic editions');
    const documents = [];
    async function visit(doc) {
        documents.push(doc);
        const relative = path(doc);
        for (const name of await subcollections(database, relative)) for (const child of await list(database, `${relative}/${name}`)) await visit(child);
    }
    for (const edition of editions) {
        await visit(edition);
        const eventId = edition.fields.eventId?.stringValue;
        for (const relative of [`hackopoly_codes/${edition.fields.code.stringValue}`, ...(eventId ? [`events/${eventId}`, `hackopoly_events/${eventId}`] : [])]) {
            documents.push(await get(`${root(database)}/${relative}`));
        }
        const teams = await list(database, `${path(edition)}/teams`);
        const ledger = await list(database, `${path(edition)}/ledger`);
        for (const team of teams) for (const account of ['wallet', 'board']) {
            const entries = ledger.filter(row => row.fields.teamId?.stringValue === path(team).split('/').at(-1) && row.fields.account?.stringValue === account);
            assert.equal(entries.reduce((sum, entry) => sum + Number(entry.fields.amount.integerValue), 0), Number(team.fields[account].integerValue));
        }
    }
    return { documents, editions };
}
if (mode === 'capture') {
    const { documents, editions } = await scan(source);
    await writeFile(filename, JSON.stringify({ format: 1, checksum: fingerprint(documents), documents }), { flag: 'wx', mode: 0o600 });
    console.log(`Backed up ${documents.length} documents from ${editions.length} archived editions: ${editions.map(row => row.fields.code.stringValue).join(', ')}.`);
} else {
    assert.match(target ?? '', /^restore-hackopoly-[a-z0-9]{1,24}$/);
    assert.equal((await list(target, 'hackopoly')).length, 0, 'Restore target must be empty');
    const archive = JSON.parse(await readFile(filename, 'utf8'));
    assert.equal(archive.format, 1);
    assert.equal(fingerprint(archive.documents), archive.checksum);
    for (let i = 0; i < archive.documents.length; i += 100) {
        await get(`${root(target)}:commit`, { writes: archive.documents.slice(i, i + 100).map(doc => {
            assert.ok(doc.name.startsWith(`${prefix}${source}/documents/`));
            return { update: { name: `${prefix}${target}/documents/${path(doc)}`, fields: doc.fields ?? {} }, currentDocument: { exists: false } };
        }) });
    }
    const restored = await scan(target);
    assert.equal(fingerprint(restored.documents), archive.checksum);
    console.log(`Restored ${restored.documents.length} documents into ${target}; checksum and both ledger accounts match.`);
}
