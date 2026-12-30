// Disposable named emulator database; this test owns its web process.
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { rules } from './hackopoly.fixture.mjs';
import { authAction } from './hackopolyMail.mjs';

const origin = process.env.HACKOPOLY_ADMIN_TEST_ORIGIN ?? 'http://127.0.0.1:3427';
assert.match(origin, /^http:\/\/(?:127\.0\.0\.1:342[79]|localhost:3000)$/);
process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9197';
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8197';
process.env.METADATA_SERVER_DETECTION = 'none';
const app = initializeApp({ projectId: 'demo-relu' });
const authApp = initializeApp({ projectId: 'demo-relu', credential: { getAccessToken: async () => ({ access_token: 'owner', expires_in: 3600 }) } }, 'review-auth');
const db = getFirestore(app, 'demo-db');
const auth = getAuth(authApp);
const run = randomUUID().slice(0, 8).toUpperCase();
const health = () => fetch(`${origin}/api/health`, { signal: AbortSignal.timeout(2200) });
let server;
let browser;
let ownedEdition;
let output = '';
async function start() {
    await assert.rejects(health, 'The test port must be free before starting the web process');
    server = spawn(process.execPath, ['scripts/hackopoly-local.mjs', ...(origin.endsWith('3000') ? ['--dev-3000'] : origin.endsWith('3429') ? ['--dev-3429'] : [])], { stdio: ['ignore', 'pipe', 'pipe'] });
    output = '';
    for (const stream of [server.stdout, server.stderr]) stream.on('data', chunk => { output = (output + chunk).slice(-4000); });
    for (let attempt = 0; attempt < 100 && server.exitCode === null; attempt++) {
        if ((await health().catch(() => null))?.ok) return;
        await sleep(350);
    }
    throw new Error(`Local app did not start; last output: ${output.replace(/\/[A-Za-z0-9_-]{24,}/g, '/[redacted]')}`);
}
async function stop() {
    if (!server || server.exitCode !== null) return;
    const exited = once(server, 'exit');
    if (process.platform === 'win32') execFileSync('taskkill.exe', ['/PID', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
    else server.kill('SIGTERM');
    await exited;
    await assert.rejects(health, 'The web listener remained available after stopping it');
}
async function identity(label) {
    const email = `${label}-${run}@example.test`, password = randomUUID();
    const account = await auth.createUser({ email, password, displayName: label, emailVerified: true });
    const { idToken } = await authAction('signInWithPassword', { email, password, returnSecureToken: true });
    return { uid: account.uid, token: idToken, email, password };
}
async function call(account, route, body, expected = 200) {
    const res = await fetch(`${origin}/api/admin/${route}`, { method: 'POST', headers: { Origin: origin, Authorization: `Bearer ${account.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(90000) });
    const data = await res.json();
    assert.equal(res.status, expected, `${route}/${body.action} got ${res.status}: ${JSON.stringify(data)}`);
    return data;
}
const roleId = `Review${run}`, narrowId = `Restricted${run}`;
const role = (id, permissions) => ({ id, label: id, rank: 90, limit: null, permissions: ['events.manage'], ...(permissions === undefined ? {} : { hackopolyPermissions: permissions }) });
const stamp = body => ({ ...body, requestId: randomUUID() });
const get = (account, editionId) => call(account, 'hackopoly/editions', { action: 'get', editionId });
const edit = async (account, editionId, action, extra = {}, expected = 200, freshAccount = account) => call(account, 'hackopoly/editions', stamp({ action, editionId, revision: (await get(freshAccount, editionId)).edition.revision, ...extra }), expected);
const ack = { confirmed: true };
const eventId = id => `hackopoly-${id}`;
const linked = (id, pending = false) => db.doc(`${pending ? 'event_drafts' : 'events'}/${eventId(id)}`);
const now = Date.now(), hour = 3600000;
const schedule = { opensAt: now + hour, closesAt: now + 6 * hour, requireApproval: true };
const details = { name: 'Admin review draft', timezone: 'Asia/Kolkata', startsAt: now + 24 * hour, endsAt: now + 48 * hour, venue: 'Synthetic lab', about: 'Synthetic public description', archiveSummary: '', rules: { ...rules, liveAuction: true, startingPoints: 100, priceCap: 100, maxPurchases: 1, domains: ['ai', 'design', 'systems', 'web'].map(id => ({ id, name: id.toUpperCase(), description: '' })) } };

async function browserLogin(account) {
    const page = await browser.newPage({ viewport: { width: 1400, height: 920 }, colorScheme: 'dark' });
    page.setDefaultTimeout(45000);
    page.setDefaultNavigationTimeout(90000);
    await page.goto(`${origin}/auth/login`);
    await page.getByLabel('Email', { exact: true }).fill(account.email);
    await page.getByLabel('Password', { exact: true }).fill(account.password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.getByRole('link', { name: 'Hackopoly', exact: true }).first().waitFor();
    return page;
}

try {
    await start();
    const cto = await identity('review-cto');
    const member = await identity('review-member');
    const applicant = await identity('review-applicant');
    await db.doc(`admins/${cto.uid}`).set({ uid: cto.uid, email: cto.email, role: 'CTO', status: 'active' });
    const pricingCode = `PRICE-${run}`;
    const { editionId: pricingId } = await call(cto, 'hackopoly/editions', stamp({ action: 'create', code: pricingCode,
        name: 'Release pricing fixture', rehearsal: true, details: { ...details, name: 'Release pricing fixture', rules: { ...details.rules, priceCap: 0 } } }));
    try {
        const saveOpener = async (basePrice, expected) => call(cto, 'hackopoly/statements', stamp({ action: 'save', editionId: pricingId,
            revision: (await get(cto, pricingId)).edition.revision, statement: { code: 'OPEN', title: 'Synthetic opening price', domainId: 'ai',
                summary: 'Synthetic summary', body: 'Synthetic brief', published: true, archived: false, basePrice } }), expected);
        assert.match((await saveOpener(9, 400)).error, /10 points/);
        await saveOpener(10, 200);
    } finally {
        await edit(cto, pricingId, 'deleteRehearsal', ack);
        assert.equal((await db.doc(`hackopoly/${pricingId}`).get()).exists, false);
        const deletion = db.doc(`hackopoly_rehearsal_deletions/${pricingId}`);
        assert.equal((await deletion.get()).get('status'), 'deleted');
        // The app reserves deleted edition codes and keeps an idempotency tombstone.
        await db.batch().delete(db.doc(`hackopoly_codes/${pricingCode}`)).delete(deletion).commit();
    }
    console.log('Rejected a 9-point opener, accepted 10 with a zero legacy cap, and cleaned up via deleteRehearsal.');
    await call(cto, 'role', { action: 'save', role: role(roleId) });
    await call(cto, 'role', { action: 'save', role: role(narrowId, ['hackopoly.judge']) });
    await db.doc(`admins/${member.uid}`).set({ uid: member.uid, email: member.email, role: roleId, status: 'active', approvedAt: Timestamp.now() });
    await db.doc('club_roles/Activator').set({ label: 'Activator', rank: 99, limit: null, permissions: [] }, { merge: true });
    await db.doc(`admins/${applicant.uid}`).set({ uid: applicant.uid, email: applicant.email, role: 'pending', status: 'pending' });
    await call(applicant, 'hackopoly/editions', { action: 'list' }, 403);
    await call(cto, 'role', { action: 'approve', uid: applicant.uid });
    await call(applicant, 'hackopoly/editions', { action: 'list' }, 403);
    const activated = await fetch(`http://127.0.0.1:8197/v1/projects/demo-relu/databases/demo-db/documents/admins/${applicant.uid}?updateMask.fieldPaths=status&updateMask.fieldPaths=displayName`, {
        method: 'PATCH', headers: { Authorization: `Bearer ${applicant.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { status: { stringValue: 'active' }, displayName: { stringValue: 'New approved organiser' } } }) });
    assert.equal(activated.status, 200);
    await call(applicant, 'hackopoly/editions', { action: 'list' });
    const create = stamp({ action: 'create', name: details.name, code: `REV-${run}`, rehearsal: false, details, schedule });
    const { editionId: id } = await call(member, 'hackopoly/editions', create);
    ownedEdition = id;
    assert.equal((await call(member, 'hackopoly/editions', create)).editionId, id);
    await call(member, 'hackopoly/editions', stamp(create), 409);
    assert.ok((await linked(id, true).get()).exists);
    assert.equal((await linked(id).get()).exists, false);
    const updated = { ...details, name: 'Updated synthetic edition', venue: 'Second synthetic lab', rules: { ...details.rules, maxTeams: 20, weights: { idea: 25, final: 60, board: 15 } } };
    const adjusted = { ...schedule, closesAt: now + 8 * hour };
    await edit(member, id, 'update', { details: updated, schedule: adjusted });
    const firstRead = await get(member, id);
    assert.equal(firstRead.edition.rules.liveAuction, true);
    assert.deepEqual(firstRead.edition.rules.domains, updated.rules.domains);
    assert.deepEqual(firstRead.edition.rules.weights, updated.rules.weights);
    assert.equal(firstRead.registration.closesAt, adjusted.closesAt);
    assert.equal((await linked(id, true).get()).get('maxTeams'), 20);
    await edit(member, id, 'update', { details: updated, schedule: { ...schedule, closesAt: updated.startsAt + hour } }, 400);
    await edit(member, id, 'publish', ack, 400);
    await edit(member, id, 'approveRegistration', ack);
    await edit(member, id, 'publish', ack);
    assert.equal((await linked(id).get()).get('venue'), updated.venue);
    assert.equal((await linked(id, true).get()).exists, false);
    await edit(member, id, 'update', { details: updated, schedule: { ...adjusted, opensAt: now - hour } });
    assert.equal((await get(member, id)).registration.status, 'open');
    assert.equal((await get(member, id)).registrationApproved, true);
    await edit(member, id, 'closeRegistration', ack);
    assert.equal((await get(member, id)).registration.manuallyClosed, true);
    await edit(member, id, 'update', { details: updated, schedule: { ...adjusted, opensAt: now - hour } });
    assert.equal((await get(member, id)).registration.status, 'closed');
    await edit(member, id, 'reopenRegistration', ack);
    assert.equal((await get(member, id)).registration.status, 'open');
    await edit(member, id, 'deleteDraft', ack, 403);
    await edit(member, id, 'unpublish', ack);
    assert.equal((await linked(id).get()).exists, false);
    assert.equal((await linked(id, true).get()).get('registrationClosesAt'), adjusted.closesAt);
    await edit(member, id, 'publish', ack);
    await call(member, 'hackopoly/statements', stamp({ action: 'save', editionId: id, revision: (await get(member, id)).edition.revision, statement: { domainId: 'ai', code: 'SYNTH', title: 'Copied draft only', summary: 'Synthetic summary', body: 'Synthetic statement', basePrice: 10, published: true, archived: false } }));
    console.log('Edition creation, idempotency, settings, schedule, automatic linking, publish/unpublish and republish passed.');

    if (process.env.PLAYWRIGHT_MODULE) {
        const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
        browser = await chromium.launch({ channel: 'chrome', headless: true });
        const panel = await browserLogin(cto);
        const organiser = await browserLogin(member);
        const workspaceLink = page => page.getByRole('navigation', { name: 'Workspace navigation' }).getByRole('link', { name: 'Hackopoly', exact: true });
        await workspaceLink(organiser).click();
        const selector = organiser.getByLabel('Current workspace edition');
        await selector.selectOption(id);
        await organiser.getByRole('button', { name: 'Return to draft' }).waitFor();
        await organiser.reload();
        await organiser.getByRole('button', { name: 'Return to draft' }).waitFor();
        assert.equal(await selector.inputValue(), id);
        await panel.getByRole('link', { name: 'Manage admins', exact: true }).click();
        const manager = panel.getByTestId('club-roles-manager');
        await manager.getByText(roleId, { exact: true }).first().click();
        await manager.getByLabel('Search permissions').fill('hackopoly');
        await manager.getByRole('switch', { name: 'Disable Manage Hackopoly editions' }).click();
        await manager.getByRole('switch', { name: 'Enable Manage Hackopoly editions' }).waitFor();
        await organiser.getByRole('button', { name: 'Return to draft' }).waitFor({ state: 'hidden' });
        await workspaceLink(organiser).waitFor();
        await call(member, 'hackopoly/editions', stamp({ action: 'create', name: 'Not allowed', code: `NO-${run}`, rehearsal: false }), 403);
        await manager.getByRole('switch', { name: 'Enable Manage Hackopoly editions' }).click();
        await organiser.getByRole('button', { name: 'Return to draft' }).waitFor();
        await browser.close(); browser = undefined;
        console.log('Club Roles switches updated an already-open admin workspace and API without re-sign-in.');
    }
    await call(cto, 'role', { action: 'assign', uid: member.uid, role: narrowId });
    await call(member, 'hackopoly/editions', { action: 'get', editionId: id });
    await edit(member, id, 'unpublish', ack, 403, cto);
    const current = await get(cto, id);
    const judgeInput = stamp({ action: 'save', editionId: id, revision: current.edition.revision, teamId: 'fake-team', field: 'idea', value: 92 });
    // Team validation is reachable only after the judge capability check.
    assert.notEqual((await call(member, 'hackopoly/scores', judgeInput, 404)).code, 'FORBIDDEN');
    await call(cto, 'role', { action: 'save', role: role(narrowId, ['hackopoly.view']) });
    await call(member, 'hackopoly/scores', judgeInput, 403);
    await call(cto, 'role', { action: 'save', role: role(narrowId, []) });
    await call(member, 'hackopoly/editions', { action: 'list' }, 403);
    await call(cto, 'role', { action: 'assign', uid: member.uid, role: roleId });
    await edit(member, id, 'cancel', { ...ack, reason: 'Synthetic incident' }, 403);
    await edit(cto, id, 'cancel', { ...ack, reason: 'Synthetic incident' });
    await edit(member, id, 'archive', ack);
    assert.equal((await linked(id).get()).get('status'), 'past');
    await edit(member, id, 'deleteDraft', ack, 403);
    await call(cto, 'role', { action: 'revoke', uid: member.uid });
    await call(member, 'hackopoly/editions', { action: 'list' }, 403);

    const { editionId: copy } = await call(applicant, 'hackopoly/editions', stamp({ action: 'create', name: 'Next draft', code: `NEXT-${run}`, rehearsal: false, sourceId: id }));
    const copyBefore = await get(applicant, copy);
    assert.equal(copyBefore.edition.eventId, eventId(copy));
    assert.equal(copyBefore.edition.startsAt, null);
    assert.deepEqual(copyBefore.edition.rules.domains, updated.rules.domains);
    const statements = await call(applicant, 'hackopoly/statements', { action: 'list', editionId: copy });
    assert.equal(statements.rows.length, 1);
    assert.equal(statements.rows[0].published, false);
    for (const name of ['teams', 'roster', 'ledger', 'scores', 'purchases', 'grants', 'invites']) assert.ok((await db.collection(`hackopoly/${copy}/${name}`).get()).empty);
    await stop();
    await start();
    assert.deepEqual((await get(applicant, copy)).edition.rules, copyBefore.edition.rules);
    assert.equal((await get(cto, id)).edition.status, 'archived');
    await call(member, 'hackopoly/editions', { action: 'list' }, 403);
    assert.equal((await linked(copy, true).get()).get('title'), 'Next draft');
    // Simulate a leftover live /events record alongside its unpublished draft.
    await linked(copy).set({ hackopolyCode: 'UNRELATED', publication: 'published' });
    await edit(applicant, copy, 'deleteDraft', ack, 403);
    assert.equal((await linked(copy).get()).get('hackopolyCode'), 'UNRELATED');
    await linked(copy).set({ hackopolyCode: `NEXT-${run}`, publication: 'published' });
    await edit(applicant, copy, 'deleteDraft', ack);
    assert.equal((await linked(copy).get()).exists, false);
    assert.equal((await linked(copy, true).get()).exists, false);
    assert.equal((await db.doc(`hackopoly_events/${eventId(copy)}`).get()).exists, false);
    assert.equal((await db.doc(`hackopoly/${copy}`).get()).exists, false);
    assert.ok((await linked(id).get()).exists);
    const previous = await fetch(`${origin}/hackopoly`);
    assert.ok((await previous.text()).includes(`REV-${run}`));
    console.log('Role assignment, view/judge separation, revocation, CTO cancellation, archival, isolated duplication, restart persistence and draft cleanup passed.');
    const regular = `regular-${run}`;
    const ownLinked = eventId(id);
    await db.doc(`events/${regular}`).set({ status: 'past', publication: 'published' });
    await db.doc(`registrations/${regular}`).set({ eventId: regular });
    await db.doc(`registrations/${ownLinked}`).set({ eventId: ownLinked });
    await db.doc(`feedbacks/${regular}`).set({ eventId: regular });
    await db.doc(`forms/${regular}`).set({ eventId: regular, status: 'open' });
    await db.doc(`forms/${regular}/private/access`).set({ synthetic: true });
    await db.doc(`form_submissions/${regular}`).set({ formId: regular });
    await db.doc(`gallery/${regular}`).set({ eventId: regular });
    await db.doc(`hackopoly/${id}/roster/${applicant.uid}`).set({ synthetic: true });
    await db.doc(`hackopoly_memberships/${applicant.uid}/editions/${id}`).set({ synthetic: true });
    await edit(applicant, id, 'purgeArchive', ack, 403, cto);
    await call(cto, 'events', { action: 'purgePast', eventId: ownLinked, confirmed: true }, 409);
    await call(applicant, 'events', { action: 'purgePast', eventId: regular, confirmed: true }, 403);
    await call(cto, 'events', { action: 'purgePast', eventId: regular, confirmed: true });
    await edit(cto, id, 'purgeArchive', ack);
    for (const path of [`events/${regular}`, `registrations/${regular}`, `feedbacks/${regular}`, `forms/${regular}`, `forms/${regular}/private/access`, `form_submissions/${regular}`, `gallery/${regular}`, `events/${ownLinked}`, `registrations/${ownLinked}`, `hackopoly_events/${ownLinked}`, `hackopoly/${id}`, `hackopoly/${id}/roster/${applicant.uid}`, `hackopoly_memberships/${applicant.uid}/editions/${id}`, `hackopoly_codes/REV-${run}`]) {
        assert.equal((await db.doc(path).get()).exists, false, path);
    }
    assert.ok((await db.doc(`audit_logs/past-event-delete-${regular}`).get()).exists);
    assert.ok((await db.doc(`audit_logs/hackopoly-archive-delete-${id}`).get()).exists);
    assert.ok(!(await (await fetch(`${origin}/hackopoly`)).text()).includes(`REV-${run}`));
    console.log('CTO-only permanent deletion removed both event types, dependent data and public history while retaining minimal audit entries.');
} finally {
    await browser?.close();
    await stop();
    if (ownedEdition) await db.runTransaction(async tx => {
        const pointer = db.doc('hackopoly_config/current');
        if ((await tx.get(pointer)).get('editionId') === ownedEdition) tx.update(pointer, { editionId: null });
    });
    await db.terminate();
    await Promise.all([deleteApp(app), deleteApp(authApp)]);
}
