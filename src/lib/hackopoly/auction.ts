import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { after } from 'next/server';
import { z } from 'zod';
import type { DocumentReference, Transaction } from 'firebase-admin/firestore';
import { acceptBid, auctionProgress, BASE_BID, bidBase, canClaimOpeningSlot, auctionCapacities, IDLE_MS, MAX_DOMAIN_TEAMS, maxPreferences, multiplier, OPENING_BID_BASE, validBidIncrement, type Auction, type Round } from './auctionLogic.ts';
import { id, integer, requestId, text, type Statement, type Team, type Purchase } from './model.ts';
import { actor, audit, codes, current, currentEdition, db, digest, editions, getEdition, need, organiser, receipt, receiptRef, receiptFrom, requireEditionData, response, scoped, writable } from './server.ts';
import { participantKind } from './logic.ts';
import { requireParticipant, writeTeam } from './teams.ts';
import { ledger } from './transactions.ts';

export const auctionRef = (ref: DocumentReference, domain: string) => ref.collection('auctionDomains').doc(domain);
const order = <T>(rows: readonly T[], seed: string) => [...rows].sort((a, b) => digest([seed, a]).localeCompare(digest([seed, b])));
function projection(tx: Transaction, ref: DocumentReference, domain: string, state: Auction) {
    tx.set(auctionRef(ref, domain), state);
    const round = state.round;
    tx.set(ref.collection('auctionLive').doc(domain), {
        ...state, round: round ? { ...round, bids: round.bids.map(({ alias, hackopolyTeamId, amount, seq }) => ({ alias, hackopolyTeamId: hackopolyTeamId ?? null, amount, seq })) } : null,
    });
}
const base = { editionId: id, domainId: id, requestId };
const student = z.discriminatedUnion('action', [
    z.strictObject({ ...base, action: z.literal('bid'), roundId: id, expectedHighest: integer(OPENING_BID_BASE, 100), amount: integer(BASE_BID, 100), teamHint: id.optional(), opening: z.literal(true).optional() }),
    z.strictObject({ ...base, action: z.literal('tick'), roundId: id }),
    z.strictObject({ ...base, action: z.literal('preferences'), rankings: z.array(id).length(4) }),
]);
const admin = z.strictObject({ ...base, action: z.enum(['prepare', 'preview', 'start', 'pause', 'resume', 'tick', 'allocate', 'presentation', 'withdraw']),
    revision: integer(0, Number.MAX_SAFE_INTEGER).optional(), teamId: id.optional(), reason: text(500).optional(), enabled: z.boolean().optional() });
function assign(tx: Transaction, ref: DocumentReference, teamRef: DocumentReference, team: Team, slot: Auction['order'][number], paid: number,
    method: 'bid' | 'matching', operation: string, uid: string, now: number) {
    need(team.status === 'active' && !team.auction && team.purchaseCount === 0 && team.wallet >= paid, 'CONFLICT', 'The roster or wallet changed. Pause and reconcile this domain.');
    const key = digest(['auction', teamRef.id]);
    const wallet = team.wallet - paid;
    tx.create(ref.collection('purchases').doc(key), { teamId: teamRef.id, statementId: slot.id, price: paid, balanceAfter: wallet,
        seq: 1, source: method === 'bid' ? 'team' : 'assigned', priceVersion: 0, byUid: uid, requestId: operation, createdAt: now } satisfies Purchase);
    tx.set(ref.collection('allocations').doc(digest([teamRef.id, slot.id])), { teamId: teamRef.id, statementId: slot.id, purchaseId: key, active: true, seq: 1 });
    ledger(tx, ref, key, teamRef.id, uid, method === 'bid' ? 'purchase' : 'assignment', 'wallet', -paid, wallet, method === 'bid' ? 'Auction winning bid' : 'Compulsory preference allocation', operation);
    writeTeam(tx, ref, teamRef, { ...team, wallet, revision: team.revision + 1, purchaseCount: 1,
        auction: { statementId: slot.id, title: slot.title, paid, method, multiplier: method === 'bid' ? multiplier(paid) : 1, auditRef: key } });
}
async function settle(tx: Transaction, ref: DocumentReference, domain: string, state: Auction, round: Round, uid: string, request: string) {
    if (round.settled || round.deadline === null || round.pausedMs !== null || Date.now() < round.deadline) return { settled: false };
    const slot = state.order.find(item => item.id === round.statementId)!;
    const refs = round.bids.map(bid => ref.collection('teams').doc(bid.teamId));
    const teams = refs.length ? await tx.getAll(...refs) : [];
    need(slot.remaining >= round.bids.length, 'CONFLICT', 'Round exceeds remaining capacity.');
    const now = Date.now();
    round.bids.forEach((bid, i) => {
        const team = teams[i].data() as Team | undefined;
        need(team && team.domainId === domain, 'CONFLICT', 'Round contains an invalid team.');
        assign(tx, ref, refs[i], team, slot, bid.amount, 'bid', round.id, uid, now);
    });
    projection(tx, ref, domain, { ...state, revision: state.revision + 1,
        order: state.order.map(item => item.id === slot.id ? { ...item, remaining: item.remaining - round.bids.length } : item),
        round: { ...round, settled: true, deadline: null, closedDeadline: round.deadline, settledAt: now } });
    audit(tx, ref, uid, 'auction.settle', round.id, request, null, { domain, pass: state.pass, winners: round.bids });
    return { settled: true };
}

