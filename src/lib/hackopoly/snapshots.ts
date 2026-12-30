import { type DocumentReference, type Transaction } from 'firebase-admin/firestore';
import { rank, scoreResult } from './logic.ts';
import { type Edition, type Operation, type Score, type SnapshotRow, type Team } from './model.ts';
import { digest, MAX_TEAMS, need } from './server.ts';

export async function activeTeams(tx: Transaction, ref: DocumentReference) {
    const rows = (await tx.get(ref.collection('teams').where('status', '==', 'active').limit(MAX_TEAMS + 1))).docs;
    need(rows.length > 0 && rows.length <= MAX_TEAMS, 'LIMIT_REACHED', 'Active roster is empty or over the safety limit.');
    return rows.map(row => ({ id: row.id, team: row.data() as Team }));
}
export async function getScores(tx: Transaction, ref: DocumentReference, ids: readonly string[]) {
    if (!ids.length) return new Map<string, Score>();
    const rows = await tx.getAll(...ids.map(id => ref.collection('scores').doc(id)));
    return new Map(rows.flatMap(row => row.exists ? [[row.id, row.data() as Score] as const] : []));
}
export async function snapshotInputs(tx: Transaction, ref: DocumentReference, edition: Edition, kind: 'freeze' | 'complete') {
    const rules = edition.rules!;
    if (kind === 'freeze') {
        const teams = await activeTeams(tx, ref);
        need(teams.every(row => !row.team.pendingBattle), 'CONFLICT', 'Resolve all pending battles before freezing.');
        const pending = await tx.get(ref.collection('battles').where('status', '==', 'pending').limit(1));
        need(pending.empty, 'CONFLICT', 'Resolve all pending battles before freezing.');
        const rows = rank(teams.map(({ id, team }) => ({ teamId: id, hackopolyTeamId: team.hackopolyTeamId ?? null, label: team.label, name: team.name, domainId: team.domainId, points: rules.liveAuction && rules.auctionBoardFormula === 'nonnegative-times-multiplier'
                ? Math.max(0, team.board) * (team.auction?.multiplier ?? 1) : rules.sharedWallet ? team.wallet : team.board,
            ...(rules.liveAuction ? { rawBoard: team.board, adjustedBoard: rules.auctionBoardFormula === 'nonnegative-times-multiplier' ? Math.max(0, team.board) * (team.auction?.multiplier ?? 1) : null } : {}),
            ...(team.auction ? { auction: { statement: team.auction.title, starting: team.initialWallet ?? 100, expenditure: team.auction.paid, remaining: team.wallet, multiplier: team.auction.multiplier, method: team.auction.method } } : {}) })));
        return { rows, teams: new Map(teams.map(row => [row.id, row.team])), disqualified: [] as string[] };
    }
    need(edition.frozenRevision, 'WRONG_STAGE', 'A frozen board is required.');
    const manifest = ref.collection('snapshots').doc(edition.frozenRevision);
    const [header, snapshot] = await Promise.all([tx.get(manifest), tx.get(manifest.collection('rows').limit(MAX_TEAMS + 1))]);
    const frozen = snapshot.docs.map(row => row.data() as SnapshotRow);
    need(header.get('kind') === 'frozen' && header.get('count') === frozen.length && frozen.length > 0 && frozen.length <= MAX_TEAMS,
        'CONFLICT', 'The frozen snapshot is incomplete.');
    const scores = await getScores(tx, ref, frozen.map(row => row.teamId));
    const eligible = frozen.filter(row => !scores.get(row.teamId)?.disqualified);
    need(eligible.every(row => { const score = scores.get(row.teamId); return score?.idea != null && score.final != null; }), 'INVALID', 'Enter both scores or record disqualification for every frozen team.', 400);
    const low = eligible.length ? Math.min(...eligible.map(row => row.points)) : 0;
    const high = eligible.length ? Math.max(...eligible.map(row => row.points)) : 0;
    const calculated = eligible.map(row => {
        const score = scores.get(row.teamId)!;
        return { ...row, idea: score.idea!, final: score.final!, ...scoreResult(score.idea!, score.final!, row.points, low, high, rules.weights) };
    }).sort((a, b) => b.total - a.total);
    return { rows: calculated.map(row => ({ ...row, rank: calculated.findIndex(item => item.total === row.total) + 1 })),
        teams: new Map<string, Team>(), disqualified: frozen.filter(row => scores.get(row.teamId)?.disqualified).map(row => row.teamId) };
}
export async function snapshotBatch(tx: Transaction, ref: DocumentReference, edition: Edition, operation: Operation) {
    const kind = operation.kind === 'freeze' ? 'freeze' : 'complete';
    const inputs = await snapshotInputs(tx, ref, edition, kind);
    const remaining = inputs.rows.sort((a, b) => a.teamId.localeCompare(b.teamId)).slice(operation.processed);
    need(inputs.rows.length === operation.expected, 'CONFLICT', 'Snapshot inputs changed during processing.');
    const rows = remaining.slice(0, 8);
    if (kind === 'freeze') await Promise.all(rows.map(async row => {
        const team = inputs.teams.get(row.teamId)!;
        const ledger = await tx.get(ref.collection('ledger').where('teamId', '==', row.teamId).limit(2001));
        need(ledger.size > 1 && ledger.size <= 2000, 'CONFLICT', `Ledger requires reconciliation for ${row.label}.`);
        for (const account of ['wallet', 'board'] as const) {
            const entries = ledger.docs.filter(entry => entry.get('account') === account);
            const opening = entries.filter(entry => entry.get('type') === 'opening');
            const sum = entries.reduce((total, entry) => total + entry.get('amount'), 0);
            need(opening.length === 1 && Number.isSafeInteger(sum) && sum === team[account], 'CONFLICT', `Ledger balance mismatch for ${row.label}.`);
        }
    }));
    const done = remaining.length <= 8;
    const checksum = digest([operation.checksum ?? null, rows]);
    const revision = ref.collection('snapshots').doc(operation.id);
    for (const row of rows) tx.create(revision.collection('rows').doc(row.teamId), row);
    if (done) tx.create(revision, { kind: kind === 'freeze' ? 'frozen' : 'results', count: operation.expected, ruleRevision: edition.ruleRevision,
        createdAt: Date.now(), checksum, predecessor: operation.predecessor ?? (kind === 'complete' ? edition.frozenRevision : null),
        frozenRevision: kind === 'complete' ? edition.frozenRevision : null,
        scoring: kind === 'complete' ? { formula: 'weighted-min-max/v1', auctionBoardFormula: edition.rules!.auctionBoardFormula ?? 'legacy', weights: edition.rules!.weights, ties: edition.rules!.tiePolicy, equal: edition.rules!.equalBoardPolicy, disqualified: inputs.disqualified } : null });
    return { processed: operation.processed + rows.length, checksum, done, cursor: rows.at(-1)?.teamId ?? null };
}
