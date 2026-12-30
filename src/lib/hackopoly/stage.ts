import { type DocumentReference, type Transaction } from 'firebase-admin/firestore';
import { z } from 'zod';
import { registrationPhase } from '@/lib/registrationCapacity';
import { getAdminAuth } from '@/lib/firebaseAdmin';
import { editInput, readLinked, registrationDigest } from './editions.ts';
import { auctionCapacities, MAX_DOMAIN_TEAMS } from './auctionLogic';
import { participantKind, price, windowState } from './logic.ts';
import { id, integer, text, type Edition, type Ledger, type Operation, type Statement, type Team, type Score } from './model.ts';
import { audit, changeEdition, currentEdition, db, digest, editions, getEdition, MAX_STATEMENTS, MAX_TEAMS, need, organiser, receipt, response, scoped, writable } from './server.ts';
import { writeTeam } from './teams.ts';
import { ledger } from './transactions.ts';
import { activeTeams, getScores, snapshotBatch, snapshotInputs } from './snapshots.ts';

const input = z.strictObject({ ...editInput,
    action: z.enum(['release', 'openInterest', 'closeInterest', 'finalise', 'openPurchase', 'closePurchase', 'development', 'pause', 'resume', 'extend', 'reopenInterest', 'overridePrice', 'monopolyNight', 'freeze', 'complete', 'publishResults', 'correctPoints', 'correctAuction', 'correctScore', 'continue']),
    reason: text(500).optional(), confirmed: z.literal(true).optional(), teamId: id.optional(), account: z.enum(['wallet', 'board']).optional(), amount: integer(-1000000, 1000000).optional(), minutes: integer(1, 120).optional(), statementId: id.optional(), finalPrice: integer(0, 1000000).optional(),
    scoreKind: z.enum(['idea', 'final']).optional(), score: z.number().min(0).max(100).optional(), multiplierMilli: integer(1000, 1200).optional(),
});
function openLedger(tx: Transaction, ref: DocumentReference, teamId: string, actorUid: string, account: 'wallet' | 'board', amount: number, refId: string) {
    const entry: Ledger = { teamId, actorUid, account, amount, balanceAfter: amount, type: 'opening', reason: 'Edition release', ref: refId, createdAt: Date.now() };
    tx.create(ref.collection('ledger').doc(digest(['opening', teamId, account])), entry);
}
export async function stagePost(request: Request) {
    return response(async () => {
        const context = await organiser(request, 'stage');
        const data = input.parse(await request.json());
        const ref = editions().doc(data.editionId);
        return db().runTransaction(async tx => {
            await scoped(context, ref, 'manage', tx);
            const edition = await getEdition(ref, tx);
            const op = await receipt(tx, ref, context.uid, `stage.${data.action}`, data.requestId, data);
            if (op.saved) return op.saved;
            const correction = ['correctPoints', 'correctAuction', 'correctScore'].includes(data.action);
            const exceptional = correction || (edition.revisionPending && ['continue', 'complete', 'publishResults'].includes(data.action));
            if (exceptional) need(context.isCTO, 'FORBIDDEN', 'Only the CTO can revise a frozen edition.', 403);
            else await currentEdition(ref, edition, tx);
            const rules = edition.rules;
            need(rules, 'INVALID', 'Configure rules first.', 400);
            const now = Date.now();
            const reason = data.reason ?? null;
            if (data.action === 'correctAuction' || data.action === 'correctScore') {
                const frozen = edition.stage === 'frozen' || edition.stage === 'completed';
                need(edition.revision === data.revision && !edition.operationId && !edition.revisionPending && edition.outcome !== 'cancelled' &&
                    (frozen || edition.stage === 'development' || edition.stage === 'monopoly_night') && data.confirmed && reason && data.teamId,
                    'INVALID', 'Select a team and confirm a reasoned correction after allocations.', 400);
                if (!frozen) await currentEdition(ref, edition, tx);
                const target = ref.collection('teams').doc(data.teamId);
                const team = (await tx.get(target)).data() as Team | undefined;
                need(team?.status === 'active', 'INVALID', 'Select an active team.', 404);
                const inputs = frozen ? await snapshotInputs(tx, ref, edition, 'freeze') : null;
                let changes: Record<string, unknown>;
                if (data.action === 'correctScore') {
                    need(data.scoreKind && data.score !== undefined, 'INVALID', 'Select idea or final and a score between 0 and 100.', 400);
                    need(frozen || data.scoreKind === 'idea', 'WRONG_STAGE', 'Final scoring opens after the freeze.');
                    const scoreRef = ref.collection('scores').doc(target.id);
                    const previous = (await tx.get(scoreRef)).data() as Score | undefined;
                    const replacement = { idea: null, final: null, disqualified: false, reason: null, ...previous, [data.scoreKind]: data.score, updatedAt: now };
                    tx.set(scoreRef, replacement);
                    changes = { field: data.scoreKind, before: previous?.[data.scoreKind] ?? null, after: data.score };
                } else {
                    const old = team.auction;
                    need(old && team.domainId && rules.liveAuction && (data.statementId || data.multiplierMilli !== undefined), 'INVALID', 'Choose a settled auction team and a correction.', 400);
                    const domain = ref.collection('auctionDomains').doc(team.domainId);
                    const [state, catalogue] = await Promise.all([tx.get(domain), data.statementId ? tx.get(ref.collection('statements').doc(data.statementId)) : null]);
                    const slots = state.get('order') as { id: string; capacity: number }[] | undefined;
                    need(state.get('complete') && slots, 'WRONG_STAGE', 'Complete the domain auction before correcting its allocation.');
                    if (data.statementId && data.statementId !== old.statementId) {
                        const selected = slots.find(slot => slot.id === data.statementId);
                        const held = await tx.get(ref.collection('teams').where('domainId', '==', team.domainId).limit(65));
                        need(selected && catalogue?.get('domainId') === team.domainId && held.size <= 64 && held.docs.filter(row => row.get('status') === 'active' && row.get('auction.statementId') === data.statementId).length < selected.capacity,
                            'CONFLICT', 'The replacement must be a statement with a vacant slot in this domain.');
                    }
                    const replacement = { ...old, statementId: data.statementId ?? old.statementId, title: catalogue?.get('title') ?? old.title,
                        multiplier: data.multiplierMilli === undefined ? old.multiplier : data.multiplierMilli / 1000, auditRef: op.key };
                    need(old.method === 'bid' || replacement.multiplier === 1, 'INVALID', 'Compulsory allocations cannot earn a multiplier.', 400);
                    if (replacement.statementId !== old.statementId) {
                        const before = ref.collection('allocations').doc(digest([target.id, old.statementId]));
                        const existing = (await tx.get(before)).data();
                        need(existing?.active, 'CONFLICT', 'The authoritative allocation is missing.');
                        tx.update(before, { active: false, correction: op.key });
                        tx.set(ref.collection('allocations').doc(digest([target.id, replacement.statementId])), { ...existing, statementId: replacement.statementId, correction: op.key });
                    }
                    writeTeam(tx, ref, target, { ...team, auction: replacement, revision: team.revision + 1 });
                    changes = { before: old, after: replacement, paymentUnchanged: true };
                }
                tx.create(ref.collection('corrections').doc(op.key), { action: data.action, teamId: target.id, createdAt: now, reason, by: context.uid, changes });
                const operation: Operation | null = inputs && edition.frozenRevision ? { id: op.key, kind: 'freeze', cursor: null, processed: 0, expected: inputs.teams.size,
                    ruleRevision: edition.ruleRevision, startedAt: now, startedBy: context.uid, status: 'running', exceptional: true, predecessor: edition.frozenRevision } : null;
                if (operation) tx.create(ref.collection('operations').doc(op.key), operation);
                const after = changeEdition(tx, ref, edition, operation ? { operationId: operation.id, revisionPending: true } : {});
                audit(tx, ref, context.uid, data.action, target.id, data.requestId, reason, changes);
                return op.save({ revision: after.revision, operationId: after.operationId });
            }
            if (data.action === 'correctPoints') {
                need(edition.revision === data.revision && !edition.operationId && !edition.revisionPending && edition.frozenRevision &&
                    ['frozen', 'completed'].includes(edition.stage) && edition.outcome !== 'cancelled' && data.confirmed && reason && data.teamId && data.account && data.amount,
                    'INVALID', 'Select a frozen edition, team, signed point change and explicit confirmation with a reason.', 400);
                const { teams } = await snapshotInputs(tx, ref, edition, 'freeze');
                const team = teams.get(data.teamId);
                need(team, 'INVALID', 'Active team not found.', 404);
                const previous = team[data.account];
                const next = previous + data.amount;
                need(Number.isSafeInteger(next) && (data.account !== 'wallet' || next >= 0), 'INSUFFICIENT_POINTS', 'Invalid resulting balance.');
                const operation: Operation = { id: op.key, kind: 'freeze', cursor: null, processed: 0, expected: teams.size,
                    ruleRevision: edition.ruleRevision, startedAt: now, startedBy: context.uid, status: 'running', exceptional: true, predecessor: edition.frozenRevision };
                tx.create(ref.collection('operations').doc(op.key), operation);
                const target = ref.collection('teams').doc(data.teamId);
                ledger(tx, ref, op.key, target.id, context.uid, 'adjustment', data.account, data.amount, next, reason, edition.frozenRevision);
                writeTeam(tx, ref, target, { ...team, [data.account]: next, revision: team.revision + 1 });
                const after = changeEdition(tx, ref, edition, { operationId: operation.id, revisionPending: true });
                audit(tx, ref, context.uid, 'points.exceptional.start', target.id, data.requestId, reason,
                    { before: previous, after: next, account: data.account, predecessor: edition.frozenRevision });
                return op.save({ revision: after.revision, operationId: after.operationId });
            }
            if (data.action === 'continue') {
                need(edition.revision === data.revision && edition.operationId, 'CONFLICT', 'The operation changed or finished. Refresh.');
                const target = ref.collection('operations').doc(edition.operationId);
                const operation = (await tx.get(target)).data() as Operation | undefined;
                need(operation?.status === 'running' && operation.ruleRevision === edition.ruleRevision, 'CONFLICT', 'The locked operation cannot be resumed.');
                const kind = operation.kind;
                if (kind === 'freeze' || kind === 'complete') {
                    const progress = await snapshotBatch(tx, ref, edition, operation);
                    tx.update(target, { processed: progress.processed, cursor: progress.cursor, checksum: progress.checksum, status: progress.done ? 'done' : 'running' });
                    const final: Partial<Edition> = kind === 'freeze' ? { stage: operation.exceptional ? edition.stage : 'frozen', frozenRevision: operation.id, pausedRemainingMs: null, ...(operation.exceptional && edition.stage === 'frozen' ? { revisionPending: false } : {}) } : { stage: 'completed', resultRevision: operation.id };
                    const after = changeEdition(tx, ref, edition, progress.done ? { ...final, operationId: null } : {});
                    if (progress.done) audit(tx, ref, context.uid, `stage.${kind}.done`, target.id, data.requestId, null, { processed: progress.processed, checksum: progress.checksum });
                    return op.save({ revision: after.revision, operationId: after.operationId, processed: progress.processed, expected: operation.expected });
                }
                const collection = ref.collection(kind === 'release' ? 'teams' : 'statements');
                const base = (kind === 'release' ? collection.where('status', '==', 'active') : collection).orderBy('__name__');
                const batch = (await tx.get((operation.cursor ? base.startAfter(operation.cursor) : base).limit(9))).docs;
                const page = batch.slice(0, 8);
                const done = batch.length <= 8;
                if (kind === 'release') {
                    const teams = page.map(row => ({ row, team: row.data() as Team }));
                    need(teams.every(({ team }) => team.initialWallet === null && team.initialBoard === null), 'CONFLICT', 'Opening balances already exist outside the operation checkpoint.');
                    for (const { row, team } of teams) {
                        openLedger(tx, ref, row.id, operation.startedBy, 'wallet', rules.startingPoints, operation.id);
                        openLedger(tx, ref, row.id, operation.startedBy, 'board', rules.boardStart, operation.id);
                        writeTeam(tx, ref, row.ref, { ...team, initialWallet: rules.startingPoints, wallet: rules.startingPoints, initialBoard: rules.boardStart, board: rules.boardStart, revision: team.revision + 1 });
                    }
                } else {
                    const aggregate = await Promise.all(page.map(async row => {
                        const statement = row.data() as Statement;
                        const [interests, counter] = await Promise.all([
                            tx.get(ref.collection('interests').where('statementId', '==', row.id).limit(MAX_TEAMS + 1)), tx.get(ref.collection('counters').doc(row.id)),
                        ]);
                        need(interests.size <= MAX_TEAMS, 'LIMIT_REACHED', 'Interest records exceed the edition limit.');
                        const count = interests.docs.filter(interest => interest.get('active') === true).length;
                        return { row, statement, count, counter };
                    }));
                    for (const { row, statement, count, counter } of aggregate) {
                        tx.set(counter.ref, { count });
                        tx.update(row.ref, { finalPrice: price(statement.basePrice, count, rules), priceVersion: edition.priceVersion + 1 });
                    }
                }
                const processed = operation.processed + page.length;
                need(processed <= operation.expected && (!done || processed === operation.expected), 'CONFLICT', 'Operation inputs changed during processing.');
                tx.update(target, { processed, cursor: page.at(-1)?.id ?? operation.cursor, status: done ? 'done' : 'running' });
                const final: Partial<Edition> = kind === 'release' ? { stage: 'released' } : { pricesFinalisedAt: now, priceVersion: edition.priceVersion + 1 };
                const after = changeEdition(tx, ref, edition, done ? { ...final, operationId: null } : {});
                if (done) audit(tx, ref, context.uid, `stage.${kind}.done`, target.id, data.requestId, null, { processed });
                return op.save({ revision: after.revision, operationId: after.operationId, processed, expected: operation.expected });
            }
            if (data.action === 'publishResults') {
                need(edition.revision === data.revision && edition.stage === 'completed' && !edition.operationId && edition.resultRevision && edition.outcome !== 'cancelled', 'WRONG_STAGE', 'Complete the edition before publishing results.');
                const result = await tx.get(ref.collection('snapshots').doc(edition.resultRevision));
                if (edition.revisionPending) need(data.confirmed, 'INVALID', 'Explicitly confirm publication of the revised results.', 400);
                need(result.get('kind') === 'results', 'CONFLICT', 'The result snapshot is not available.');
                need(result.get('frozenRevision') === edition.frozenRevision || result.get('predecessor') === edition.frozenRevision, 'CONFLICT', 'Generate the revised results before publishing.');
                const previous = edition.publishedResultRevision;
                if (previous && previous !== edition.resultRevision) tx.set(ref.collection('snapshotSupersessions').doc(previous), { successor: edition.resultRevision, updatedAt: now });
                const after = changeEdition(tx, ref, edition, { publishedResultRevision: edition.resultRevision, revisionPending: false });
                audit(tx, ref, context.uid, 'results.publish', edition.resultRevision, data.requestId);
                return op.save({ revision: after.revision, publishedResultRevision: after.publishedResultRevision });
            }
            if (exceptional) need(edition.revision === data.revision && !edition.operationId && edition.stage === 'completed', 'CONFLICT', 'Finish the freeze revision first.');
            else writable(edition, data.revision);
            let update: Partial<Edition>;
            switch (data.action) {
                case 'release':
                case 'finalise': {
                    const release = data.action === 'release';
                    need(release ? edition.stage === 'setup' : edition.stage === 'interest_closed' && !edition.pricesFinalisedAt, 'WRONG_STAGE', 'The stage does not permit this operation.');
                    const catalogue = (await tx.get(ref.collection('statements').limit(MAX_STATEMENTS + 1))).docs;
                    need(catalogue.length <= MAX_STATEMENTS, 'LIMIT_REACHED', 'Catalogue is too large.');
                    let expected = catalogue.length;
                    if (release) {
                        need(edition.approval?.revision === edition.ruleRevision && edition.approval.digest === digest([rules, catalogue.map(row => row.data())]), 'INVALID', 'Approve the current rules and statements before release.', 400);
                        const event = await readLinked(tx, edition);
                        if (!edition.rehearsal) {
                            need(event && registrationPhase(event) === 'closed' && edition.registrationApproval?.digest === registrationDigest(edition, event), 'WRONG_STAGE', 'Close registration and approve the current event configuration.');
                            const registrations = (await tx.get(db().collection('registrations').where('eventId', '==', edition.eventId).limit(2001))).docs;
                            need(registrations.length <= 2000 && !registrations.some(row => row.get('approvalStatus') === 'pending' && !['cancelled', 'waitlisted'].includes(row.get('status'))), 'CONFLICT', 'Resolve pending approvals or oversized registration input.');
                            const accepted = registrations.filter(row => ['registered', 'attended'].includes(row.get('status')) && row.get('teamName'));
                            if (accepted.length) {
                                const mappings = await tx.getAll(...accepted.map(row => ref.collection('registrations').doc(row.id)));
                                need(mappings.every((mapping, index) => mapping.exists && mapping.get('fingerprint') === digest({ name: accepted[index].get('teamName'), leaderUid: accepted[index].get('userId'), memberIds: accepted[index].get('participantIds') })), 'CONFLICT', 'Import all accepted teams and resolve changed registrations.');
                                const imported = await tx.getAll(...mappings.map(mapping => ref.collection('teams').doc(mapping.get('teamId'))));
                                need(imported.every(row => row.get('status') === 'active'), 'CONFLICT', 'Resolve withdrawn teams in the linked registration list.');
                            }
                        }
                        const invitations = (await tx.get(ref.collection('invites').where('status', '==', 'pending').limit(2001))).docs;
                        need(invitations.length <= 2000 && invitations.every(row => row.get('expiresAt') <= now), 'CONFLICT', 'Resolve or revoke pending invitations before release.');
                        if (rules.liveAuction) need(rules.domains.every(domain => {
                            const entries = catalogue.filter(row => row.get('domainId') === domain.id);
                            return entries.length === 4 && entries.every(row => row.get('published') && !row.get('archived') && row.get('basePrice') === 10);
                        }), 'INVALID', 'Publish exactly four 10-point statements in each domain before release.', 400);
                        const teams = (await tx.get(ref.collection('teams').where('status', '==', 'active').limit(MAX_TEAMS + 1))).docs;
                        expected = teams.length;
                        const domains = new Set(rules.domains.map(domain => domain.id));
                        const playable = new Set(catalogue.filter(doc => doc.get('published') && !doc.get('archived') && doc.get('basePrice') <= rules.priceCap).map(doc => doc.get('domainId')));
                        need(expected > 0 && expected <= Math.min(rules.maxTeams ?? MAX_TEAMS, MAX_TEAMS), 'INVALID', 'At least one active team is required and capacity must be respected.', 400);
                        need(teams.every(row => {
                            const team = row.data() as Team;
                            return !!team.domainId && domains.has(team.domainId) && playable.has(team.domainId) && team.members.length >= rules.teamMinSize && team.members.length <= rules.teamMaxSize && team.members.some(member => member.uid === team.leaderUid);
                        }), 'INVALID', 'Assign each eligible team a leader and a domain with a published statement.', 400);
                        if (rules.liveAuction) {
                            for (const domain of rules.domains) {
                                const count = teams.filter(team => team.get('domainId') === domain.id).length;
                                const slots = auctionCapacities(catalogue.filter(row => row.get('domainId') === domain.id).map(row => {
                                    const statement = row.data() as Statement;
                                    return { id: row.id, code: statement.code, title: statement.title, configuredSlots: statement.auctionSlots };
                                }), count, rules.auctionStatementCapacity ?? null);
                                need(count <= MAX_DOMAIN_TEAMS && slots.reduce((sum, slot) => sum + slot.capacity, 0) >= count,
                                    'INVALID', `${domain.name} cannot fit all ${count} teams. Increase its available slots or rebalance the roster before release.`, 400);
                            }
                        }
                        const expectedMembers = teams.flatMap(row => (row.data() as Team).members.map(member => ({ member, teamId: row.id })));
                        need(new Set(expectedMembers.map(row => row.member.uid)).size === expectedMembers.length, 'CONFLICT', 'A participant appears on more than one team.');
                        // Bounded Firebase Auth lookups, scoped roster and staff
                        // checks before opening the operation. Do not create any
                        // balance while eligibility is being validated.
                        for (let offset = 0; offset < expectedMembers.length; offset += 100) {
                            const chunk = expectedMembers.slice(offset, offset + 100);
                            const identities = await getAdminAuth().getUsers(chunk.map(({ member }) => ({ uid: member.uid })));
                            const roster = await tx.getAll(...chunk.map(({ member }) => ref.collection('roster').doc(member.uid)));
                            const staff = await tx.getAll(...chunk.map(({ member }) => db().collection('admins').doc(member.uid)));
                            need(chunk.every(({ member, teamId }, i) => {
                                const account = identities.users.find(user => user.uid === member.uid);
                                return roster[i].get('teamId') === teamId && roster[i].get('active') === true &&
                                    participantKind(account?.email, Boolean(account?.emailVerified), !account || account.disabled || staff[i].exists, rules) === member.kind;
                            }), 'CONFLICT', 'Resolve inactive or unverified team members before release.');
                        }
                    }
                    const operation: Operation = { id: op.key, kind: data.action, cursor: null, processed: 0, expected, ruleRevision: edition.ruleRevision, startedAt: now, startedBy: context.uid, status: 'running' };
                    tx.create(ref.collection('operations').doc(operation.id), operation);
                    update = { operationId: operation.id };
                    break;
                }
                case 'monopolyNight': {
                    need(edition.stage === 'development', 'WRONG_STAGE', 'Start development first.');
                    const teams = await activeTeams(tx, ref);
                    const scores = await getScores(tx, ref, teams.map(row => row.id));
                    need(teams.every(row => { const score = scores.get(row.id); return score?.disqualified || score?.idea != null; }), 'INVALID', 'Enter initial idea scores or disqualify the affected teams before Monopoly Night.', 400);
                    update = { stage: 'monopoly_night' }; break;
                }
                case 'freeze':
                case 'complete': {
                    need(data.action === 'freeze' ? edition.stage === 'monopoly_night' : edition.stage === 'frozen' || Boolean(exceptional), 'WRONG_STAGE', 'The edition is not at the required stage.');
                    const { rows } = await snapshotInputs(tx, ref, edition, data.action);
                    const operation: Operation = { id: op.key, kind: data.action, cursor: null, processed: 0, expected: rows.length,
                        ruleRevision: edition.ruleRevision, startedAt: now, startedBy: context.uid, status: 'running', ...(exceptional ? { exceptional: true, predecessor: edition.resultRevision ?? null } : {}) };
                    tx.create(ref.collection('operations').doc(operation.id), operation);
                    update = { operationId: operation.id }; break;
                }
                case 'openInterest':
                    need(!rules.liveAuction, 'WRONG_STAGE', 'Run the live domain auctions instead.');
                    need(edition.stage === 'released', 'WRONG_STAGE', 'Release statements before opening interest.');
                    update = { stage: 'interest', stageEndsAt: now + rules.interestMinutes * 60000 }; break;
                case 'closeInterest':
                    need(edition.stage === 'interest', 'WRONG_STAGE', 'Interest is not active.');
                    need(reason || windowState(edition, 'interest', now) === 'WINDOW_CLOSED', 'INVALID', 'Give a reason to close interest early.', 400);
                    update = { stage: 'interest_closed', stageEndsAt: null, pausedRemainingMs: null }; break;
                case 'reopenInterest':
                    need(edition.stage === 'interest_closed' && reason, 'WRONG_STAGE', 'Reopening requires closed interest and a reason.');
                    need((await tx.get(ref.collection('purchases').limit(1))).empty, 'CONFLICT', 'Purchase history already exists.');
                    update = { stage: 'interest', stageEndsAt: now + rules.interestMinutes * 60000, pricesFinalisedAt: null }; break;
                case 'overridePrice': {
                    need(edition.stage === 'interest_closed' && edition.pricesFinalisedAt && data.statementId && data.finalPrice !== undefined && data.finalPrice <= rules.priceCap && reason, 'INVALID', 'Specify a valid final price and reason before purchases open.', 400);
                    const statement = ref.collection('statements').doc(data.statementId);
                    const old = (await tx.get(statement)).data() as Statement | undefined;
                    need(old?.published && !old.archived && old.priceVersion === edition.priceVersion, 'PRICE_CHANGED', 'The statement does not have a final price.');
                    tx.update(statement, { finalPrice: data.finalPrice });
                    audit(tx, ref, context.uid, 'price.override', statement.id, data.requestId, reason, { previous: old.finalPrice, next: data.finalPrice });
                    update = {}; break;
                }
                case 'openPurchase':
                    need(edition.stage === 'interest_closed' && edition.pricesFinalisedAt, 'WRONG_STAGE', 'Finalise prices first.');
                    update = { stage: 'purchase', stageEndsAt: now + rules.purchaseMinutes * 60000, purchasesClosed: false }; break;
                case 'closePurchase':
                    need(edition.stage === 'purchase' && !edition.purchasesClosed, 'WRONG_STAGE', 'Purchases are not active.');
                    need(reason || windowState(edition, 'purchase', now) === 'WINDOW_CLOSED', 'INVALID', 'Give a reason to close purchases early.', 400);
                    update = { purchasesClosed: true, stageEndsAt: null, pausedRemainingMs: null }; break;
                case 'development': {
                    if (rules.liveAuction) {
                        need(edition.stage === 'released', 'WRONG_STAGE', 'Release the edition before running auctions.');
                        const domains = await tx.getAll(...rules.domains.map(domain => ref.collection('auctionDomains').doc(domain.id)));
                        need(domains.every(domain => domain.get('complete') === true), 'CONFLICT', 'Finish all four domain auctions before development.');
                    } else need(edition.stage === 'purchase' && edition.purchasesClosed, 'WRONG_STAGE', 'Close purchases first.');
                    const teams = await tx.get(ref.collection('teams').where('status', '==', 'active').limit(MAX_TEAMS + 1));
                    need(teams.size <= MAX_TEAMS && teams.docs.every(team => team.get('purchaseCount') > 0), 'CONFLICT', 'Assign a statement to every unassigned active team.');
                    update = { stage: 'development' }; break;
                }
                case 'pause':
                case 'resume':
                case 'extend': {
                    const stage = edition.stage;
                    if (stage === 'monopoly_night') {
                        need(reason && data.action !== 'extend', 'INVALID', 'Monopoly Night is untimed. Give a reason to pause or resume.', 400);
                        const paused = edition.pausedRemainingMs !== null;
                        need(data.action === 'pause' ? !paused : paused, 'CONFLICT', paused ? 'Monopoly Night is already paused.' : 'Monopoly Night is not paused.');
                        update = { pausedRemainingMs: data.action === 'pause' ? 0 : null };
                        break;
                    }
                    need(reason && (stage === 'interest' || stage === 'purchase') && !edition.purchasesClosed, 'WRONG_STAGE', 'A reason and a timed stage are required.');
                    const status = windowState(edition, stage, now);
                    if (data.action === 'resume') {
                        need(status === 'PAUSED' && (edition.pausedRemainingMs ?? 0) > 0, 'WINDOW_CLOSED', 'The window cannot be resumed.');
                        update = { stageEndsAt: now + edition.pausedRemainingMs!, pausedRemainingMs: null };
                    } else if (data.action === 'pause') {
                        need(status === 'open' && edition.stageEndsAt, 'WINDOW_CLOSED', 'The window is not open.');
                        update = { stageEndsAt: null, pausedRemainingMs: edition.stageEndsAt - now };
                    } else {
                        need(data.minutes && status === 'open' && edition.stageEndsAt, 'WINDOW_CLOSED', 'Only a running window can be extended.');
                        update = { stageEndsAt: edition.stageEndsAt + data.minutes * 60000 };
                    }
                    break;
                }
            }
            const after = changeEdition(tx, ref, edition, update);
            audit(tx, ref, context.uid, `stage.${data.action}`, ref.id, data.requestId, reason, { from: edition.stage, to: after.stage, operationId: after.operationId });
            return op.save({ revision: after.revision, stage: after.stage, operationId: after.operationId });
        });
    });
}