async function settleCurrent(ref: DocumentReference, domain: string, roundId?: string) {
    return db().runTransaction(async tx => {
        const edition = await getEdition(ref, tx);
        if (edition.status !== 'published' || edition.outcome || edition.stage !== 'released' || edition.operationId || !edition.rules?.liveAuction) return false;
        await currentEdition(ref, edition, tx);
        const state = (await tx.get(auctionRef(ref, domain))).data() as Auction | undefined;
        if (!state?.round || (roundId && state.round.id !== roundId)) return false;
        return (await settle(tx, ref, domain, state, state.round, 'system-auction', randomUUID())).settled;
    });
}
const scheduledWakes = new Map<string, number>();
function scheduleWake(ref: DocumentReference, domain: string, roundId: string, deadline: number) {
    const key = `${ref.id}:${domain}:${roundId}`;
    if ((scheduledWakes.get(key) ?? 0) >= deadline) return;
    scheduledWakes.set(key, deadline);
    after(async () => {
        try { await wakeRound(ref, domain, roundId, deadline, () => scheduledWakes.get(key) === deadline); }
        finally { if (scheduledWakes.get(key) === deadline) scheduledWakes.delete(key); }
    });
}
async function wakeRound(ref: DocumentReference, domain: string, roundId: string, deadline: number, currentWake: () => boolean) {
    // Short-lived wake-up independent of open browsers, with a scheduler
    // recovery path if the process is recycled or the round outlives the task.
    const limit = Date.now() + 45_000;
    await new Promise(resolve => setTimeout(resolve, Math.max(0, deadline - Date.now())));
    while (currentWake() && Date.now() < limit) {
        try {
            if (await settleCurrent(ref, domain, roundId)) return;
            const state = (await auctionRef(ref, domain).get()).data() as Auction | undefined;
            const round = state?.round;
            if (!round || round.id !== roundId || round.settled || round.deadline === null || round.pausedMs !== null) return;
            const delay = round.deadline - Date.now();
            if (delay > 0) { await new Promise(resolve => setTimeout(resolve, Math.min(delay + 35, limit - Date.now()))); continue; }
        } catch { /* Either the probe or the transaction can fail transiently. */ }
        await new Promise(resolve => setTimeout(resolve, 250));
    }
}
export async function auctionSweep(request: Request) {
    return response(async () => {
        const secret = process.env.HACKOPOLY_SCHEDULER_SECRET;
        const credential = Buffer.from(request.headers.get('authorization') ?? '');
        const expected = Buffer.from(`Bearer ${secret ?? ''}`);
        need(secret && secret.length >= 32 && credential.length === expected.length && timingSafeEqual(credential, expected), 'FORBIDDEN', 'Scheduler credentials required.', 403);
        const local = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID === 'demo-relu' && process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8197';
        const replayId = new URL(request.url).searchParams.get('rehearsal');
        need(!replayId || (local && id.safeParse(replayId).success), 'INVALID', 'Rehearsal recovery is only available in the local emulator.', 400);
        const editionId = replayId ?? (await current().get()).get('editionId');
        if (typeof editionId !== 'string') return { settled: 0 };
        const ref = editions().doc(editionId);
        const edition = await getEdition(ref);
        need(!replayId || edition.rehearsal, 'FORBIDDEN', 'Select a local rehearsal edition.', 403);
        if (edition.status !== 'published' || edition.outcome || edition.stage !== 'released' || !edition.rules?.liveAuction) return { settled: 0 };
        const domains = await db().getAll(...edition.rules.domains.map(domain => auctionRef(ref, domain.id)));
        const expired = domains.filter(doc => {
            const round = (doc.data() as Auction | undefined)?.round;
            return round && !round.settled && round.pausedMs === null && round.deadline !== null && round.deadline <= Date.now();
        });
        const rows = await Promise.all(expired.map(domain => settleCurrent(ref, domain.id)));
        return { settled: rows.filter(Boolean).length };
    });
}
export async function auctionGet(request: Request) {
    const serverReceivedAt = Date.now();
    return response(async () => {
        const identity = await actor(request, 'auction-read');
        const query = z.strictObject({ code: z.string().regex(/^[A-Z0-9][A-Z0-9-]{0,23}$/) }).parse(Object.fromEntries(new URL(request.url).searchParams));
        return db().runTransaction(async tx => {
            const selected = (await tx.get(codes().doc(query.code))).get('editionId');
            need(typeof selected === 'string', 'NO_EDITION', 'Edition not found.', 404);
            const ref = editions().doc(selected);
            const edition = await getEdition(ref, tx);
            const { team, teamId, leader } = await requireParticipant(tx, ref, edition, identity);
            need(edition.rules?.liveAuction && team.domainId, 'WRONG_STAGE', 'Live auctions are not available for this team.');
            const prefs = (await tx.get(ref.collection('auctionPreferences').doc(teamId))).get('rankings') ?? null;
            const statements = (await tx.get(ref.collection('statements').where('domainId', '==', team.domainId).limit(5))).docs;
            return { editionId: selected, domainId: team.domainId, teamId, serverReceivedAt, serverNow: Date.now(), leader, wallet: edition.stage === 'setup' ? 100 : team.wallet,
                label: team.label, hackopolyTeamId: team.hackopolyTeamId ?? null, assignment: team.auction ?? null, preferences: prefs,
                statements: edition.stage === 'setup' ? [] : statements.filter(row => row.get('published') && !row.get('archived')).map(row => ({ id: row.id, code: row.get('code'), title: row.get('title'), summary: row.get('summary'), body: row.get('body') })) };
        }, { readOnly: true });
    });
}
const bidQueues = new Map<string, Promise<unknown>>();
/** Avoid competing read/write transactions for one hot round on the same instance.
 * Other instances still serialize against the authoritative Firestore document. */
