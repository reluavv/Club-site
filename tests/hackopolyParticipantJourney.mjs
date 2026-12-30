// One synthetic published edition, from verified registration to archived auction results.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { rules } from './hackopoly.fixture.mjs';
import { authAction } from './hackopolyMail.mjs';

const origin = process.env.HACKOPOLY_TEST_ORIGIN ?? 'http://127.0.0.1:3427';
assert.match(origin, /^http:\/\/(?:127\.0\.0\.1:342[79]|localhost:3000)$/);
process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9197';
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8197';
process.env.METADATA_SERVER_DETECTION = 'none';
const app = initializeApp({ projectId: 'demo-relu' });
const authApp = initializeApp({ projectId: 'demo-relu', credential: { getAccessToken: async () => ({ access_token: 'owner', expires_in: 3600 }) } }, 'journey-auth');
const db = getFirestore(app, 'demo-db');
const auth = getAuth(authApp);
const nonce = randomUUID().slice(0, 8).toUpperCase();
const code = `JOURNEY-${nonce}`;
const path = `/hackopoly/editions/${code}`;
const domains = ['AI', 'Web', 'Systems', 'Design'].map(name => ({ id: name.toLowerCase(), name, description: `Build a solution for the ${name} track.` }));
let editionId;
let browser;
const createdAccounts = [];
async function account(label, index) {
    const email = `${label}-${nonce}@${index == null ? 'example.test' : 'av.students.amrita.edu'}`;
    const password = randomUUID();
    const { uid } = await auth.createUser({ email, password, emailVerified: true, displayName: label });
    createdAccounts.push(uid);
    const { idToken } = await authAction('signInWithPassword', { email, password, returnSecureToken: true });
    if (index != null) await db.doc(`users/${uid}`).set({ email, displayName: label, rollNo: `AM.AI.U4AIE${String(index + 1).padStart(5, '0')}`, mobile: '9000000000', class: 'AIE', section: 'A', isVerified: true });
    return { uid, email, password, token: idToken };
}
async function call(route, user, input) {
    const res = await fetch(`${origin}/api/${route}`, { method: input ? 'POST' : 'GET', headers: { Origin: origin, Authorization: `Bearer ${user.token}`, 'Content-Type': 'application/json' }, body: input ? JSON.stringify(input) : undefined, signal: AbortSignal.timeout(90000) });
    const raw = await res.text();
    assert.equal(res.status, 200, `${route}/${input?.action ?? 'get'} ${raw.slice(0, 500)}`);
    return JSON.parse(raw);
}
try {
    assert.equal((await db.doc('hackopoly_config/current').get()).get('editionId') ?? null, null, 'The isolated database must not have another active edition');
    const cto = await account('journey-cto');
    await db.doc(`admins/${cto.uid}`).set({ role: 'CTO', status: 'active', displayName: 'Synthetic CTO' });
    const people = await Promise.all(Array.from({ length: 8 }, (_, i) => account(`student-${i}`, i)));
    const venue = 'Synthetic ReLU lab';
    const now = Date.now();
    const schedule = { opensAt: now - 60_000, closesAt: now + 3600_000, requireApproval: true };
    ({ editionId } = await call('admin/hackopoly/editions', cto, { action: 'create', code, name: 'Synthetic Auction Journey', rehearsal: false, requestId: randomUUID(), schedule,
        details: { name: 'Synthetic Auction Journey', venue, timezone: 'Asia/Kolkata', startsAt: now + 7200_000, endsAt: now + 14400_000, about: 'Synthetic registration-to-results rehearsal.', archiveSummary: 'Four teams completed the competition.',
            rules: { ...rules, domains, liveAuction: true, startingPoints: 100, priceCap: 100, maxPurchases: 1, maxTeams: 4, auctionBoardFormula: 'nonnegative-times-multiplier' } } }));
    const eventId = `hackopoly-${editionId}`;
    const edition = db.doc(`hackopoly/${editionId}`);
    const edit = async (route, action, extra = {}) => call(`admin/hackopoly/${route}`, cto, { editionId, requestId: randomUUID(), action, revision: (await edition.get()).get('revision'), ...extra });
    await edit('editions', 'approveRegistration', { confirmed: true });
    await edit('editions', 'publish', { confirmed: true });
    const banner = await call('hackopoly/banner', cto);
    assert.equal(banner.action, `${path}/register`);
    let page;
    const browserErrors = [];
    if (process.env.PLAYWRIGHT_MODULE) {
        const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
        browser = await chromium.launch({ channel: 'chrome', headless: true });
        if (origin === 'http://localhost:3000' && process.env.HACKOPOLY_SKIP_VERIFIED_EDIT !== '1') {
            const admin = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' });
            admin.setDefaultTimeout(45000);
            await admin.goto(`${origin}/auth/login`);
            await admin.getByLabel('Email', { exact: true }).fill(cto.email);
            await admin.getByLabel('Password', { exact: true }).fill(cto.password);
            await admin.getByRole('button', { name: 'Sign in', exact: true }).click();
            await admin.getByRole('navigation', { name: 'Workspace navigation' }).getByRole('link', { name: 'Hackopoly', exact: true }).click();
            const selector = admin.getByLabel('Current workspace edition');
            await selector.selectOption(editionId);
            const openSettings = () => admin.getByText('Configure event, registration and domains', { exact: true }).click();
            await openSettings();
            const settings = admin.getByRole('button', { name: 'Save edition settings' });
            const field = admin.getByLabel('Registration closes (IST)');
            await field.fill(new Date(schedule.closesAt + (30 + 330) * 60_000).toISOString().slice(0, 16));
            const expected = Date.parse(`${await field.inputValue()}:00+05:30`);
            const saved = admin.waitForResponse(response => response.url().endsWith('/api/admin/hackopoly/editions') && response.request().postDataJSON()?.action === 'update');
            await settings.click();
            assert.equal((await saved).status(), 200);
            assert.equal((await db.doc(`events/${eventId}`).get()).get('registrationClosesAt'), expected);
            await admin.reload();
            await openSettings();
            await field.waitFor();
            assert.equal(Date.parse(`${await field.inputValue()}:00+05:30`), expected);
            console.log('Signed-in organiser saved a registration deadline on localhost:3000; linked event and reload agree.');
            await admin.close();
        }
        page = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });
        page.setDefaultTimeout(45000);
        page.on('pageerror', error => browserErrors.push(error.message));
        page.on('console', message => {
            if (/Error fetching user profile|hydrat|Content Security Policy/i.test(message.text())) browserErrors.push(message.text());
        });
        await page.goto(`${origin}/hackopoly`);
        const declineAnalytics = page.getByRole('button', { name: 'Decline', exact: true });
        if (await declineAnalytics.isVisible()) await declineAnalytics.click();
        await page.getByRole('link', { name: 'Register your team', exact: true }).click();
        await page.getByRole('button', { name: 'Sign in to register' }).click();
        await page.getByLabel('Email', { exact: true }).fill(people[0].email);
        await page.getByLabel('Password', { exact: true }).fill(people[0].password);
        await page.getByRole('button', { name: 'Sign in', exact: true }).click();
        await page.getByRole('button', { name: 'Register Now', exact: true }).click();
        try { await page.getByRole('button', { name: /Create a Team/i }).click({ timeout: 15000 }); }
        catch (error) {
            console.error('Registration UI diagnostics:', await page.locator('body').innerText(), browserErrors);
            throw error;
        }
        await page.getByLabel('Team Name').fill('Synthetic AI');
    }
    const teams = [];
    for (const [i, domain] of domains.entries()) {
        const [captain, partner] = people.slice(i * 2, i * 2 + 2);
        const register = (user, action, extra = {}) => call('registrations', user, { eventId, action, ...extra });
        let registrationId;
        if (i === 0 && page) {
            const response = page.waitForResponse(res => res.request().method() === 'POST' && res.url().endsWith('/api/registrations'));
            await page.getByRole('button', { name: 'Create Team & Invite Members' }).click();
            const result = await response;
            assert.equal(result.status(), 200);
            ({ registrationId } = await result.json());
            await page.getByText('Manage Team', { exact: true }).waitFor();
        } else ({ registrationId } = await register(captain, 'register', { teamName: `Synthetic ${domain.name}` }));
        await register(captain, 'invite', { targetUserId: partner.uid });
        await register(partner, 'respond', { invitationId: `${eventId}_${partner.uid}`, response: 'accepted' });
        await register(cto, 'reviewRegistration', { registrationId, decision: 'approve' });
        teams.push({ captain, registrationId, domain, teamId: '' });
    }
    await edit('editions', 'closeRegistration', { confirmed: true });
    for (const team of teams) {
        ({ teamId: team.teamId } = await edit('teams', 'sync', { registrationId: team.registrationId, domainId: page && team === teams[0] ? null : team.domain.id }));
        for (let i = 0; i < 4; i++) await edit('statements', 'save', { statement: { code: `${team.domain.id.toUpperCase()}-${i}`, domainId: team.domain.id, title: `${team.domain.name} challenge ${i + 1}`, summary: 'Build a demo and explain its trade-offs.', body: '**Deliverable:** Working prototype and short demo.', basePrice: 10, ...(i === 0 ? { auctionSlots: 1 } : {}), published: true, archived: false } });
    }
    if (page) {
        await page.goto(`${origin}${path}/dashboard`);
        await page.getByRole('heading', { name: 'Choose your domain' }).waitFor();
        await page.getByLabel('Team domain').selectOption('ai');
        await page.getByRole('button', { name: 'Save domain' }).click();
        await page.getByText('Team domain saved.', { exact: true }).waitFor();
        assert.equal((await edition.collection('teams').doc(teams[0].teamId).get()).get('domainId'), 'ai');
    }
    await edit('editions', 'approveRules', { confirmed: true });
    const stage = (action, fields = {}) => edit('stage', action, fields);
    const finish = async action => { await stage(action); for (let i = 0; i < 10 && (await edition.get()).get('operationId'); i++) await stage('continue'); assert.equal((await edition.get()).get('operationId'), null); };
    await finish('release');
    console.log('Published registration, four accepted rosters, statement overrides and real release passed.');
    const state = async team => (await edition.collection('auctionDomains').doc(team.domain.id).get()).data();
    const host = async (team, action) => call('admin/hackopoly/auction', cto, { action, editionId, domainId: team.domain.id, requestId: randomUUID(), revision: (await state(team))?.revision ?? 0 });
    await Promise.all(teams.map(team => host(team, 'prepare')));
    assert.ok((await Promise.all(teams.map(state))).every(room => room.order.filter(slot => slot.capacity === 1).length === 1));
    if (page) {
        await page.goto(`${origin}${path}/dashboard`);
        await page.getByRole('heading', { name: 'Event timeline' }).waitFor();
        await page.getByRole('link', { name: 'Open the auction room' }).click();
        await page.getByRole('heading', { name: 'Your bid' }).waitFor();
    }
    const durations = [];
    for (const pass of [1, 2]) {
        await Promise.all(teams.map(team => host(team, 'preview')));
        assert.ok((await Promise.all(teams.map(state))).every(room => room.pass === pass));
        await Promise.all(teams.map(team => host(team, 'start')));
        if (pass === 2) {
            const bids = teams.slice(page ? 1 : 0, 3).map(async team => call('hackopoly/auction', team.captain, { action: 'bid', editionId, domainId: team.domain.id, roundId: (await state(team)).round.id, amount: 10, expectedHighest: 9, opening: true, teamHint: team.teamId, requestId: randomUUID() }));
            if (page) bids.push((async () => {
                const response = page.waitForResponse(res => res.request().method() === 'POST' && res.url().endsWith('/api/hackopoly/auction'));
                await page.getByRole('button', { name: 'Take an opening slot · 10 pts' }).click();
                assert.equal((await response).status(), 200);
                await page.getByText('You’re in a winning spot at 10 points.', { exact: false }).waitFor();
                assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

            })());
            await Promise.all(bids);
        }
        const through = Date.now() + 19_000;
        let rooms;
        do { rooms = await Promise.all(teams.map(state)); if (!rooms.every(room => room.round.settled)) await sleep(200); }
        while (!rooms.every(room => room.round.settled) && Date.now() < through);
        assert.ok(rooms.every(room => room.round.settled), `No automatic settlement in pass ${pass}`);
        durations.push(rooms.map(({ round }) => round.settledAt - (round.closedDeadline - 10_000)));
        assert.ok(durations.at(-1).every(elapsed => elapsed >= 10_000 && elapsed < 15_000));
    }
    await Promise.all(teams.map(team => host(team, 'allocate')));
    await stage('development');
    if (page) {
        await page.getByRole('link', { name: 'Team dashboard' }).click();
        await page.getByRole('heading', { name: 'Build your solution' }).waitFor();
        await page.getByRole('navigation', { name: 'Edition team tools' }).getByRole('link', { name: 'Statements' }).click();
        await page.getByText(/Working prototype and short demo/).first().waitFor({ state: 'attached' });
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    for (const team of teams) await edit('scores', 'save', { teamId: team.teamId, field: 'idea', value: 80 });
    await stage('monopolyNight');
    if (page) {
        await page.goto(`${origin}${path}/leaderboard`);
        await page.getByRole('heading', { name: 'Live standings' }).waitFor();
    }
    await finish('freeze');
    for (const team of teams) await edit('scores', 'save', { teamId: team.teamId, field: 'final', value: 90 });
    await finish('complete');
    await stage('publishResults', { confirmed: true });
    await edit('editions', 'archive', { confirmed: true });
    const purchases = await edition.collection('purchases').get();
    assert.equal(purchases.size, 4);
    for (const [i, team] of teams.entries()) {
        const result = await call(`hackopoly/me?code=${code}&view=leaderboard`, team.captain);
        assert.equal(result.team.wallet, 90);
        assert.equal(result.team.auction.paid, 10);
        assert.equal(result.finalRanks.length, 4);
        assert.ok(Number.isFinite(result.result.total));
        const match = (await edition.collection('teams').doc(team.teamId).get()).get('auction.method');
        assert.equal(match, i === 3 ? 'matching' : 'bid');
        const wallet = await edition.collection('ledger').where('teamId', '==', team.teamId).get();
        assert.equal(wallet.docs.filter(row => row.get('account') === 'wallet').reduce((sum, row) => sum + row.get('amount'), 0), 90);
    }
    if (process.env.PLAYWRIGHT_MODULE) {
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.emulateMedia({ colorScheme: 'light' });
        await page.goto(`${origin}${path}/leaderboard`);
        await page.getByRole('heading', { name: 'Final rankings' }).waitFor();
        await page.getByRole('heading', { name: 'Final score' }).waitFor();
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await page.goto(`${origin}/hackopoly`);
        await page.getByRole('link', { name: /Synthetic Auction Journey/ }).click();
        await page.getByRole('heading', { name: 'Synthetic Auction Journey', exact: true }).waitFor();
        assert.deepEqual(browserErrors, []);
        console.log('Signed-in Chrome journey: created team, selected domain, bid, read requirements, and viewed live standings, final results and archive.');
    }
    console.log('Verified one registered edition through both passes, bid and fallback allocation, development, Monopoly Night, scoring, rankings, results and archive. Server elapsed ms by pass and domain:', JSON.stringify(durations));
} finally {
    await browser?.close();
    if (editionId) {
        await db.runTransaction(async tx => {
            const ref = db.doc('hackopoly_config/current');
            if ((await tx.get(ref)).get('editionId') === editionId) tx.update(ref, { editionId: null });
        });
        const eventId = `hackopoly-${editionId}`;
        const related = await Promise.all(['registrations', 'invitations'].map(name => db.collection(name).where('eventId', '==', eventId).get()));
        await Promise.all([
            ...related.flatMap(snapshot => snapshot.docs.map(row => row.ref.delete())),
            ...[`hackopoly/${editionId}`, `hackopoly_codes/${code}`, `hackopoly_events/${eventId}`, `events/${eventId}`, `event_drafts/${eventId}`].map(path => db.recursiveDelete(db.doc(path))),
        ]);
    }
    await Promise.all(createdAccounts.flatMap(uid => [auth.deleteUser(uid), ...['users', 'admins', 'hackopoly_memberships', 'hackopoly_access'].map(name => db.recursiveDelete(db.doc(`${name}/${uid}`)))]));
    await db.terminate();
    await Promise.all([deleteApp(app), deleteApp(authApp)]);
}
