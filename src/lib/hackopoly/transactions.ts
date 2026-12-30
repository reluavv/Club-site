import { recordNames } from './adminRecords.ts';
import { type DocumentReference, type Transaction } from 'firebase-admin/firestore';
import { z } from 'zod';
import { editInput } from './editions.ts';
import { participantKind, windowState } from './logic.ts';
import { id, integer, requestId, text, type Allocation, type Edition, type Interest, type Ledger, type Purchase, type Statement, type Team } from './model.ts';
import { audit, current, currentEdition, db, digest, editions, getEdition, HackopolyError, list, meterActor, need, organiser, pageInput, receipt, receiptFrom, receiptRef, requireEditionData, response, scoped, verifiedActor, writable, type Actor } from './server.ts';
import { writeTeam } from './teams.ts';

const memberInput = { editionId: id, statementId: id, requestId };
const getStatement = async (tx: Transaction, ref: DocumentReference, statementId: string, team: Team) => {
    const target = ref.collection('statements').doc(statementId);
    const statement = (await tx.get(target)).data() as Statement | undefined;
    need(statement?.published && !statement.archived && statement.domainId === team.domainId, 'WRONG_DOMAIN', 'Choose an available statement in your own domain.');
    return { statement, target };
};
function requireWindow(edition: Edition, stage: 'interest' | 'purchase') {
    const state = windowState(edition, stage, Date.now());
    need(state === 'open', state, state === 'PAUSED' ? 'This stage is paused.' : 'This action is not open.');
}
type MemberInput = { editionId: string; statementId: string; requestId: string };
/** Read in two batches while retaining all security and concurrency checks inside the transaction. */
async function legacyBidContext<T extends MemberInput>(tx: Transaction, ref: DocumentReference, caller: Actor, data: T, action: 'interest' | 'purchase') {
    const target = ref.collection('statements').doc(data.statementId);
    const counter = ref.collection('counters').doc(data.statementId);
    const [editionDoc, staff, roster, pointer] = await tx.getAll(ref, db().collection('admins').doc(caller.uid), ref.collection('roster').doc(caller.uid), current());
    const edition = requireEditionData(editionDoc.data());
    const rules = edition.rules;
    const kind = rules && participantKind(caller.email, caller.verified, staff.exists, rules);
    const teamId = roster.get('teamId');
    need(rules && kind && roster.get('active') === true && typeof teamId === 'string', 'NOT_ON_TEAM', 'You are not on an active team.', 403);
    const teamRef = ref.collection('teams').doc(teamId);
    const receiptDoc = receiptRef(ref, teamId, action, data.requestId);
    const index = ref.collection(action === 'interest' ? 'interests' : 'allocations').doc(digest([teamId, data.statementId]));
    const [teamSnapshot, saved, association, statementSnapshot, aggregate] = await tx.getAll(teamRef, receiptDoc, index, target, counter);
    const team = teamSnapshot.data() as Team | undefined;
    need(team?.status === 'active' && team.members.some(member => member.uid === caller.uid && member.kind === kind), 'NOT_ON_TEAM', 'You are not on an active team.', 403);
    need(team.leaderUid === caller.uid || rules.actors === 'member', 'NOT_LEADER', 'Only the team leader can act.', 403);
    const op = receiptFrom(tx, receiptDoc, data, saved.data());
    const requireActive = () => {
        need(edition.status === 'published' && (edition.rehearsal || pointer.get('editionId') === ref.id), 'CONFLICT', 'This edition is no longer current.');
        writable(edition);
        const statement = statementSnapshot.data() as Statement | undefined;
        need(statement?.published && !statement.archived && statement.domainId === team.domainId, 'WRONG_DOMAIN', 'Choose an available statement in your own domain.');
        requireWindow(edition, action);
        return statement;
    };
    return { edition, rules, team, teamId, teamRef, target, counter, op, index, association, aggregate, requireActive };
}
const interestQueue = new Map<string, Promise<unknown>>();
function queueInterest<T>(key: string, write: () => Promise<T>): Promise<T> {
    const previous = interestQueue.get(key);
    const next = previous ? previous.then(write, write) : write();
    interestQueue.set(key, next);
    const clean = () => { if (interestQueue.get(key) === next) interestQueue.delete(key); };
    void next.then(clean, clean);
    return next;
}
export async function interestPost(request: Request) {
    return response(async () => {
        const identity = await verifiedActor(request);
        await meterActor(identity, 'interest');
        const data = z.strictObject({ ...memberInput, active: z.boolean() }).parse(await request.json());
        const ref = editions().doc(data.editionId);
        return queueInterest(`${data.editionId}:${data.statementId}`, () => db().runTransaction(async tx => {
            const { rules, team, teamId, teamRef, op, index: entry, association: prior, aggregate, counter, requireActive } = await legacyBidContext(tx, ref, identity, data, 'interest');
            if (op.saved) return op.saved;
            requireActive();
            const old = prior.data() as Interest | undefined;
            if ((old?.active ?? false) === data.active) return op.save({ active: data.active });
            need(data.active || rules.allowInterestWithdrawal, 'CONFLICT', 'Withdrawal is disabled for this edition.');
            need(!data.active || team.interestIds.length < rules.maxInterests, 'LIMIT_REACHED', 'Your team has used all interest choices.');
            const count = (aggregate.get('count') ?? 0) + (data.active ? 1 : -1);
            need(Number.isSafeInteger(count) && count >= 0, 'CONFLICT', 'The interest count must be reconciled.');
            const now = Date.now();
            tx.set(entry, { teamId, statementId: data.statementId, active: data.active, createdAt: old?.createdAt ?? now, updatedAt: now, revision: (old?.revision ?? 0) + 1 } satisfies Interest);
            tx.set(counter, { count });
            writeTeam(tx, ref, teamRef, { ...team, interestIds: data.active ? [...team.interestIds, data.statementId] : team.interestIds.filter(id => id !== data.statementId), revision: team.revision + 1 });
            return op.save({ active: data.active });
        }));
    });
}
export function ledger(tx: Transaction, ref: DocumentReference, key: string, teamId: string, by: string, type: Ledger['type'], account: Ledger['account'], amount: number, balanceAfter: number, reason: string, link: string | null) {
    tx.create(ref.collection('ledger').doc(key), { teamId, actorUid: by, type, account, amount, balanceAfter, createdAt: Date.now(), reason, ref: link } satisfies Ledger);
}
function debit(tx: Transaction, ref: DocumentReference, edition: Edition, teamRef: DocumentReference, team: Team, statementRef: DocumentReference,
    statement: Statement, index: DocumentReference, previous: Allocation | undefined, key: string, by: string, request: string, charge: number, source: Purchase['source']) {
    const rules = edition.rules!;
    need(!previous?.active, 'CONFLICT', 'Your team already holds this statement.');
    need(team.purchaseCount < rules.maxPurchases, 'LIMIT_REACHED', 'This team has reached its purchase limit.');
    need(rules.statementCapacity === null || statement.sold < rules.statementCapacity, 'SOLD_OUT', 'This statement is sold out.');
    if (team.wallet < charge) throw new HackopolyError('INSUFFICIENT_POINTS', 'This team does not have enough points.', 409, { balance: team.wallet, required: charge });
    const balanceAfter = team.wallet - charge;
    const purchase: Purchase = { teamId: teamRef.id, statementId: statementRef.id, price: charge, balanceAfter, seq: (previous?.seq ?? 0) + 1,
        source, priceVersion: edition.priceVersion, byUid: by, requestId: request, createdAt: Date.now() };
    tx.create(ref.collection('purchases').doc(key), purchase);
    tx.set(index, { teamId: teamRef.id, statementId: statementRef.id, purchaseId: key, active: true, seq: purchase.seq } satisfies Allocation);
    if (rules.statementCapacity !== null) tx.update(statementRef, { sold: statement.sold + 1 });
    ledger(tx, ref, key, teamRef.id, by, source === 'team' ? 'purchase' : 'assignment', 'wallet', -charge, balanceAfter, source === 'team' ? 'Statement purchase' : 'Organiser assignment', key);
    writeTeam(tx, ref, teamRef, { ...team, wallet: balanceAfter, purchaseCount: team.purchaseCount + 1, revision: team.revision + 1 });
    return { purchaseId: key, statementId: statementRef.id, price: charge, balanceAfter };
}
// Collapse overlapping retries from the same verified UID and exact body on
// this instance. Authenticate each request, but meter the shared operation once.
// Cross-instance and delayed retries still use durable receipts and rate limits.
const purchasesInFlight = new Map<string, Promise<Record<string, unknown>>>();
export async function purchasePost(request: Request) {
    return response(async () => {
        const identity = await verifiedActor(request);
        const data = z.strictObject({ ...memberInput, expectedPrice: integer(0, 1000000), priceVersion: integer(1, Number.MAX_SAFE_INTEGER) }).parse(await request.json());
        const ref = editions().doc(data.editionId);
        const key = digest([identity.uid, identity.email, data]);
        const running = purchasesInFlight.get(key);
        if (running) return running;
        const write = (async () => {
            await meterActor(identity, 'purchase');
            return db().runTransaction(async tx => {
                const { edition, rules, team, teamRef, target, op, index, association, requireActive } = await legacyBidContext(tx, ref, identity, data, 'purchase');
                const allocation = association.data() as Allocation | undefined;
                if (op.saved) return { ...op.saved, active: allocation?.active === true && allocation.purchaseId === op.saved.purchaseId };
                const statement = requireActive();
                need(edition.pricesFinalisedAt && edition.priceVersion === data.priceVersion && statement.priceVersion === edition.priceVersion && statement.finalPrice === data.expectedPrice, 'PRICE_CHANGED', 'The price changed. Reload the current price.');
                need(!rules.requireInterestToBuy || team.interestIds.includes(data.statementId), 'NOT_INTERESTED', 'Your team did not show interest in this statement.');
                const result = debit(tx, ref, edition, teamRef, team, target, statement, index, allocation, op.key, identity.uid, data.requestId, data.expectedPrice, 'team');
                return { ...op.save(result), active: true };
            });
        })();
        if (purchasesInFlight.size < 512) purchasesInFlight.set(key, write);
        try { return await write; }
        finally { if (purchasesInFlight.get(key) === write) purchasesInFlight.delete(key); }
    });
}
const adminInput = z.discriminatedUnion('action', [
    z.strictObject({ action: z.literal('list'), editionId: id, ...pageInput }),
    z.strictObject({ action: z.literal('assign'), ...editInput, teamId: id, statementId: id, charge: integer(0, 1000000), reason: text(500) }),
    z.strictObject({ action: z.literal('refund'), ...editInput, purchaseId: z.string().regex(/^[a-f0-9]{64}$/), reason: text(500) }),
    z.strictObject({ action: z.literal('adjust'), ...editInput, teamId: id, account: z.enum(['wallet', 'board']), amount: integer(-1000000, 1000000), reason: text(500) }),
]);
export async function purchasesPost(request: Request) {
    return response(async () => {
        const context = await organiser(request, 'purchases');
        const data = adminInput.parse(await request.json());
        const ref = editions().doc(data.editionId);
        if (data.action === 'list') {
            await scoped(context, ref, 'view');
            await getEdition(ref);
            const page = await list(ref, 'purchases', data);
            const rows = page.rows.length ? await db().getAll(...page.rows.map(row => ref.collection('reversals').doc(row.id))) : [];
            return { ...page, rows: await recordNames(ref, page.rows.map((row, i) => ({ ...row, status: rows[i].exists ? 'reversed' : 'active' })), { team: 'teamId' }, 'statementId') };
        }
        return db().runTransaction(async tx => {
            await scoped(context, ref, 'manage', tx);
            const edition = await getEdition(ref, tx);
            const op = await receipt(tx, ref, context.uid, `purchase.${data.action}`, data.requestId, data);
            if (op.saved) return op.saved;
            writable(edition, data.revision);
            await currentEdition(ref, edition, tx);
            need(!edition.rules?.liveAuction || (data.action === 'adjust' && edition.stage !== 'released'), 'WRONG_STAGE', 'Live auction allocations are controlled by the auction ledger.');
            need(edition.stage !== 'setup' && edition.stage !== 'frozen' && edition.rules, 'WRONG_STAGE', 'Points cannot be modified at this stage.');
            const pre = data.action === 'refund' ? (await tx.get(ref.collection('purchases').doc(data.purchaseId))).data() as Purchase | undefined : undefined;
            const teamId = data.action === 'refund' ? pre?.teamId : data.teamId;
            need(teamId, 'INVALID', 'Purchase not found.', 404);
            const teamRef = ref.collection('teams').doc(teamId);
            const team = (await tx.get(teamRef)).data() as Team | undefined;
            need(team?.status === 'active', 'INVALID', 'Active team not found.', 404);
            if (data.action === 'adjust') {
                const after = team[data.account] + data.amount;
                need(Number.isSafeInteger(after) && (data.account === 'board' || after >= 0), 'INSUFFICIENT_POINTS', 'Invalid resulting balance.');
                ledger(tx, ref, op.key, teamId, context.uid, 'adjustment', data.account, data.amount, after, data.reason, null);
                writeTeam(tx, ref, teamRef, { ...team, [data.account]: after, revision: team.revision + 1 });
                audit(tx, ref, context.uid, 'points.adjust', teamId, data.requestId, data.reason, { before: team[data.account], after, account: data.account });
                return op.save({ balanceAfter: after });
            }
            const statementId = data.action === 'assign' ? data.statementId : pre!.statementId;
            const index = ref.collection('allocations').doc(digest([teamId, statementId]));
            const allocation = (await tx.get(index)).data() as Allocation | undefined;
            const { target, statement } = await getStatement(tx, ref, statementId, team);
            if (data.action === 'assign') {
                need(edition.stage === 'purchase' || edition.stage === 'development', 'WRONG_STAGE', 'Assign statements during purchase or development.');
                const result = debit(tx, ref, edition, teamRef, team, target, statement, index, allocation, op.key, context.uid, data.requestId, data.charge, 'assigned');
                audit(tx, ref, context.uid, 'purchase.assign', op.key, data.requestId, data.reason, result);
                return op.save(result);
            }
            need(allocation?.active && allocation.purchaseId === data.purchaseId && pre && team.purchaseCount > 0, 'CONFLICT', 'This purchase is no longer the active allocation.');
            need(edition.rules.statementCapacity === null || statement.sold > 0, 'CONFLICT', 'Statement capacity requires reconciliation.');
            const balanceAfter = team.wallet + pre.price;
            need(Number.isSafeInteger(balanceAfter), 'CONFLICT', 'Invalid resulting balance.');
            tx.create(ref.collection('reversals').doc(data.purchaseId), { purchaseId: data.purchaseId, byUid: context.uid, reason: data.reason, createdAt: Date.now(), balanceAfter });
            tx.update(index, { active: false });
            if (edition.rules.statementCapacity !== null) tx.update(target, { sold: statement.sold - 1 });
            ledger(tx, ref, op.key, teamId, context.uid, 'reversal', 'wallet', pre.price, balanceAfter, data.reason, data.purchaseId);
            writeTeam(tx, ref, teamRef, { ...team, wallet: balanceAfter, purchaseCount: team.purchaseCount - 1, revision: team.revision + 1 });
            audit(tx, ref, context.uid, 'purchase.refund', data.purchaseId, data.requestId, data.reason, { amount: pre.price, balanceAfter });
            return op.save({ purchaseId: data.purchaseId, balanceAfter });
        });
    });
}
