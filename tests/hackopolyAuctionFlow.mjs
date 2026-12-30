// Synthetic four-domain check on the dedicated localhost demo stack only.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { rules } from './hackopoly.fixture.mjs';

process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9197';
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8197';
process.env.METADATA_SERVER_DETECTION = 'none';
const origin = process.env.HACKOPOLY_BENCHMARK_ORIGIN ?? 'http://127.0.0.1:3427';
assert.match(origin, /^http:\/\/127\.0\.0\.1:342[789]$/, 'Only the isolated local demo app is supported');
const app = initializeApp({ projectId: 'demo-relu' });
const authApp = initializeApp({ projectId: 'demo-relu', credential: { getAccessToken: async () => ({ access_token: 'owner', expires_in: 3600 }) } }, 'test-auth');
const db = getFirestore(app, 'demo-db');
const editionId = `auction-${randomUUID()}`;
const ref = db.collection('hackopoly').doc(editionId);
const code = `AUCTION-${editionId.slice(-12).toUpperCase()}`;
const domains = ['ai', 'web', 'systems', 'design'];
const sleeps = ms => new Promise(resolve => setTimeout(resolve, ms));
async function login(label) {
    const email = `${label}-${editionId}@example.test`;
    const password = randomUUID();
    const user = await getAuth(authApp).createUser({ email, password, emailVerified: true });
    const response = await fetch('http://127.0.0.1:9197/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }),
    });
    assert.equal(response.status, 200);
    return { uid: user.uid, token: (await response.json()).idToken, email, password };
}
async function api(path, user, data, retries = 3) {
    const body = { editionId, requestId: randomUUID(), ...data };
    const start = performance.now();
    const res = await fetch(`${origin}/api/${path}`, { method: 'POST', headers: { Origin: origin, Authorization: `Bearer ${user.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body), signal: AbortSignal.timeout(90000) });
    const content = res.headers.get('content-type') ?? '';
    assert.ok(content.includes('application/json'), `${path} returned ${res.status} and ${content}; check server logs`);
    const result = { ...(await res.json()), httpStatus: res.status, responseMs: performance.now() - start };
    if (result.httpStatus === 503 && result.code === 'BUSY' && retries && body.action !== 'bid') { await sleeps(100 + Math.random() * 300); return api(path, user, body, retries - 1); }
    return result;
}
const ok = result => { assert.equal(result.httpStatus, 200, JSON.stringify(result)); return result; };
const state = async domain => (await ref.collection('auctionDomains').doc(domain).get()).data();
const posted = (domain, user, input) => api('hackopoly/auction', user, { domainId: domain, ...input });
try {
    const cto = await login('cto');
    await db.doc(`admins/${cto.uid}`).set({ role: 'CTO', status: 'active', displayName: 'Auction rehearsal' });
    const organiser = async (domain, action, extra = {}) => ok(await api('admin/hackopoly/auction', cto, { domainId: domain, action, revision: (await state(domain))?.revision ?? 0, ...extra }));
    const batch = db.batch();
    const since = Date.now();
    batch.set(ref, { schemaVersion: 1, code, name: 'Auction rehearsal', timezone: 'Asia/Kolkata', rehearsal: true, status: 'published', outcome: null, stage: 'released', revision: 0,
        ruleRevision: 0, operationId: null, stageEndsAt: null, pausedRemainingMs: null, frozenRevision: null, publishedResultRevision: null,
        createdAt: since, updatedAt: since, eventId: null, pricesFinalisedAt: null, priceVersion: 0, purchasesClosed: false, teamCount: 48,
        rules: { ...rules, liveAuction: true, auctionStatementCapacity: 3, startingPoints: 100, maxPurchases: 1, leaderboardVisible: true, domains: domains.map(id => ({ id, name: id, description: '' })) } });
    batch.set(db.doc(`hackopoly_codes/${code}`), { editionId });
    const roster = {};
    for (const domain of domains) {
        roster[domain] = await Promise.all(Array.from({ length: 12 }, (_, index) => login(`${domain}-${index}`)));
        roster[domain].forEach((person, i) => {
            const teamId = `${domain}-${i}`;
            const member = { uid: person.uid, name: 'Synthetic Captain', kind: 'external', institution: null, rollNo: null };
            batch.set(ref.collection('teams').doc(teamId), { label: teamId, name: teamId, domainId: domain, leaderUid: person.uid, members: [member], status: 'active',
                registrationId: null, wallet: 100, board: 0, initialWallet: 100, initialBoard: 0, interestIds: [], purchaseCount: 0, attacksUsed: 0, timesChallenged: 0, surrendered: false, pendingBattle: null, revision: 0, createdAt: since });
            batch.set(ref.collection('roster').doc(person.uid), { teamId, active: true });
            for (const account of ['wallet', 'board']) batch.set(ref.collection('ledger').doc(`${teamId}-${account}`), { teamId, account, type: 'opening', amount: account === 'wallet' ? 100 : 0, createdAt: since });
        });
        for (let i = 0; i < 4; i++) batch.set(ref.collection('statements').doc(`${domain}-s${i}`), { code: `S${i}`, domainId: domain, title: `Synthetic ${domain} statement ${i}`, summary: 'Synthetic', body: 'Rehearsal only', published: true, archived: false, basePrice: 10, sold: 0 });
    }
    await batch.commit();
    await Promise.all(domains.map(domain => organiser(domain, 'prepare')));
    const listing = await fetch(`${origin}/api/hackopoly/auction?code=${code}`, { headers: { Authorization: `Bearer ${roster.ai[0].token}` } });
    assert.equal(listing.status, 200);
    const visible = async (domain, user) => fetch(`http://127.0.0.1:8197/v1/projects/demo-relu/databases/demo-db/documents/hackopoly/${editionId}/auctionLive/${domain}`, { headers: { Authorization: `Bearer ${user.token}` } });
    assert.equal((await visible('ai', roster.ai[0])).status, 200);
    assert.equal((await visible('web', roster.ai[0])).status, 403);
    const rankings = (await state('ai')).order.map(slot => slot.id);
    ok(await posted('ai', roster.ai[0], { action: 'preferences', rankings }));
    if (process.env.PLAYWRIGHT_MODULE) {
        const { smokeAuctionRoom } = await import('./hackopolyAuctionBrowser.mjs');
        await smokeAuctionRoom({ origin, code, user: roster.ai[0], domain: 'ai', cto, editionId: ref.id });
    }
    await Promise.all(domains.filter(domain => domain !== 'ai' || !process.env.PLAYWRIGHT_MODULE).map(domain => organiser(domain, 'preview')));
    const rounds = Object.fromEntries(await Promise.all(domains.map(async domain => [domain, (await state(domain)).round.id])));
    // Warm route compilation/auth and dispatch from each domain start response;
    // waiting for every organiser would consume the earlier domains' idle windows.
    await Promise.all(domains.map(domain => posted(domain, roster[domain][0], { action: 'bid', roundId: rounds[domain], expectedHighest: 9, amount: 10, teamHint: `${domain}-0` })));
    assert.equal((await posted('ai', roster.ai[0], { action: 'bid', roundId: rounds.ai, expectedHighest: 9, amount: 100, teamHint: 'ai-1' })).httpStatus, 403);
    const t0 = performance.now();
    const attempts = (await Promise.all(domains.map(async domain => {
        await organiser(domain, 'start');
        return Promise.all(roster[domain].map((user, i) => posted(domain, user, { action: 'bid', roundId: rounds[domain], expectedHighest: 9, amount: 10, teamHint: `${domain}-${i}`, requestId: randomUUID() })));
    }))).flat();
    assert.equal(attempts.length, 48);
    const accepted = attempts.filter(result => result.httpStatus === 200);
    assert.equal(accepted.length, 4, 'Exactly one same-price bid per domain may win');
    for (const row of accepted) assert.equal(row.deadline - row.acceptedAt, 10_000);
    const rejections = Object.fromEntries([...new Set(attempts.filter(row => row.httpStatus !== 200).map(row => row.code))].map(code => [code, attempts.filter(row => row.code === code).length]));
    const p95 = values => { const ordered = values.filter(Number.isFinite).sort((a, b) => a - b); return ordered.length ? Math.round(ordered[Math.ceil(ordered.length * .95) - 1]) : null; };
    console.log(JSON.stringify({ rejections, responseP95Ms: p95(attempts.map(row => row.responseMs)), acceptanceP95Ms: p95(accepted.map(row => row.acceptanceMs)), retries: accepted.reduce((sum, row) => sum + (row.transactionAttempts ?? 1) - 1, 0) }));
    console.log(`48 attempted bids across four simultaneous domains: ${accepted.length} accepted in ${Math.round(performance.now() - t0)} ms.`);
    assert.ok(attempts.every(result => result.httpStatus === 200 || result.code === 'STALE_BID'), 'A healthy burst should not lose bids to deadlines, contention or infrastructure errors');
    const cross = await posted('web', roster.ai[0], { action: 'bid', roundId: rounds.web, expectedHighest: 9, amount: 100 });
    assert.equal(cross.httpStatus, 403);
    async function settleAll() {
        const open = await Promise.all(domains.map(state));
        const deadline = Math.max(0, ...open.map(item => item.round?.deadline ?? 0));
        if (deadline > Date.now()) await sleeps(deadline - Date.now() + 35);
        await Promise.all(domains.map(domain => organiser(domain, 'tick')));
    }
    // Give the server-side deadline task time to settle without a browser or tick call.
    const until = Math.max(...accepted.map(row => row.deadline)) + 10_000;
    while (!(await Promise.all(domains.map(state))).every(item => item.round.settled) && Date.now() < until) await sleeps(200);
    assert.ok((await Promise.all(domains.map(state))).every(item => item.round.settled), 'Server failed to settle an idle round without a client tick');
    const idleTimings = await Promise.all(domains.map(async domain => {
        const { round } = await state(domain);
        assert.ok(round.settledAt >= round.closedDeadline && round.settledAt - round.closedDeadline < 5000, `Unprompted settlement lag in ${domain}: ${round.settledAt - round.closedDeadline} ms`);
        return [domain, round.settledAt - (round.closedDeadline - 10_000)];
    }));
    console.log('Unprompted settlement elapsed milliseconds from last accepted bid:', JSON.stringify(Object.fromEntries(idleTimings)));
    await settleAll(); // duplicate tick must be harmless
    if (process.env.HACKOPOLY_TEST_SCHEDULER_SECRET) {
        const domain = 'ai';
        // Model a committed deadline with its in-process wake-up lost. No
        // participant tick is involved in this scheduler recovery check.
        const round = (await state(domain)).round;
        const neverAwakened = { ...round, id: 'interrupted-wake', bids: [], deadline: Date.now() + 10_000, settled: false };
        await ref.collection('auctionDomains').doc(domain).update({ round: neverAwakened });
        const recovery = () => fetch(`${origin}/api/cron/hackopoly-auction?rehearsal=${editionId}`, { method: 'POST',
            headers: { Authorization: `Bearer ${process.env.HACKOPOLY_TEST_SCHEDULER_SECRET}` } });
        const early = await recovery();
        assert.equal(early.status, 200);
        assert.equal((await early.json()).settled, 0, 'Recovery must respect a live deadline');
        await sleeps(Math.max(0, neverAwakened.deadline - Date.now() + 35));
        const replies = await Promise.all([recovery(), recovery()]);
        replies.forEach(reply => assert.equal(reply.status, 200));
        const recovered = await Promise.all(replies.map(reply => reply.json()));
        assert.equal(recovered.reduce((sum, output) => sum + output.settled, 0), 1);
        assert.equal((await state(domain)).round.settled, true);
        await ref.collection('auctionDomains').doc(domain).update({ round });
        console.log('Scheduler recovered an expired round without a client; concurrent recovery ran settlement once.');
    }
    let winners = 0;
    for (const domain of domains) {
        const closed = await state(domain);
        assert.equal(closed.round.settled, true);
        assert.ok(closed.round.bids.length <= 3);
        assert.equal(new Set(closed.round.bids.map(row => row.teamId)).size, closed.round.bids.length);
        winners += closed.round.bids.length;
        assert.equal((await posted(domain, roster[domain][11], { action: 'bid', roundId: rounds[domain], expectedHighest: 9, amount: 100 })).httpStatus, 409);
    }
    // A deterministic live round exercises exact prices, unchanged retries and reservations.
    {
        const domain = 'web';
        await organiser(domain, 'preview');
        const nextRound = (await state(domain)).round;
        assert.equal(nextRound.slots, 3);
        const available = (await Promise.all(roster[domain].map(async (user, i) =>
            (await ref.collection('teams').doc(`${domain}-${i}`).get()).get('auction') ? null : { user, teamId: `${domain}-${i}` }))).filter(Boolean);
        const lowWallet = ref.collection('teams').doc(available[4].teamId);
        await lowWallet.update({ wallet: 10 });
        await organiser(domain, 'start');
        const offer = (i, expectedHighest, amount, requestId = randomUUID(), opening = false) => posted(domain, available[i].user, { action: 'bid', roundId: nextRound.id, expectedHighest, amount, requestId, ...(opening ? { opening: true } : {}), teamHint: available[i].teamId });
        const key = randomUUID();
        const first = ok(await offer(0, 9, 10, key));
        assert.equal(first.deadline - first.acceptedAt, 10_000);
        assert.equal((await offer(1, 9, 12)).code, 'STALE_BID', 'A still-affordable stale total must not be accepted');
        assert.equal((await offer(1, 10, 16)).code, 'INVALID_INCREMENT');
        assert.equal((await offer(4, 10, 11)).code, 'INSUFFICIENT_POINTS');
        await lowWallet.update({ wallet: 100 });
        assert.equal((await state(domain)).round.deadline, first.deadline, 'Rejected bids do not extend the clock');
        for (const row of [await offer(1, 10, 10, randomUUID(), true), await offer(2, 10, 13), await offer(1, 13, 16)]) {
            const accepted = ok(row);
            assert.equal(accepted.deadline - accepted.acceptedAt, 10_000);
        }
        const last = ok(await offer(3, 16, 21));
        assert.equal(last.deadline - last.acceptedAt, 10_000);
        assert.equal(ok(await offer(0, 9, 10, key)).sequence, first.sequence, 'Replay must return the original receipt');
        const competitive = (await state(domain)).round;
        assert.deepEqual(competitive.bids.map(row => [row.teamId, row.amount]), [[available[3].teamId, 21], [available[1].teamId, 16], [available[2].teamId, 13]]);
        assert.equal(competitive.deadline, last.deadline);
        await settleAll();
        assert.equal((await ref.collection('teams').doc(available[0].teamId).get()).get('wallet'), 100, 'Displaced team pays nothing');
        assert.equal((await ref.collection('teams').doc(available[1].teamId).get()).get('wallet'), 84, 'Raising replaces the previous reservation');
        winners += competitive.bids.length;
        console.log('Competitive pricing, stale rejection, displacement, replacement, receipt replay and settlement verified.');
    }
    // Deliberately leave subsequent slots unsold through both passes, then match.
    const canAdvance = item => item.order.some((slot, i) => slot.remaining > 0 && (item.pass === 1 || i > item.cursor));
    for (let round = 0; round < 7; round++) {
        const states = await Promise.all(domains.map(state));
        const pending = domains.filter((domain, i) => canAdvance(states[i]));
        if (!pending.length) break;
        await Promise.all(pending.map(domain => organiser(domain, 'preview')));
        await Promise.all(pending.map(async domain => {
            const beforeStart = Date.now();
            await organiser(domain, 'start');
            const { round } = await state(domain);
            assert.ok(round.deadline >= beforeStart + 10_000 && round.deadline <= Date.now() + 10_000, 'Each pass starts with a 10-second server deadline');
        }));
        await settleAll();
    }
    await Promise.all(domains.map(domain => organiser(domain, 'allocate')));
    const teams = await ref.collection('teams').get();
    const purchases = await ref.collection('purchases').get();
    assert.equal(teams.size, 48);
    assert.equal(purchases.size, 48);
    assert.ok(teams.docs.every(team => team.get('purchaseCount') === 1 && team.get('wallet') === 100 - team.get('auction.paid')));
    assert.equal(teams.docs.filter(team => team.get('auction.method') === 'bid').length, winners);
    assert.equal(teams.docs.filter(team => team.get('auction.method') === 'matching' && team.get('auction.multiplier') === 1).length, 48 - winners);
    const entries = await ref.collection('ledger').get();
    for (const team of teams.docs) assert.equal(entries.docs.filter(row => row.get('teamId') === team.id && row.get('account') === 'wallet').reduce((sum, row) => sum + row.get('amount'), 0), team.get('wallet'));
    async function stage(action) {
        const revision = (await ref.get()).get('revision');
        return ok(await api('admin/hackopoly/stage', cto, { action, revision }));
    }
    async function finish(action) {
        await stage(action);
        for (let i = 0; i < 10 && (await ref.get()).get('operationId'); i++) await stage('continue');
        assert.equal((await ref.get()).get('operationId'), null);
    }
    await stage('development');
    const scores = db.batch();
    for (const team of teams.docs) scores.set(ref.collection('scores').doc(team.id), { idea: 80, final: null, disqualified: false, reason: null, updatedAt: Date.now() });
    await scores.commit();
    await stage('monopolyNight');
    const battle = ok(await api('admin/hackopoly/battles', cto, { action: 'draw', revision: (await ref.get()).get('revision'), attackerId: 'ai-0', defenderId: 'ai-1' }));
    const battleRevision = (await ref.get()).get('revision');
    const judge = winnerId => api('admin/hackopoly/battles', cto, { action: 'result', revision: battleRevision, battleId: battle.battleId, winnerId });
    for (const result of await Promise.all([judge('ai-0'), judge('ai-0')])) ok(result);
    assert.equal((await judge('ai-1')).httpStatus, 409);
    const battleLedger = await ref.collection('ledger').where('ref', '==', battle.battleId).get();
    assert.equal(battleLedger.size, 2, 'Concurrent judging must credit exactly one outcome');
    const rescore = await api('admin/hackopoly/scores', cto, { action: 'save', revision: battleRevision, teamId: 'ai-0', field: 'idea', value: 88, reason: 'Synthetic audited correction' });
    ok(rescore);
    const scoreAudit = await ref.collection('audit').where('action', '==', 'score.save').get();
    assert.equal(scoreAudit.size, 1);
    assert.notEqual(scoreAudit.docs[0].get('changes.previous.idea'), scoreAudit.docs[0].get('changes.next.idea'));
    assert.equal(scoreAudit.docs[0].get('changes.next.idea'), 88);
    await finish('freeze');
    const finalScores = db.batch();
    for (const team of teams.docs) finalScores.update(ref.collection('scores').doc(team.id), { final: 90 });
    await finalScores.commit();
    await finish('complete');
    await stage('publishResults');
    const completed = (await ref.get()).data();
    const result = await ref.collection('snapshots').doc(completed.publishedResultRevision).collection('rows').doc('ai-0').get();
    assert.equal(result.get('points'), 15);
    assert.equal(result.get('total'), 91.1, 'Audited idea correction must count but an unapproved multiplier must not');
    assert.ok(result.get('auction.multiplier') >= 1);
    const winner = teams.docs.find(team => team.get('auction.method') === 'bid');
    const old = (await ref.get()).data();
    const domain = winner.get('domainId');
    const paid = winner.get('auction.paid');
    const originalStatement = winner.get('auction.statementId');
    const replacement = (await state(domain)).order.find(slot => slot.id !== originalStatement && slot.capacity > 0);
    const correction = { action: 'correctAuction', revision: old.revision, confirmed: true, teamId: winner.id, reason: 'Synthetic allocation incident replay', requestId: randomUUID() };
    const correct = fields => api('admin/hackopoly/stage', cto, { ...correction, ...fields });
    assert.equal((await correct({ statementId: `${domains.find(id => id !== domain)}-s0` })).httpStatus, 409);
    assert.equal((await correct({ statementId: replacement.id })).httpStatus, 409, 'A full slot cannot be overridden');
    // Inject one approved spare slot to rehearse recovery from an allocation incident.
    const room = ref.collection('auctionDomains').doc(domain);
    const beforeState = await state(domain);
    await room.update({ order: beforeState.order.map(slot => slot.id === replacement.id ? { ...slot, capacity: slot.capacity + 1 } : slot) });
    const balancesBefore = await winner.ref.get();
    const ledgerBefore = (await ref.collection('ledger').count().get()).data().count;
    const corrected = { statementId: replacement.id, multiplierMilli: 1150 };
    const receipt = ok(await correct(corrected));
    assert.equal(ok(await correct(corrected)).operationId, receipt.operationId, 'Retry must not create another correction');
    assert.equal((await correct({ ...corrected, multiplierMilli: 1160 })).httpStatus, 409);
    const correctedTeam = await winner.ref.get();
    assert.equal(correctedTeam.get('auction.statementId'), replacement.id);
    assert.equal(correctedTeam.get('auction.paid'), paid);
    assert.equal(correctedTeam.get('wallet'), balancesBefore.get('wallet'));
    assert.equal((await ref.collection('ledger').count().get()).data().count, ledgerBefore);
    const allocations = await ref.collection('allocations').where('teamId', '==', winner.id).get();
    assert.deepEqual(allocations.docs.filter(doc => doc.get('active')).map(doc => doc.get('statementId')), [replacement.id]);
    assert.equal(allocations.docs.find(doc => doc.get('statementId') === originalStatement)?.get('active'), false);
    const standing = await ref.collection('liveStandings').doc(winner.id).get();
    assert.equal(standing.get('statement'), replacement.title);
    assert.equal(standing.get('multiplier'), 1.15);
    assert.equal((await ref.collection('corrections').count().get()).data().count, 1);
    for (let i = 0; i < 10 && (await ref.get()).get('operationId'); i++) await stage('continue');
    await finish('complete');
    const fresh = (await ref.get()).data();
    ok(await api('admin/hackopoly/stage', cto, { action: 'publishResults', revision: fresh.revision, confirmed: true }));
    assert.equal((await ref.collection('snapshots').doc(fresh.resultRevision).collection('rows').doc(winner.id).get()).get('auction.multiplier'), 1.15);
    assert.ok((await ref.collection('snapshots').doc(old.publishedResultRevision).get()).exists);
    const preScore = (await ref.get()).data();
    const scoreCorrection = { action: 'correctScore', revision: preScore.revision, confirmed: true, teamId: 'ai-0', scoreKind: 'final', score: 92, reason: 'Synthetic final judging correction', requestId: randomUUID() };
    const revisedScore = ok(await api('admin/hackopoly/stage', cto, scoreCorrection));
    assert.equal(ok(await api('admin/hackopoly/stage', cto, scoreCorrection)).operationId, revisedScore.operationId);
    for (let i = 0; i < 10 && (await ref.get()).get('operationId'); i++) await stage('continue');
    await finish('complete');
    const scoreRevision = (await ref.get()).data();
    assert.equal(scoreRevision.publishedResultRevision, preScore.publishedResultRevision);
    ok(await api('admin/hackopoly/stage', cto, { action: 'publishResults', revision: scoreRevision.revision, confirmed: true }));
    const final = await ref.collection('snapshots').doc(scoreRevision.resultRevision).collection('rows').doc('ai-0').get();
    assert.ok(Math.abs(final.get('total') - 92.4) < 1e-9);
    assert.equal((await ref.collection('snapshotSupersessions').doc(preScore.publishedResultRevision).get()).get('successor'), scoreRevision.resultRevision);
    const beforePoints = (await ref.get()).data();
    const pointsCorrection = { action: 'correctPoints', revision: beforePoints.revision, confirmed: true, teamId: 'ai-0', account: 'board', amount: -25, reason: 'Synthetic board incident correction', requestId: randomUUID() };
    const points = ok(await api('admin/hackopoly/stage', cto, pointsCorrection));
    assert.equal(ok(await api('admin/hackopoly/stage', cto, pointsCorrection)).operationId, points.operationId);
    const adjustment = await ref.collection('ledger').doc(points.operationId).get();
    assert.equal(adjustment.get('amount'), -25);
    assert.equal(adjustment.get('balanceAfter'), -10);
    assert.equal((await ref.collection('liveStandings').doc('ai-0').get()).get('rawBoard'), -10);
    assert.equal((await ref.collection('public').doc('live').get()).get('leaderboardVisible'), false);
    for (let i = 0; i < 10 && (await ref.get()).get('operationId'); i++) await stage('continue');
    await finish('complete');
    const pointRevision = (await ref.get()).data();
    assert.equal(pointRevision.publishedResultRevision, beforePoints.publishedResultRevision);
    ok(await api('admin/hackopoly/stage', cto, { action: 'publishResults', revision: pointRevision.revision, confirmed: true }));
    const newRow = await ref.collection('snapshots').doc(pointRevision.resultRevision).collection('rows').doc('ai-0').get();
    assert.equal(newRow.get('points'), -10);
    assert.ok(newRow.get('rank') > final.get('rank') && newRow.get('total') < final.get('total'));
    assert.equal((await final.ref.get()).get('points'), 15, 'Previously published rows must stay immutable');
    const archiveRevision = (await ref.get()).get('revision');
    ok(await api('admin/hackopoly/editions', cto, { action: 'archive', revision: archiveRevision, confirmed: true }));
    assert.equal((await ref.get()).get('status'), 'archived');
    if (process.env.PLAYWRIGHT_MODULE) {
        const { smokePublishedResults } = await import('./hackopolyAuctionBrowser.mjs');
        await smokePublishedResults({ origin, code, user: roster.ai[0] });
    }
    console.log('Four domains completed both passes, matched 48 unique teams, reconciled wallets, verified audited allocation/multiplier/score/board corrections, published results and archived.');
} finally { await db.terminate(); await Promise.all([deleteApp(app), deleteApp(authApp)]); }
