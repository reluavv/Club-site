import { z } from 'zod';
import { code, id, type Ledger, type Purchase, type Statement, type Team } from './model.ts';
import { editionPath, price, rank, windowState } from './logic.ts';
import { actor, codes, current, db, editions, getEdition, MAX_STATEMENTS, MAX_TEAMS, need, response } from './server.ts';
import { requireParticipant } from './teams.ts';

const querySchema = z.strictObject({ editionId: id.optional(), code: code.optional(), ledgerCursor: z.string().regex(/^[a-f0-9]{64}$/).optional(), view: z.enum(['dashboard', 'statements', 'leaderboard']).default('dashboard') })
    .refine(v => Boolean(v.editionId) !== Boolean(v.code), 'Select one edition.');
export async function meGet(request: Request) {
    return response(async () => {
        const identity = await actor(request, 'me');
        const query = querySchema.parse(Object.fromEntries(new URL(request.url).searchParams));
        return db().runTransaction(async tx => {
            const editionId = query.editionId ?? (await tx.get(codes().doc(query.code!))).get('editionId');
            need(typeof editionId === 'string', 'NO_EDITION', 'Edition not found.', 404);
            const ref = editions().doc(editionId);
            const edition = await getEdition(ref, tx);
            const { team, teamId, leader } = await requireParticipant(tx, ref, edition, identity);
            const rules = edition.rules!;
            const now = Date.now();
            const active = edition.status === 'published' && !edition.outcome && (edition.rehearsal || (await tx.get(current())).get('editionId') === ref.id);
            need(active || edition.status === 'archived' || edition.outcome === 'cancelled', 'WRONG_STAGE', 'This edition is not available to participants.');
            const released = edition.stage !== 'setup';
            const visible = active && edition.stage === 'monopoly_night' && rules.leaderboardVisible && !edition.operationId;
            const statements = released && team.domainId && query.view !== 'leaderboard'
                ? (await tx.get(ref.collection('statements').where('domainId', '==', team.domainId).limit(MAX_STATEMENTS + 1))).docs
                : [];
            need(statements.length <= MAX_STATEMENTS, 'LIMIT_REACHED', 'Catalogue exceeds the configured safety limit.');
            const playable = statements.filter(row => row.get('published') === true && row.get('archived') === false);
            const counts = query.view === 'statements' && active && rules.showCounts && ['interest', 'interest_closed', 'purchase'].includes(edition.stage) && playable.length
                ? await tx.getAll(...playable.map(row => ref.collection('counters').doc(row.id))) : [];
            const ledgerQuery = ref.collection('ledger').where('teamId', '==', teamId).orderBy('createdAt', 'desc').limit(31);
            const ledgerCursor = query.ledgerCursor ? await tx.get(ref.collection('ledger').doc(query.ledgerCursor)) : null;
            need(!ledgerCursor || ledgerCursor.get('teamId') === teamId, 'FORBIDDEN', 'Unknown history cursor.', 403);
            const history = released && query.view === 'dashboard' ? (await tx.get(ledgerCursor ? ledgerQuery.startAfter(ledgerCursor) : ledgerQuery)).docs : [];
            const purchases = released && query.view === 'dashboard' ? (await tx.get(ref.collection('purchases').where('teamId', '==', teamId).limit(101))).docs : [];
            const allocations = released && query.view !== 'leaderboard' ? (await tx.get(ref.collection('allocations').where('teamId', '==', teamId).limit(MAX_STATEMENTS + 1))).docs : [];
            const held = allocations.filter(row => row.get('active') === true);
            const charges = held.length ? await tx.getAll(...held.map(row => ref.collection('purchases').doc(row.get('purchaseId')))) : [];
            const spent = charges.reduce((sum, row) => sum + Number(row.get('price') ?? 0), 0);
            const reversals = purchases.length ? await tx.getAll(...purchases.slice(0, 100).map(row => ref.collection('reversals').doc(row.id))) : [];
            const activeTeams = ref.collection('teams').where('status', '==', 'active');
            const pointsAccount = rules.sharedWallet ? 'wallet' : 'board';
            const board = visible && query.view === 'leaderboard' ? (await tx.get(activeTeams.limit(MAX_TEAMS + 1))).docs : [];
            const ownRank = visible && rules.auctionBoardFormula !== 'nonnegative-times-multiplier' && query.view !== 'leaderboard' ? (await tx.get(activeTeams.where(pointsAccount, '>', team[pointsAccount]).count())).data().count + 1 : null;
            need(board.length <= MAX_TEAMS, 'LIMIT_REACHED', 'Leaderboard exceeds the configured safety limit.');
            const ranked = rank(board.map(row => {
                const entry = row.data() as Team;
                return { teamId: row.id, label: entry.label, name: entry.name, domainId: entry.domainId, points: rules.liveAuction && rules.auctionBoardFormula === 'nonnegative-times-multiplier' ? Math.max(0, entry.board) * (entry.auction?.multiplier ?? 1) : rules.sharedWallet ? entry.wallet : entry.board };
            }));
            const result = edition.publishedResultRevision ? await tx.get(ref.collection('snapshots').doc(edition.publishedResultRevision).collection('rows').doc(teamId)) : null;
            const finalRanks = edition.publishedResultRevision && rules.leaderboardVisible && query.view === 'leaderboard' ?
                (await tx.get(ref.collection('snapshots').doc(edition.publishedResultRevision).collection('rows').orderBy('rank').limit(MAX_TEAMS))).docs.map(row => {
                    const { label, name, domainId, rank, total } = row.data();
                    return { label, name, domainId, rank, total };
                }) : null;
            const actorAllowed = leader || rules.actors === 'member';
            return { editionId, team: { label: team.label, name: team.name, domainId: team.domainId, revision: team.revision, leader,
                members: query.view === 'dashboard' ? team.members.map(member => ({ name: member.name, captain: member.uid === team.leaderUid })) : [],
                wallet: released ? team.wallet : null, board: released ? team.board : null, initialWallet: released ? team.initialWallet : null,
                initialBoard: released ? team.initialBoard : null, auction: released && team.auction ? { title: team.auction.title, paid: team.auction.paid, multiplier: team.auction.multiplier } : null, purchaseCount: released ? team.purchaseCount : 0, rank: ownRank ?? ranked.find(row => row.teamId === teamId)?.rank ?? null, spent, boardNet: released ? team.board - (team.initialBoard ?? 0) : null },
                now, edition: { name: edition.name, code: edition.code, timezone: edition.timezone, stage: edition.stage, status: edition.status,
                    liveAuction: Boolean(rules.liveAuction), openingPoints: !edition.operationId && edition.stage === 'setup' ? rules.startingPoints : null, cancelled: edition.outcome === 'cancelled', stageEndsAt: edition.stageEndsAt, paused: edition.pausedRemainingMs !== null, domains: rules.domains },
                actions: { domain: active && leader && edition.stage === 'setup' && !edition.operationId, interest: active && actorAllowed && !edition.operationId && windowState(edition, 'interest', now) === 'open',
                    purchase: active && actorAllowed && !edition.operationId && windowState(edition, 'purchase', now) === 'open', withdrawal: rules.allowInterestWithdrawal, interestRequired: rules.requireInterestToBuy },
                statements: (query.view === 'statements' ? playable : []).map((row, index) => {
                    const statement = row.data() as Statement;
                    const count = counts[index]?.get('count') ?? null;
                    const final = Boolean(edition.pricesFinalisedAt && statement.priceVersion === edition.priceVersion && statement.finalPrice !== null);
                    return { id: row.id, code: statement.code, domainId: statement.domainId, title: statement.title, summary: statement.summary, body: statement.body, count,
                        price: final ? statement.finalPrice! : count === null ? statement.basePrice : price(statement.basePrice, count, rules), priceVersion: final ? edition.priceVersion : null,
                        interested: team.interestIds.includes(row.id), held: held.some(allocation => allocation.get('statementId') === row.id), soldOut: rules.statementCapacity !== null && statement.sold >= rules.statementCapacity };
                }), history: history.slice(0, 30).map(row => {
                    const { account, type, amount, balanceAfter, createdAt } = row.data() as Ledger;
                    return { id: row.id, account, type, amount, balanceAfter, createdAt };
                }), nextHistory: history.length > 30 ? history[29].id : null, purchases: purchases.slice(0, 100).map((row, index) => {
                    const { statementId, price, source, createdAt } = row.data() as Purchase;
                    return { id: row.id, statementId, title: playable.find(statement => statement.id === statementId)?.get('title') ?? 'Statement', price, source, createdAt, reversed: reversals[index].exists };
                }), leaderboard: visible && query.view === 'leaderboard' ? ranked.map(({ teamId: _, ...row }) => row) : null,
                leaderboardVisible: visible, finalRanks, result: result?.data() ?? null, href: editionPath(edition.code) };
        }, { readOnly: true });
    });
}