function queueBid<T>(domain: string, run: () => Promise<T>): Promise<T> {
    const prior = bidQueues.get(domain);
    const result = prior ? prior.then(run, run) : run();
    bidQueues.set(domain, result);
    const cleanup = () => { if (bidQueues.get(domain) === result) bidQueues.delete(domain); };
    void result.then(cleanup, cleanup);
    return result;
}
export async function auctionPost(request: Request) {
    const started = performance.now();
    return response(async () => {
        const data = student.parse(await request.json());
        const identity = await actor(request, `auction-${data.action}`);
        const ref = editions().doc(data.editionId);
        const teamHint = data.action === 'bid' ? data.teamHint : undefined;
        const hintedTeamRef = teamHint ? ref.collection('teams').doc(teamHint) : null;
        const hintedReceiptRef = teamHint ? receiptRef(ref, teamHint, 'auction.bid', data.requestId) : null;
        const payload = { ...data };
        if ('teamHint' in payload) delete payload.teamHint;
        let attempts = 0;
        const execute = () => db().runTransaction(async tx => {
            attempts++;
            const [editionDoc, staff, member, room, pointer, hintedTeam, hintedReceipt] = await tx.getAll(ref, db().collection('admins').doc(identity.uid),
                ref.collection('roster').doc(identity.uid), auctionRef(ref, data.domainId), current(),
                ...(hintedTeamRef && hintedReceiptRef ? [hintedTeamRef, hintedReceiptRef] : []));
            const edition = requireEditionData(editionDoc.data());
            const teamId = member.get('teamId');
            const kind = edition.rules && participantKind(identity.email, identity.verified, staff.exists, edition.rules);
            need(typeof teamId === 'string' && member.get('active') === true && kind, 'FORBIDDEN', 'You are not an active participant in this edition.', 403);
            need(!teamHint || teamHint === teamId, 'FORBIDDEN', 'Your team changed. Reopen the auction room.', 403);
            const teamRef = ref.collection('teams').doc(teamId);
            const entry = data.action === 'tick' ? null : receiptRef(ref, teamId, `auction.${data.action}`, data.requestId);
            const [teamDoc, previous] = hintedTeam ? [hintedTeam, hintedReceipt] : entry ? await tx.getAll(teamRef, entry) : [await tx.get(teamRef), null];
            const team = teamDoc.data() as Team | undefined;
            need(team?.status === 'active' && team.domainId === data.domainId && team.members.some(person => person.uid === identity.uid && person.kind === kind) &&
                (data.action === 'tick' || team.leaderUid === identity.uid), 'FORBIDDEN', 'Only the domain captain can submit bids or preferences.', 403);
            const op = entry ? receiptFrom(tx, entry, payload, previous?.data()) : null;
            if (op?.saved) return { payload: op.saved, wake: null };
            need(edition.status === 'published' && (edition.rehearsal || pointer.get('editionId') === ref.id), 'WRONG_STAGE', 'This edition is not current.');
            writable(edition);
            need(edition.rules?.liveAuction && edition.stage === 'released', 'WRONG_STAGE', 'This edition is not in live auction.');
            const state = room.data() as Auction | undefined;
            if (data.action === 'tick' && (!state || state.complete)) return { payload: { settled: false }, wake: null };
            need(state && !state.complete, 'WRONG_STAGE', 'This auction is not active.');
            if (data.action === 'tick') {
                if (!state.round || state.round.id !== data.roundId) return { payload: { settled: false }, wake: null };
                return { payload: await settle(tx, ref, data.domainId, state, state.round, identity.uid, data.requestId), wake: null };
            }
            need(op, 'CONFLICT', 'Auction receipt was not initialised.');
            need(!team.auction, 'CONFLICT', 'Your statement has already been assigned.');
            if (data.action === 'preferences') {
                need(state.pass === 1 && (!state.round || (state.sequence === 0 && state.round.deadline === null && state.round.pausedMs === null && !state.round.settled)) && new Set(data.rankings).size === 4 && data.rankings.every(id => state.order.some(slot => slot.id === id)), 'INVALID', 'Rank all four statements before the first round opens.', 400);
                tx.set(ref.collection('auctionPreferences').doc(teamId), { rankings: data.rankings, domainId: data.domainId });
                return { payload: op.save({ saved: true }), wake: null };
            }
            const round = state.round;
            const now = Date.now();
            need(round && round.id === data.roundId && round.deadline !== null && now < round.deadline && round.pausedMs === null && !round.settled, 'WINDOW_CLOSED', 'This round is not accepting bids.');
            const highest = bidBase(round);
            need(data.expectedHighest === highest, 'STALE_BID', 'The highest bid changed. Choose an increment at the updated price.');
            need(data.opening ? data.amount === BASE_BID && canClaimOpeningSlot(round, round.bids.some(row => row.teamId === teamId)) : validBidIncrement(highest, data.amount), 'INVALID_INCREMENT', 'Take an available 10-point opening slot or bid 1–5 points above the highest bid.');
            need(data.amount <= team.wallet, 'INSUFFICIENT_POINTS', 'Your team does not have enough points for that bid.');
            const bid = { teamId, alias: team.label, ...(team.hackopolyTeamId ? { hackopolyTeamId: team.hackopolyTeamId } : {}), amount: data.amount, seq: state.sequence + 1 };
            const next = acceptBid(round, bid, team.wallet, now, data.opening);
            need(next, 'WINDOW_CLOSED', 'This round is not accepting bids.');
            projection(tx, ref, data.domainId, { ...state, sequence: bid.seq, revision: state.revision + 1, round: next });
            audit(tx, ref, identity.uid, 'auction.bid', round.id, data.requestId, null, { domain: data.domainId, sequence: bid.seq, bid: data.amount, previous: round.bids, next: next.bids });
            return { payload: op.save({ accepted: true, sequence: bid.seq, deadline: next.deadline, acceptedAt: now, acceptanceMs: Math.round(performance.now() - started), transactionAttempts: attempts }), wake: next.deadline };
        }, { maxAttempts: 5 });
        const result = await (data.action === 'bid' ? queueBid(`${data.editionId}:${data.domainId}`, execute) : execute());
        if (data.action === 'bid' && result.wake !== null) scheduleWake(ref, data.domainId, data.roundId, result.wake);
        return result.payload;
    });
}
export async function auctionAdminClock(request: Request) {
    const serverReceivedAt = Date.now();
    return response(async () => {
        await organiser(request, 'auction-clock');
        return { serverReceivedAt, serverNow: Date.now() };
    });
}

