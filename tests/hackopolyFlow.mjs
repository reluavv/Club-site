import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { rules } from './hackopoly.fixture.mjs';

const origin = process.env.HACKOPOLY_TEST_ORIGIN ?? 'http://127.0.0.1:3427';
assert.match(origin, /^http:\/\/127\.0\.0\.1:342[789]$/);
process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9197';
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8197';
process.env.METADATA_SERVER_DETECTION = 'none';
const app = initializeApp({ projectId: 'demo-relu' });
const authApp = initializeApp({ projectId: 'demo-relu', credential: { getAccessToken: async () => ({ access_token: 'owner', expires_in: 3600 }) } }, 'relu-local-auth');
const db = getFirestore(app, 'demo-db');
const nonce = randomBytes(4).toString('hex').toUpperCase();
const users = [];
const ownEditions = new Set();
const timings = { interest: [], purchase: [] };
let busyRetries = 0;
const endpoint = (id, path) => `/api/${id ? 'admin/' : ''}hackopoly/${path}`;
async function login(email) {
    const password = randomUUID();
    const account = await getAuth(authApp).createUser({ email, password, emailVerified: true, displayName: 'Synthetic Participant' });
    const response = await fetch('http://127.0.0.1:9197/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }),
    });
    const token = (await response.json()).idToken;
    assert.ok(token, 'Expected an emulator ID token');
    return { uid: account.uid, token, email, password };
}
async function api(path, token, payload, retry = 0, started = performance.now()) {
    const response = await fetch(`${origin}${path}`, { method: payload ? 'POST' : 'GET',
        headers: { Origin: origin, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(payload ? { 'Content-Type': 'application/json' } : {}) },
        body: payload ? JSON.stringify(payload) : undefined });
    assert.match(response.headers.get('cache-control') ?? '', /no-store/, path);
    const data = await response.json();
    if (response.status === 503 && data.code === 'BUSY' && retry > 0) {
        await new Promise(resolve => setTimeout(resolve, 150 + Math.random() * 500));
        busyRetries++;
        return api(path, token, payload, retry - 1, started);
    }
    const metric = path.slice('/api/hackopoly/'.length);
    if (retry > 0 && (metric === 'interest' || metric === 'purchase')) timings[metric].push(performance.now() - started);
    return { status: response.status, data };
}
const ok = ({ status, data }) => { assert.ok(status >= 200 && status < 300, `${status}: ${JSON.stringify(data)}`); return data; };
const stamp = (params) => ({ requestId: randomUUID(), ...params });
const banner = async () => ok(await api(endpoint(false, 'banner')));
try {
    const cto = await login(`cto-${nonce}@example.test`);
    await db.doc(`admins/${cto.uid}`).set({ role: 'CTO', status: 'active', displayName: 'Synthetic CTO' });
    for (let i = 0; i < 4; i++) {
        const user = await login(`team-${nonce}-${i}@av.students.amrita.edu`);
        users.push(user);
        await db.doc(`users/${user.uid}`).set({ email: user.email, displayName: `Synthetic Student ${i + 1}`, rollNo: `AM.AI.U4AIE${String(i + 1).padStart(5, '0')}`,
            mobile: '9000000000', class: 'AIE', section: 'A', isVerified: true });
    }
    const outsider = await login(`outside-${nonce}@example.test`);
    const organiser = await login(`organiser-${nonce}@example.test`);
    await db.doc(`club_roles/Hackopoly${nonce}`).set({ permissions: [] });
    await db.doc(`admins/${organiser.uid}`).set({ role: `Hackopoly${nonce}`, status: 'active', approvedAt: Timestamp.now() });
    const post = async (route, body, account = cto) => ok(await api(endpoint(true, route), account.token, body));
    const get = async editionId => (await post('editions', { action: 'get', editionId })).edition;
    const createDraft = stamp({ action: 'create', code: `DRAFT-${nonce}`, name: 'Disposable draft', rehearsal: false });
    assert.equal((await api(endpoint(true, 'editions'), users[0].token, createDraft)).status, 403);
    const { editionId: disposable } = await post('editions', createDraft, organiser);
    assert.equal((await post('editions', createDraft, organiser)).editionId, disposable);
    const draftEvent = db.doc(`event_drafts/hackopoly-${disposable}`);
    assert.equal((await draftEvent.get()).exists, true);
    await post('editions', stamp({ action: 'deleteDraft', editionId: disposable, revision: 0, confirmed: true }), organiser);
    assert.equal((await draftEvent.get()).exists, false);
    assert.equal((await db.doc(`hackopoly/${disposable}`).get()).exists, false);
    const run = async (suffix, priorEdition) => {
        const sourceId = priorEdition?.editionId;
        const code = `TEST-${nonce}-${suffix}`;
        const { editionId } = await post('editions', stamp({ action: 'create', code, name: `Synthetic ${suffix}`, rehearsal: false, ...(sourceId ? { sourceId } : {}) }), organiser);
        ownEditions.add(editionId);
        const editionDoc = db.doc(`hackopoly/${editionId}`);
        const eventId = `hackopoly-${editionId}`;
        const eventDoc = db.doc(`events/${eventId}`);
        const now = Date.now();
        const event = { title: `Synthetic event ${suffix}`, date: new Date(now + 86400000).toISOString().slice(0, 10), description: 'Synthetic emulator event', venue: 'Synthetic lab', status: 'upcoming', publication: 'published', registrationStatus: 'open', minTeamSize: 2, maxTeamSize: 4,
            startsAt: now + 86400000, endsAt: now + 172800000, registrationOpensAt: now - 1000, registrationClosesAt: now + 3600000, maxTeams: 4, maxParticipants: 16 };
        assert.equal((await db.doc(`event_drafts/${eventId}`).get()).get('hackopolyCode'), code);
        assert.equal((await eventDoc.get()).exists, false);
        const edit = async (route, action, params = {}, account = cto) => post(route, stamp({ action, editionId, revision: (await get(editionId)).revision, ...params }), account);
        await edit('editions', 'update', { schedule: { opensAt: event.registrationOpensAt, closesAt: event.registrationClosesAt, requireApproval: true }, details: { name: `Synthetic ${suffix}`, timezone: 'Asia/Kolkata', startsAt: event.startsAt, endsAt: event.endsAt,
            venue: 'Synthetic lab', about: 'Rehearsal fixture. Not a real event.', archiveSummary: 'Synthetic archive.', rules: { ...rules, invitesEnabled: true, startingPoints: suffix === 'A' ? 200 : 250, weights: suffix === 'A' ? rules.weights : { idea: 25, final: 60, board: 15 } } } }, organiser);
        if (sourceId) {
            const copied = await post('statements', { action: 'list', editionId });
            assert.equal(copied.rows.length, 2);
            assert.ok(copied.rows.every(row => !row.published && row.finalPrice === null));
            for (const row of copied.rows) await edit('statements', 'save', { statementId: row.id, statement: { code: row.code, domainId: row.domainId, title: row.title,
                summary: row.summary, body: row.body, basePrice: row.basePrice, published: true, archived: false } });
        } else {
            for (const [label, basePrice] of [['ONE', 110], ['TWO', 110]]) await edit('statements', 'save', { statement: { code: label, domainId: 'build', title: `Synthetic ${label}`,
                summary: 'Synthetic summary', body: 'Synthetic statement body.', basePrice, published: true, archived: false } });
        }
        await edit('editions', 'approveRegistration', { confirmed: true });
        await edit('editions', 'publish', { confirmed: true });
        if (priorEdition) {
            const stale = await api(endpoint(false, 'purchase'), users[0].token, { ...priorEdition.purchase, requestId: randomUUID() });
            assert.equal(stale.data.code, 'CONFLICT');
        }
        const open = await banner();
        assert.equal(open.state, 'open');
        assert.equal(open.action, `/hackopoly/editions/${code}/register`);
        assert.equal((await eventDoc.get()).get('title'), `Synthetic ${suffix}`);
        if (suffix === 'A') {
            const { editionId: rehearsalId } = await post('editions', stamp({ action: 'create', code: `DRILL-${nonce}`, name: 'Synthetic drill', rehearsal: true }));
            await post('editions', stamp({ action: 'publish', editionId: rehearsalId, revision: 0, confirmed: true }));
            assert.deepEqual(await banner(), open);
            await post('editions', stamp({ action: 'deleteRehearsal', editionId: rehearsalId, revision: 1, confirmed: true }));
            assert.deepEqual(await banner(), open);
            assert.equal((await db.doc(`hackopoly/${rehearsalId}`).get()).exists, false);
        }
        if (suffix === 'A' && process.env.PLAYWRIGHT_MODULE) {
            const { smokeRegistration } = await import('./hackopolyBrowser.mjs');
            await smokeRegistration({ origin, eventId, eventName: `Synthetic ${suffix}`, user: users[0], cto: organiser, code });
        }
        await eventDoc.update({ registrationOpensAt: Date.now() + 60 * 60 * 1000 });
        assert.equal((await banner()).state, 'upcoming');
        await eventDoc.update({ registrationOpensAt: event.registrationOpensAt });
        await eventDoc.update({ publication: 'draft' });
        assert.equal(await banner(), null);
        await eventDoc.update({ publication: 'published' });
        const register = (account, body) => api('/api/registrations', account.token, { eventId, ...body });
        const registrationIds = [];
        for (const [index, captain, member] of [[1, users[0], users[1]], [2, users[2], users[3]]]) {
            const teamName = `Synthetic team ${index}`;
            const created = ok(await register(captain, { action: 'register', teamName }));
            assert.equal(created.waitlisted, false);
            assert.equal(created.hackopolyTeamId, null);
            registrationIds.push(created.registrationId);
            assert.notEqual((await register(captain, { action: 'register', teamName })).status, 200, 'Duplicate registration must be rejected');
            ok(await register(captain, { action: 'invite', targetUserId: member.uid }));
            ok(await register(member, { action: 'respond', invitationId: `${eventId}_${member.uid}`, response: 'accepted' }));
            const registration = await db.doc(`registrations/${created.registrationId}`).get();
            assert.deepEqual(registration.get('participantIds'), [captain.uid, member.uid]);
            const records = await post('teams', { action: 'registrations', editionId });
            const pending = records.rows.find(row => row.id === created.registrationId);
            assert.equal(pending.approvalStatus, 'pending');
            assert.equal(pending.hackopolyTeamId, null);
            assert.equal(registration.get('hackopolyTeamNumber'), undefined);
            assert.equal(pending.memberCount, 2);
            assert.deepEqual(pending.members.map(person => [person.uid, person.captain, person.email]), [[captain.uid, true, captain.email], [member.uid, false, member.email]]);
            assert.ok(pending.members.every(person => person.name && person.rollNo));
            assert.notEqual((await register(captain, { action: 'reviewRegistration', registrationId: created.registrationId, decision: 'approve' })).status, 200);
        }
        const decide = (registrationId, decision) => register(organiser, { action: 'reviewRegistration', registrationId, decision });
        const [firstRegistration] = registrationIds;
        const regDoc = db.doc(`registrations/${firstRegistration}`);
        ok(await decide(firstRegistration, 'reject'));
        assert.equal((await regDoc.get()).get('approvalStatus'), 'rejected');
        assert.equal((await regDoc.get()).get('hackopolyTeamId'), undefined);
        assert.equal((await editionDoc.get()).get('nextHackopolyTeamNo'), 1);
        assert.equal((await api(`${endpoint(false, 'me')}?editionId=${editionId}`, users[0].token)).status, 403);
        let approvedIds;
        if (suffix === 'A') {
            approvedIds = (await Promise.all(registrationIds.map(id => decide(id, 'approve')))).map(response => ok(response).hackopolyTeamId);
        } else {
            const bulk = { action: 'bulkApproveRegistrations', registrationIds };
            assert.equal((await register(users[0], bulk)).status, 401);
            assert.equal((await register(organiser, { ...bulk, registrationIds: [...registrationIds, 'missing'] })).status, 400);
            assert.equal((await editionDoc.get()).get('nextHackopolyTeamNo'), 1);
            approvedIds = ok(await register(organiser, bulk)).approvals.map(row => row.hackopolyTeamId);
        }
        assert.deepEqual([...approvedIds].sort(), ['HP001', 'HP002']);
        assert.equal((await editionDoc.get()).get('nextHackopolyTeamNo'), 3);
        for (const member of users.slice(0, 2)) {
            const dashboard = ok(await api(`${endpoint(false, 'me')}?editionId=${editionId}`, member.token));
            assert.equal(dashboard.approvedRegistration.hackopolyTeamId, approvedIds[0]);
        }
        const exact = await post('teams', { action: 'registrations', editionId, shortId: approvedIds[0] });
        assert.deepEqual(exact.rows.map(row => row.id), [firstRegistration]);
        ok(await decide(firstRegistration, 'reject'));
        assert.equal((await regDoc.get()).get('hackopolyTeamId'), null);
        assert.equal((await post('teams', { action: 'registrations', editionId, shortId: approvedIds[0] })).rows.length, 0);
        assert.equal(ok(await decide(firstRegistration, 'approve')).hackopolyTeamId, approvedIds[0]);
        assert.equal(ok(await decide(firstRegistration, 'approve')).hackopolyTeamId, approvedIds[0]);
        assert.equal((await editionDoc.get()).get('nextHackopolyTeamNo'), 3);
        if (suffix === 'A') {
            const captain = await login(`deleted-${nonce}@av.students.amrita.edu`);
            const disposableReg = db.doc(`registrations/${eventId}_${captain.uid}`);
            // Legacy registration fixture for deletion: use synthetic roster keys, no import.
            const fixture = { eventId, userId: captain.uid, status: 'registered', approvalStatus: 'pending', teamName: 'Disposable approved registration', participantIds: [captain.uid, 'legacy-member'], teamMembers: [] };
            await disposableReg.set(fixture);
            assert.equal(ok(await decide(disposableReg.id, 'approve')).hackopolyTeamId, 'HP003');
            ok(await register(captain, { action: 'deleteTeam' }));
            assert.equal((await disposableReg.get()).exists, false);
            await disposableReg.set(fixture);
            assert.equal(ok(await decide(disposableReg.id, 'approve')).hackopolyTeamId, 'HP004');
            ok(await register(captain, { action: 'deleteTeam' }));
            assert.equal((await editionDoc.get()).get('nextHackopolyTeamNo'), 5);
        }
        assert.notEqual((await register(outsider, { action: 'register', teamName: 'Ineligible outsider' })).status, 200);
        if (suffix === 'A') {
            const state = await post('editions', { action: 'get', editionId });
            assert.equal(state.canUnpublish, false);
            assert.equal((await api(endpoint(true, 'editions'), organiser.token, stamp({ action: 'unpublish', editionId, revision: state.edition.revision, confirmed: true }))).data.code, 'CONFLICT');
            assert.ok((await eventDoc.get()).exists);
        }
        await edit('editions', 'closeRegistration', { confirmed: true }, organiser);
        assert.equal((await banner()).state, 'closed');
        const preview = await post('teams', { action: 'preview', editionId });
        assert.equal(preview.rows.filter(row => row.status === 'new').length, 2);
        const add = await Promise.all(preview.rows.map(row => edit('teams', 'sync', { registrationId: row.id, domainId: 'build' })));
        assert.equal(new Set(add.map(row => row.teamId)).size, 2);
        assert.deepEqual(add.map(row => row.hackopolyTeamId), preview.rows.map(row => row.hackopolyTeamId));
        assert.ok(add.every((row, i) => row.hackopolyTeamId !== row.teamId && row.hackopolyTeamId !== preview.rows[i].id));
        const captain = preview.rows[0].members.find(person => person.captain).uid;
        const account = users.find(user => user.uid === captain);
        for (const domainId of ['design', 'build']) {
            const teamRevision = (await editionDoc.collection('teams').doc(add[0].teamId).get()).get('revision');
            ok(await api(endpoint(false, 'domain'), account.token, stamp({ editionId, domainId, teamRevision })));
            assert.equal((await editionDoc.collection('liveStandings').doc(add[0].teamId).get()).get('hackopolyTeamId'), add[0].hackopolyTeamId);
        }
        const duplicate = await edit('teams', 'sync', { registrationId: preview.rows[0].id, domainId: 'build' });
        assert.equal(duplicate.alreadyImported, true);
        const registered = await post('teams', { action: 'registrations', editionId, limit: 1 });
        assert.ok(registered.next);
        assert.equal(registered.rows[0].approvalStatus, 'approved');
        assert.equal(registered.rows[0].domainId, 'build');
        assert.equal(registered.rows[0].importStatus, 'imported');
        const nextRegistration = await post('teams', { action: 'registrations', editionId, limit: 1, cursor: registered.next });
        assert.notEqual(nextRegistration.rows[0].id, registered.rows[0].id);
        const directory = await post('teams', { action: 'directory', editionId, statements: true });
        assert.equal(directory.teams.length, 2);
        assert.ok(directory.teams.every(team => team.name && team.captain));
        assert.ok(directory.statements.every(statement => statement.code && statement.title));
        const dashboard = await post('editions', { action: 'get', editionId, registrationStats: true });
        assert.deepEqual(dashboard.counts, { total: 2, pending: 0 });
        assert.equal((await api(`${endpoint(false, 'me')}?editionId=${editionId}`, outsider.token)).status, 403);
        const targetEmail = `outside-${nonce}@example.test`;
        if (process.env.HACKOPOLY_TEST_MAIL_DIR) {
            const { activateNewAccount, readInvitation } = await import('./hackopolyMail.mjs');
            const directory = process.env.HACKOPOLY_TEST_MAIL_DIR;
            const invite = (teamId, email) => edit('invites', 'create', { teamId, email, hours: 24 });
            const send = (body, token) => api(endpoint(false, 'invite'), token, stamp({ editionId, inviteId: body.inviteId, secret: body.secret }));
            const failed = await invite(add[0].teamId, `nodelivery-${nonce}@invalid.test`);
            assert.equal(failed.delivery, 'failed');
            await edit('invites', 'revoke', { inviteId: failed.inviteId });
            const sent = await invite(add[0].teamId, targetEmail);
            const doc = editionDoc.collection('invites').doc(sent.inviteId);
            const first = await readInvitation(directory, doc, origin, code);
            assert.equal(first.actions.size, 0, 'Existing verified account must not receive password reset or verification links');
            assert.equal((await send(first, users[1].token)).data.code, 'FORBIDDEN');
            await doc.update({ expiresAt: Date.now() - 1 });
            assert.equal((await send(first, outsider.token)).data.code, 'CONFLICT');
            await edit('invites', 'resend', { inviteId: sent.inviteId, hours: 24 });
            const rotated = await readInvitation(directory, doc, origin, code);
            assert.notEqual(rotated.secret, first.secret);
            assert.equal((await send(first, outsider.token)).data.code, 'CONFLICT');
            await edit('invites', 'revoke', { inviteId: sent.inviteId });
            assert.equal((await send(rotated, outsider.token)).data.code, 'CONFLICT');
            await invite(add[0].teamId, targetEmail);
            const current = await readInvitation(directory, doc, origin, code);
            assert.match(ok(await send(current, outsider.token)).href, /\/dashboard$/);
            assert.equal((await send(current, outsider.token)).data.code, 'CONFLICT');
            const email = `new-${nonce}-${suffix.toLowerCase()}@example.test`;
            const created = await invite(add[1].teamId, email);
            const newDoc = editionDoc.collection('invites').doc(created.inviteId);
            const pending = await readInvitation(directory, newDoc, origin, code);
            const provisioned = await getAuth(authApp).getUserByEmail(email);
            assert.equal(provisioned.emailVerified, false, 'Provisioning may not assert mailbox ownership');
            assert.equal((await editionDoc.collection('roster').doc(provisioned.uid).get()).exists, false);
            const account = await activateNewAccount(email, pending);
            assert.match(ok(await send(pending, account.token)).href, /\/dashboard$/);
            assert.equal((await db.doc(`users/${account.uid}`).get()).exists, false);
            for (const view of ['dashboard', 'statements', 'leaderboard']) ok(await api(`${endpoint(false, 'me')}?editionId=${editionId}&view=${view}`, account.token));
            console.log(`${suffix}: local mail capture, provider setup/verification links, resend/revoke and verified claim passed.`);
        } else {
            const failedDelivery = await edit('invites', 'create', { teamId: add[0].teamId, email: targetEmail, hours: 24 });
            assert.equal(failedDelivery.delivery, 'failed', 'Emulator launcher must not send SMTP mail');
            const inviteDoc = editionDoc.collection('invites').doc(failedDelivery.inviteId);
            // The guarded SMTP path is intentionally unavailable locally. Seed an
            // explicitly synthetic delivered record to test the real claim API.
            const secret = randomBytes(32).toString('base64url');
            const hash = createHash('sha256').update(JSON.stringify(secret)).digest('hex');
            const claim = stamp({ editionId, inviteId: inviteDoc.id, secret });
            assert.equal((await api(endpoint(false, 'invite'), outsider.token, claim)).data.code, 'CONFLICT');
            assert.equal((await api(endpoint(false, 'invite'), users[0].token, claim)).data.code, 'FORBIDDEN');
            await inviteDoc.update({ hash, delivery: 'sent', expiresAt: Date.now() - 1 });
            assert.equal((await api(endpoint(false, 'invite'), outsider.token, claim)).data.code, 'CONFLICT');
            await inviteDoc.update({ status: 'revoked', expiresAt: Date.now() + 3600000 });
            assert.equal((await api(endpoint(false, 'invite'), outsider.token, claim)).data.code, 'CONFLICT');
            await inviteDoc.update({ status: 'pending' });
            assert.match(ok(await api(endpoint(false, 'invite'), outsider.token, claim)).href, /\/dashboard$/);
            const replay = await api(endpoint(false, 'invite'), outsider.token, { ...claim, requestId: randomUUID() });
            assert.equal(replay.data.code, 'CONFLICT');
            for (const view of ['dashboard', 'statements', 'leaderboard']) ok(await api(`${endpoint(false, 'me')}?editionId=${editionId}&view=${view}`, outsider.token));
            assert.equal((await db.doc(`users/${outsider.uid}`).get()).exists, false);
        }
        if (suffix === 'A') {
            assert.ok((await post('editions', { action: 'get', editionId }, organiser)).edition);
        }
        assert.equal((await api(endpoint(true, 'editions'), outsider.token, { action: 'get', editionId })).status, 403);
        await edit('editions', 'approveRules', { confirmed: true });
        await edit('stage', 'release');
        const opening = ok(await api(`${endpoint(false, 'me')}?editionId=${editionId}`, users[0].token));
        assert.equal(opening.team.wallet, null, 'Opening balance hidden while release operation runs');
        await edit('stage', 'continue');
        assert.equal((await banner()).state, 'live');
        await edit('stage', 'openInterest');
        const catalogue = (await post('statements', { action: 'list', editionId })).rows;
        const [statement, alternative] = catalogue.sort((a, b) => a.code.localeCompare(b.code));
        const interest = () => stamp({ editionId, statementId: statement.id, active: true });
        const burst = await Promise.all(Array.from({ length: 8 }, (_, i) => api(endpoint(false, 'interest'), users[i % 2 === 0 ? 0 : 2].token, interest(), 3)));
        burst.forEach(ok);
        assert.equal((await editionDoc.collection('counters').doc(statement.id).get()).get('count'), 2);
        ok(await api(endpoint(false, 'interest'), users[0].token, stamp({ editionId, statementId: alternative.id, active: true })));
        await edit('stage', 'pause', { reason: 'Synthetic pause' });
        assert.equal((await api(endpoint(false, 'interest'), users[0].token, interest())).data.code, 'PAUSED');
        await edit('stage', 'resume', { reason: 'Synthetic resume' });
        await edit('stage', 'closeInterest', { reason: 'Synthetic early close' });
        await edit('stage', 'finalise');
        const notReady = ok(await api(`${endpoint(false, 'me')}?editionId=${editionId}&view=statements`, users[0].token));
        assert.equal(notReady.statements[0].priceVersion, null);
        await edit('stage', 'continue');
        await edit('stage', 'openPurchase');
        const purchase = stamp({ editionId, statementId: statement.id, expectedPrice: 130, priceVersion: 1 });
        const purchases = await Promise.all(Array.from({ length: 20 }, () => api(endpoint(false, 'purchase'), users[0].token, purchase, 4)));
        purchases.forEach(ok);
        assert.equal(new Set(purchases.map(result => result.data.purchaseId)).size, 1);
        const original = purchases[0].data;
        assert.equal(original.balanceAfter, (suffix === 'A' ? 200 : 250) - 130);
        const other = await api(endpoint(false, 'purchase'), users[2].token, stamp({ ...purchase, requestId: randomUUID() }));
        assert.equal(other.data.code, 'SOLD_OUT');
        const conflict = await api(endpoint(false, 'purchase'), users[0].token, { ...purchase, expectedPrice: 129 });
        assert.equal(conflict.data.code, 'CONFLICT');
        if (suffix === 'A') {
            const short = await api(endpoint(false, 'purchase'), users[0].token, stamp({ editionId, statementId: alternative.id, expectedPrice: 110, priceVersion: 1 }));
            assert.equal(short.data.code, 'INSUFFICIENT_POINTS');
            assert.equal(short.data.balance, 70);
            assert.equal(short.data.required, 110);
        }
        await edit('purchases', 'refund', { purchaseId: original.purchaseId, reason: 'Synthetic refund' });
        const retry = ok(await api(endpoint(false, 'purchase'), users[0].token, purchase));
        assert.equal(retry.active, false);
        const restored = ok(await api(`${endpoint(false, 'me')}?editionId=${editionId}`, users[0].token));
        assert.equal(restored.team.wallet, suffix === 'A' ? 200 : 250);
        if (suffix === 'A') {
            const paired = await Promise.all([
                api(endpoint(false, 'purchase'), users[0].token, stamp({ editionId, statementId: statement.id, expectedPrice: 130, priceVersion: 1 }), 4),
                api(endpoint(false, 'purchase'), users[0].token, stamp({ editionId, statementId: alternative.id, expectedPrice: 110, priceVersion: 1 }), 4),
            ]);
            assert.equal(paired.find(row => row.status !== 200)?.data.code, 'INSUFFICIENT_POINTS');
            const bought = paired.find(row => row.status === 200)?.data;
            assert.ok(bought);
            await edit('purchases', 'refund', { purchaseId: bought.purchaseId, reason: 'Reset after concurrent purchases' });
            const limited = await Promise.all([users[0], users[2]].map(person => api(endpoint(false, 'purchase'), person.token,
                stamp({ editionId, statementId: statement.id, expectedPrice: 130, priceVersion: 1 }), 4)));
            assert.equal(limited.find(row => row.status !== 200)?.data.code, 'SOLD_OUT');
            const winner = limited.find(row => row.status === 200)?.data;
            assert.ok(winner);
            await edit('purchases', 'refund', { purchaseId: winner.purchaseId, reason: 'Reset after limited-stock contention' });
        }
        if (suffix === 'A' && process.env.PLAYWRIGHT_MODULE) {
            const { smokePurchase } = await import('./hackopolyBrowser.mjs');
            const purchaseId = await smokePurchase({ origin, code, user: users[0], balance: restored.team.wallet });
            await edit('purchases', 'refund', { purchaseId, reason: 'Restore fixture after browser purchase smoke' });
        }
        await edit('stage', 'closePurchase', { reason: 'Synthetic close' });
        for (const [i, row] of add.entries()) await edit('purchases', 'assign', { teamId: row.teamId, statementId: catalogue[i].id, charge: 25, reason: 'Synthetic allocation' });
        await edit('stage', 'development');
        assert.equal((await api(endpoint(true, 'stage'), cto.token, stamp({ editionId, action: 'monopolyNight', revision: (await get(editionId)).revision }))).data.code, 'INVALID');
        for (const row of add) await edit('scores', 'save', { teamId: row.teamId, field: 'idea', value: 85 });
        await edit('stage', 'monopolyNight');
        // Preview order follows opaque registration IDs, not fixture user order.
        const captainTeamId = (await editionDoc.collection('roster').doc(users[0].uid).get()).get('teamId');
        const attacker = add.find(row => row.teamId === captainTeamId);
        const defender = add.find(row => row.teamId !== captainTeamId);
        assert.ok(attacker && defender, 'Both synthetic battle teams must have been imported');
        await edit('stage', 'pause', { reason: 'Synthetic night pause' });
        const pausedDraw = await api(endpoint(true, 'battles'), cto.token, stamp({ action: 'draw', editionId, revision: (await get(editionId)).revision,
            attackerId: attacker.teamId, defenderId: defender.teamId }));
        assert.equal(pausedDraw.data.code, 'WRONG_STAGE');
        assert.equal((await banner()).state, 'paused');
        await edit('stage', 'resume', { reason: 'Synthetic night resume' });
        const battle = await edit('battles', 'draw', { attackerId: attacker.teamId, defenderId: defender.teamId });
        assert.equal(battle.category, 'Synthetic');
        const revision = (await get(editionId)).revision;
        const pending = await api(endpoint(true, 'stage'), cto.token, stamp({ editionId, action: 'freeze', revision }));
        assert.equal(pending.data.code, 'CONFLICT');
        await edit('battles', 'result', { battleId: battle.battleId, winnerId: attacker.teamId });
        const battles = await post('battles', { action: 'list', editionId });
        assert.equal(battles.rows[0].teamNames.winner.name, 'Synthetic team 1');
        const allocations = await post('purchases', { action: 'list', editionId });
        assert.ok(allocations.rows.length && allocations.rows.every(row => row.teamNames.team.name && row.statementName));
        const board = ok(await api(`${endpoint(false, 'me')}?editionId=${editionId}&view=leaderboard`, users[0].token));
        assert.deepEqual(board.leaderboard.map(row => row.points), [15, -5]);
        const rematch = await api(endpoint(true, 'battles'), cto.token, stamp({ editionId, action: 'draw', revision, attackerId: defender.teamId, defenderId: attacker.teamId }));
        assert.equal(rematch.data.code, 'CONFLICT');
        await edit('stage', 'freeze');
        await edit('stage', 'continue');
        const hidden = ok(await api(`${endpoint(false, 'me')}?editionId=${editionId}&view=leaderboard`, users[0].token));
        assert.equal(hidden.leaderboard, null);
        for (const row of add) await edit('scores', 'save', { teamId: row.teamId, field: 'final', value: 90 });
        await edit('stage', 'complete');
        await edit('stage', 'continue');
        const unpublished = ok(await api(`${endpoint(false, 'me')}?editionId=${editionId}`, users[0].token));
        assert.equal(unpublished.result, null);
        const standings = await post('scores', { action: 'standings', editionId, limit: 1 });
        assert.equal(standings.rows[0].rank, 1);
        assert.ok(standings.rows[0].name && standings.rows[0].teamNames.team.captain);
        assert.match(standings.rows[0].hackopolyTeamId, /^HP00[12]$/);
        const moreStandings = await post('scores', { action: 'standings', editionId, cursor: standings.next });
        assert.equal(moreStandings.rows[0].rank, 2);
        if (suffix === 'A') assert.equal((await api(endpoint(true, 'editions'), organiser.token, stamp({ action: 'archive', editionId, revision: (await get(editionId)).revision, confirmed: true }))).data.code, 'WRONG_STAGE');
        await edit('stage', 'publishResults');
        const results = await fetch(`${origin}${endpoint(true, 'export')}`, { method: 'POST', headers: { Origin: origin, Authorization: `Bearer ${cto.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ editionId, report: 'scores', format: 'csv' }) });
        assert.equal(results.status, 200);
        assert.match(await results.text(), suffix === 'A' ? /90\.5/ : /90\.25/);
        const teams = await editionDoc.collection('teams').get();
        const ledger = await editionDoc.collection('ledger').get();
        for (const team of teams.docs) for (const account of ['wallet', 'board']) {
            assert.equal(ledger.docs.filter(entry => entry.get('teamId') === team.id && entry.get('account') === account).reduce((total, entry) => total + entry.get('amount'), 0), team.get(account));
        }
        assert.equal(await banner(), null);
        await edit('editions', 'publishRecap', { confirmed: true, archiveSummary: `Public synthetic results for ${code}.` }, organiser);
        const landing = await fetch(`${origin}/hackopoly`);
        assert.match(await landing.text(), new RegExp(code));
        await edit('editions', 'archive', { confirmed: true });
        const archived = await fetch(`${origin}/hackopoly/editions/${code}`);
        assert.match(await archived.text(), new RegExp(`Public synthetic results for ${code}`));
        assert.equal((await eventDoc.get()).get('registrationStatus'), 'closed');
        const historical = ok(await api(`${endpoint(false, 'me')}?editionId=${editionId}`, users[0].token));
        assert.equal(historical.edition.status, 'archived');
        const archivedRegistrations = await post('teams', { action: 'registrations', editionId });
        assert.equal(archivedRegistrations.rows.length, 2);
        assert.ok(archivedRegistrations.rows.every(row => row.members.length === 2));
        assert.equal(historical.result.total, suffix === 'A' ? 90.5 : 90.25);
        if (suffix === 'B') {
            // Simulate one approved team and its already-published immutable result from before the ID feature.
            const missing = preview.rows[0];
            const oldData = { hackopolyTeamId: null, hackopolyTeamNumber: null };
            const teamId = add[0].teamId;
            const resultRevision = (await get(editionId)).resultRevision;
            const snapshot = editionDoc.collection('snapshots').doc(resultRevision).collection('rows').doc(teamId);
            await Promise.all([
                db.doc(`registrations/${missing.id}`).update(oldData),
                editionDoc.collection('teams').doc(teamId).update({ hackopolyTeamId: null }),
                editionDoc.collection('liveStandings').doc(teamId).update({ hackopolyTeamId: null }),
                snapshot.update({ hackopolyTeamId: null }),
                db.doc(`registrations/${eventId}_legacyPending`).set({ eventId, status: 'registered', approvalStatus: 'pending' }),
                db.doc(`registrations/${eventId}_legacyRejected`).set({ eventId, status: 'cancelled', approvalStatus: 'rejected' }),
            ]);
            assert.deepEqual(await post('teams', { action: 'backfillIds', editionId }), { assigned: 1, next: null });
            assert.deepEqual(await post('teams', { action: 'backfillIds', editionId }), { assigned: 0, next: null });
            for (const path of [`registrations/${missing.id}`, `hackopoly/${editionId}/teams/${teamId}`, `hackopoly/${editionId}/liveStandings/${teamId}`]) {
                assert.equal((await db.doc(path).get()).get('hackopolyTeamId'), 'HP003');
            }
            assert.equal((await snapshot.get()).get('hackopolyTeamId'), null);
            for (const key of ['legacyPending', 'legacyRejected']) assert.equal((await db.doc(`registrations/${eventId}_${key}`).get()).get('hackopolyTeamId'), undefined);
            const rankings = ok(await api(`${endpoint(false, 'me')}?editionId=${editionId}&view=leaderboard`, account.token));
            assert.ok(rankings.finalRanks.some(row => row.hackopolyTeamId === 'HP003'));
            const csv = await fetch(`${origin}${endpoint(true, 'export')}`, { method: 'POST', headers: { Authorization: `Bearer ${cto.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ editionId, report: 'scores', format: 'csv' }) });
            assert.equal(csv.status, 200);
            assert.match(await csv.text(), /"HP003"/);
        }

        const direct = await fetch(`http://127.0.0.1:8197/v1/projects/demo-relu/databases/demo-db/documents/hackopoly/${editionId}/teams/${add[0].teamId}`, { headers: { Authorization: `Bearer ${users[0].token}` } });
        assert.equal(direct.status, 403);
        if (suffix === 'A') {
            const previous = await get(editionId);
            await edit('stage', 'correctPoints', { teamId: attacker.teamId, account: 'board', amount: -20, reason: 'Synthetic correction', confirmed: true });
            await edit('stage', 'continue');
            await edit('stage', 'complete');
            await edit('stage', 'continue');
            assert.equal((await get(editionId)).publishedResultRevision, previous.publishedResultRevision);
            await edit('stage', 'publishResults', { confirmed: true });
            const revised = await get(editionId);
            assert.notEqual(revised.publishedResultRevision, previous.publishedResultRevision);
            const originalResult = await editionDoc.collection('snapshots').doc(previous.publishedResultRevision).get();
            assert.equal(originalResult.get('kind'), 'results');
            assert.equal((await editionDoc.collection('snapshotSupersessions').doc(previous.publishedResultRevision).get()).get('successor'), revised.publishedResultRevision);
        }
        return { editionId, purchase, teamIds: add.map(row => row.teamId), ledger: ledger.size, statementId: statement.id };
    };
    const a = await run('A');
    const prior = (await db.doc(`hackopoly/${a.editionId}`).get()).data();
    const b = await run('B', a);
    assert.notEqual(a.editionId, b.editionId);
    assert.ok(a.teamIds.every(id => !b.teamIds.includes(id)));
    assert.notEqual(a.statementId, b.statementId);
    assert.deepEqual((await db.doc(`hackopoly/${a.editionId}`).get()).data(), prior);
    const renewed = await fetch('http://127.0.0.1:9197/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: cto.email, password: cto.password, returnSecureToken: true }),
    });
    const recent = (await renewed.json()).idToken;
    assert.ok(recent, 'Expected a fresh sign-in for destructive cleanup');
    const deleteExternal = await fetch(`${origin}/api/admin/delete-user?uid=${outsider.uid}`, {
        method: 'DELETE', headers: { Origin: origin, Authorization: `Bearer ${recent}` },
    });
    assert.equal(deleteExternal.status, 200, await deleteExternal.text());
    for (const id of [a.editionId, b.editionId]) {
        const edition = db.doc(`hackopoly/${id}`);
        assert.equal((await edition.collection('roster').doc(outsider.uid).get()).exists, false);
        const redacted = await edition.collection('invites').get();
        assert.ok(redacted.docs.some(row => row.get('claimedUid') === null && row.get('email') === '' && row.get('status') === 'revoked'));
        assert.equal((await api(`${endpoint(false, 'me')}?editionId=${id}`, outsider.token)).status, 401);
        const historical = ok(await api(`${endpoint(false, 'me')}?editionId=${id}`, users[0].token));
        assert.equal(historical.edition.status, 'archived');
        assert.ok(historical.result);
    }
    for (const format of ['csv', 'xlsx']) {
        const report = await fetch(`${origin}/api/admin/hackopoly/export`, {
            method: 'POST', headers: { Origin: origin, Authorization: `Bearer ${recent}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ editionId: a.editionId, report: 'scores', format }),
        });
        assert.equal(report.status, 200);
        assert.match(report.headers.get('content-disposition') ?? '', new RegExp(`\\.${format}"$`));
        if (format === 'csv') {
            const csv = await report.text();
            assert.match(csv, /"rank".*"total"/);
            assert.ok(csv.includes(`TEST-${nonce}-A`));
        } else assert.equal(Buffer.from(await report.arrayBuffer()).subarray(0, 4).toString('hex'), '504b0304');
    }
    console.log('Published score exports returned actual CSV and XLSX downloads.');
    const stale = await api(endpoint(false, 'purchase'), users[0].token, { ...a.purchase, requestId: randomUUID() });
    assert.equal(stale.data.code, 'CONFLICT');
    for (const [label, samples] of Object.entries(timings)) {
        samples.sort((a, b) => a - b);
        console.log(`Local ${label}: ${samples.length} concurrent calls, p95 ${Math.round(samples[Math.ceil(samples.length * .95) - 1])} ms (including retries).`);
    }
    console.log(`Transient BUSY responses retried with the original request ID: ${busyRetries}.`);
    console.log(`Two independent real-path emulator editions reached published results and archive: ${a.ledger} and ${b.ledger} reconciled ledger entries.`);
} finally {
    // Free only this test run’s pointer after an interrupted fixture. Never
    // clear someone else’s edition or rewrite its historical ledger.
    await db.runTransaction(async tx => {
        const ref = db.doc('hackopoly_config/current');
        const pointer = await tx.get(ref);
        if (ownEditions.has(pointer.get('editionId'))) tx.update(ref, { editionId: null, revision: (pointer.get('revision') ?? 0) + 1 });
    });
    await db.terminate();
    await Promise.all([deleteApp(app), deleteApp(authApp)]);
}