export async function auctionAdminPost(request: Request) {
    return response(async () => {
        const data = admin.parse(await request.json());
        const ctx = await organiser(request, `auction-${data.action}`);
        const ref = editions().doc(data.editionId);
        const target = auctionRef(ref, data.domainId);
        const result = await db().runTransaction(async tx => {
            await scoped(ctx, ref, 'manage', tx);
            const edition = await getEdition(ref, tx);
            await currentEdition(ref, edition, tx); writable(edition);
            need(edition.rules?.liveAuction && edition.stage === 'released' && edition.rules.domains.some(domain => domain.id === data.domainId), 'WRONG_STAGE', 'Release the live edition before operating its domains.');
            const state = (await tx.get(target)).data() as Auction | undefined;
            if (data.action === 'tick') return state?.round ? settle(tx, ref, data.domainId, state, state.round, ctx.uid, data.requestId) : { settled: false };
            const op = await receipt(tx, ref, ctx.uid, `auction.admin.${data.action}`, data.requestId, data);
            if (op.saved) return op.saved;
            need(data.revision === (state?.revision ?? 0), 'CONFLICT', 'Domain changed. Review its current state and retry.');
            const now = Date.now();
            let next: Auction;
            if (data.action === 'prepare') {
                need(!state, 'CONFLICT', 'Domain is already prepared.');
                const [catalogue, roster] = await Promise.all([
                    tx.get(ref.collection('statements').where('domainId', '==', data.domainId).limit(5)),
                    tx.get(ref.collection('teams').where('domainId', '==', data.domainId).limit(MAX_DOMAIN_TEAMS + 1)),
                ]);
                const docs = catalogue.docs.filter(row => { const s = row.data() as Statement; return s.published && !s.archived && s.basePrice === BASE_BID; });
                const teams = roster.docs.filter(row => row.get('status') === 'active');
                need(docs.length === 4 && roster.size <= MAX_DOMAIN_TEAMS && teams.every(row => row.get('wallet') === 100 && row.get('purchaseCount') === 0), 'INVALID', 'Each domain requires four published 10-point statements and at most 64 released teams.', 400);
                const seed = randomBytes(32).toString('hex');
                const all = docs.map(row => ({ id: row.id, title: String(row.get('title')), code: String(row.get('code')), configuredSlots: (row.data() as Statement).auctionSlots ?? null }));
                const capacity = auctionCapacities(order(all, `${seed}:capacity`), teams.length, edition.rules.auctionStatementCapacity ?? null);
                need(capacity.reduce((sum, slot) => sum + slot.capacity, 0) >= teams.length, 'INVALID', `Configured slots cannot fit all ${teams.length} teams in this domain. Increase the limit before release.`, 400);
                next = { order: order(capacity, `${seed}:rounds`), pass: 1, cursor: -1, round: null, sequence: 0, complete: false, commitment: digest(seed), seed: null, presentation: false, revision: 1 };
                tx.create(ref.collection('auctionSecrets').doc(data.domainId), { seed });
            } else {
                need(state && !state.complete, 'WRONG_STAGE', 'Prepare this domain first or check its completed results.');
                const round = state.round;
                next = { ...state, revision: state.revision + 1 };
                switch (data.action) {
                    case 'preview': {
                        need(!round || round.settled, 'CONFLICT', 'Settle the active round first.');
                        const { next: roundPosition } = auctionProgress(state);
                        need(roundPosition, 'WRONG_STAGE', 'No rounds remain. Finalise allocations.');
                        const { pass, cursor } = roundPosition;
                        const slot = state.order[cursor];
                        next = { ...next, cursor, pass, round: { id: `p${pass}-${cursor}`, statementId: slot.id, slots: slot.remaining, bids: [], deadline: null, pausedMs: null, settled: false } };
                        break;
                    }
                    case 'start':
                        need(round && !round.settled && round.deadline === null && round.pausedMs === null, 'WRONG_STAGE', 'Prepare a round before opening bidding.');
                        next.round = { ...round, deadline: now + IDLE_MS }; break;
                    case 'pause':
                        need(data.reason && round && round.deadline !== null && round.deadline > now && round.pausedMs === null && !round.settled, 'WRONG_STAGE', 'An open round and incident reason are required.');
                        next.round = { ...round, deadline: null, pausedMs: round.deadline - now }; break;
                    case 'resume':
                        need(data.reason && round && round.pausedMs !== null && !round.settled, 'WRONG_STAGE', 'A paused round and incident reason are required.');
                        next.round = { ...round, deadline: now + 30_000, pausedMs: null }; break;
                    case 'withdraw': {
                        need(data.reason && data.teamId && (!round || round.deadline === null || round.settled), 'WRONG_STAGE', 'Pause bidding and enter an incident reason before withdrawing a team.');
                        const teamRef = ref.collection('teams').doc(data.teamId);
                        const team = (await tx.get(teamRef)).data() as Team | undefined;
                        need(team?.status === 'active' && team.domainId === data.domainId, 'CONFLICT', 'Choose an active team in this domain.');
                        const provisional = round && !round.settled ? round.bids.filter(bid => bid.teamId !== teamRef.id) : [];
                        const removed = team.auction ? state.order.find(slot => slot.id === team.auction?.statementId) : state.order.find(slot =>
                            slot.remaining > (round && !round.settled && slot.id === round.statementId ? provisional.length : 0));
                        need(removed && removed.capacity > 0, 'CONFLICT', 'No vacant slot can be removed without displacing another team.');
                        next.order = state.order.map(slot => slot.id === removed.id ? { ...slot, capacity: slot.capacity - 1, remaining: slot.remaining - Number(!team.auction) } : slot);
                        if (round && !round.settled) next.round = { ...round, bids: provisional, highestBid: bidBase(round), slots: round.slots - Number(!team.auction && removed.id === round.statementId) };
                        writeTeam(tx, ref, teamRef, { ...team, status: 'withdrawn', revision: team.revision + 1 });
                        break;
                    }
                    case 'presentation': next.presentation = data.enabled === true; break;
                    case 'allocate': {
                        need(auctionProgress(state).canAllocate,
                            'WRONG_STAGE', 'Complete both auction passes before final allocation.');
                        const [roster, preferences, secret] = await Promise.all([
                            tx.get(ref.collection('teams').where('domainId', '==', data.domainId).limit(MAX_DOMAIN_TEAMS + 1)),
                            tx.get(ref.collection('auctionPreferences').where('domainId', '==', data.domainId).limit(MAX_DOMAIN_TEAMS + 1)),
                            tx.get(ref.collection('auctionSecrets').doc(data.domainId)),
                        ]);
                        const seed = secret.get('seed');
                        need(typeof seed === 'string' && digest(seed) === state.commitment && roster.size <= MAX_DOMAIN_TEAMS && preferences.size <= MAX_DOMAIN_TEAMS, 'CONFLICT', 'Domain roster or allocation seed is invalid.');
                        const byId = new Map(roster.docs.map(row => [row.id, row]));
                        const pending = order(roster.docs.filter(row => row.get('status') === 'active' && !row.get('auction')).map(row => row.id), `${seed}:teams`);
                        const capacities = order(state.order.flatMap(slot => Array.from({ length: slot.remaining }, (_, i) => ({ id: slot.id, index: i }))), `${seed}:slots`).map(slot => slot.id);
                        need(pending.length <= capacities.length, 'CONFLICT', 'There are not enough vacant slots for every unassigned team.');
                        const prefs = new Map(preferences.docs.map(row => [row.id, row.get('rankings') as string[]]));
                        const assignments = maxPreferences(pending.map(id => prefs.get(id) ?? []), capacities);
                        pending.forEach((id, i) => { const doc = byId.get(id)!;
                            assign(tx, ref, doc.ref, doc.data() as Team, state.order.find(slot => slot.id === assignments[i])!, BASE_BID, 'matching', op.key, ctx.uid, now); });
                        next = { ...next, complete: true, seed, order: state.order.map(slot => ({ ...slot, remaining: 0 })) };
                        break;
                    }
                }
            }
            projection(tx, ref, data.domainId, next);
            audit(tx, ref, ctx.uid, `auction.${data.action}`, data.domainId, data.requestId, data.reason ?? null, { previousRevision: state?.revision ?? 0, revision: next.revision, ...(data.teamId ? { teamId: data.teamId } : {}) });
            return op.save({ revision: next.revision, ...((data.action === 'start' || data.action === 'resume') && next.round ? { wakeRoundId: next.round.id, wakeDeadline: next.round.deadline } : {}) });
        });
        if ('wakeRoundId' in result && typeof result.wakeRoundId === 'string') {
            const roundId = result.wakeRoundId;
            if ('wakeDeadline' in result && typeof result.wakeDeadline === 'number') scheduleWake(ref, data.domainId, roundId, result.wakeDeadline);
        }
        return result;
    });
}
