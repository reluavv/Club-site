import writeExcelFile from 'write-excel-file/node';
import { z } from 'zod';
import { historicalIds, visibleTeamId } from './teamIds.ts';
import { code, id } from './model.ts';
import { db, editions, getEdition, need, organiser, response, scoped } from './server.ts';
import { privateHeaders } from '@/lib/cachePolicy';

const reports = {
    registrations: ['hackopolyTeamId', 'teamName', 'status', 'approvalStatus'],
    teams: ['hackopolyTeamId', 'label', 'name', 'domainId', 'status', 'registrationId'],
    interest: ['hackopolyTeamId', 'teamId', 'statementId', 'active', 'createdAt', 'updatedAt'],
    prices: ['code', 'domainId', 'title', 'basePrice', 'finalPrice', 'priceVersion'],
    purchases: ['hackopolyTeamId', 'teamId', 'statementId', 'price', 'balanceAfter', 'seq', 'source', 'createdAt', 'status'],
    balances: ['hackopolyTeamId', 'label', 'name', 'domainId', 'initialWallet', 'initialBoard', 'wallet', 'board', 'purchaseCount'],
    ledger: ['hackopolyTeamId', 'teamId', 'account', 'type', 'amount', 'balanceAfter', 'createdAt', 'ref'],
    battles: ['attackerHackopolyTeamId', 'defenderHackopolyTeamId', 'winnerHackopolyTeamId', 'attackerId', 'defenderId', 'category', 'status', 'winnerId', 'createdAt', 'decidedAt'],
    auction: ['hackopolyTeamId', 'label', 'name', 'domainId', 'statement', 'method', 'expenditure', 'remaining', 'multiplier', 'auditRef', 'status'],
    leaderboard: ['rank', 'hackopolyTeamId', 'label', 'name', 'domainId', 'points'],
    scores: ['rank', 'hackopolyTeamId', 'label', 'name', 'domainId', 'idea', 'final', 'rawBoard', 'adjustedBoard', 'points', 'boardComponent', 'total'],
    corrections: ['hackopolyTeamId', 'action', 'teamId', 'createdAt', 'by', 'reason'],
} as const;
const collections = { corrections: 'corrections', auction: 'liveStandings', teams: 'teams', interest: 'interests', prices: 'statements', purchases: 'purchases', balances: 'teams', ledger: 'ledger', battles: 'battles' } as const;
const input = z.strictObject({ editionId: id, report: z.enum(Object.keys(reports) as [keyof typeof reports, ...(keyof typeof reports)[]]),
    format: z.enum(['csv', 'xlsx']), snapshotRevision: id.optional(), domainId: id.optional(), cursor: id.optional(), limit: z.number().int().min(1).max(500).default(500) });
export function safeCell(value: unknown): string | number {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    const scalar = typeof value === 'string' || typeof value === 'boolean' ? String(value) : '';
    return /^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/u.test(scalar) ? "'" + scalar : scalar;
}
export async function exportPost(request: Request) {
    return response(async () => {
        const context = await organiser(request, 'export');
        const data = input.parse(await request.json());
        const ref = editions().doc(data.editionId);
        const { edition, rows, revision, next } = await db().runTransaction(async tx => {
            await scoped(context, ref, 'view', tx);
            const edition = await getEdition(ref, tx);
            let revision: string | null = null;
            let collection;
            if (data.report === 'leaderboard' || data.report === 'scores') {
                revision = data.snapshotRevision ?? (data.report === 'leaderboard' ? edition.frozenRevision : edition.resultRevision ?? null);
                need(revision, 'WRONG_STAGE', 'Finish the requested snapshot first.');
                const snapshot = ref.collection('snapshots').doc(revision);
                const kind = (await tx.get(snapshot)).get('kind');
                need(kind === (data.report === 'leaderboard' ? 'frozen' : 'results'), 'INVALID', 'Snapshot not found for this report.', 404);
                collection = snapshot.collection('rows');
            } else {
                need(!edition.operationId, 'BUSY', 'Wait for the current operation before exporting its inputs.', 503);
                if (data.report === 'registrations') {
                    need(edition.eventId, 'WRONG_STAGE', 'This edition has no linked registration event.');
                    collection = db().collection('registrations').where('eventId', '==', edition.eventId).select('hackopolyTeamId', 'teamName', 'status', 'approvalStatus');
                } else collection = ref.collection(collections[data.report]);
            }
            need(!data.domainId || ['auction', 'teams', 'leaderboard', 'scores'].includes(data.report), 'INVALID', 'Domain filtering is unavailable for this report.', 400);
            const query = (data.domainId ? collection.where('domainId', '==', data.domainId) : collection).orderBy('__name__');
            const page = (await tx.get((data.cursor ? query.startAfter(data.cursor) : query).limit(data.limit + 1))).docs;
            const selected = page.slice(0, data.limit);
            const reversals = data.report === 'purchases' && selected.length ? await tx.getAll(...selected.map(row => ref.collection('reversals').doc(row.id))) : [];
            const keys = data.report === 'battles' ? ['attackerId', 'defenderId', 'winnerId'] : ['interest', 'purchases', 'ledger', 'corrections'].includes(data.report) ? ['teamId'] : [];
            const lookup = await historicalIds(tx, ref, [
                ...selected.flatMap(row => keys.map(field => row.get(field)).filter(key => id.safeParse(key).success)),
                ...(revision && edition.historicalTeamIdsBackfilled ? selected.filter(row => !row.get('hackopolyTeamId')).map(row => row.id) : []),
            ]);
            return { edition, rows: selected.map((row, i) => ({ ...row.data(),
                ...(data.report === 'registrations' ? { hackopolyTeamId: visibleTeamId(row.data()) } : {}),
                ...(keys.length === 1 ? { hackopolyTeamId: lookup.get(row.get('teamId')) } : {}),
                ...(keys.length === 3 ? { attackerHackopolyTeamId: lookup.get(row.get('attackerId')), defenderHackopolyTeamId: lookup.get(row.get('defenderId')), winnerHackopolyTeamId: lookup.get(row.get('winnerId')) } : {}),
                ...(revision && !row.get('hackopolyTeamId') ? { hackopolyTeamId: lookup.get(row.id) } : {}),
                ...(data.report === 'purchases' ? { status: reversals[i].exists ? 'reversed' : 'active' } : {}) }) as Record<string, unknown>),
                revision, next: page.length > data.limit ? selected.at(-1)?.id : undefined };
        }, { readOnly: true });
        const columns = reports[data.report];
        const generated = new Date().toISOString();
        const metadata = [['Edition', edition.code], ['Report', data.report], ['Generated UTC', generated], ['Snapshot revision', revision ?? ''], ['Domain', data.domainId ?? 'all'], ['Page cursor', data.cursor ?? ''], ['Next cursor', next ?? '']];
        const body = rows.map(row => columns.map(field => safeCell(row[field])));
        const content = data.format === 'csv' ? [metadata.map(([field]) => field).concat([...columns]),
            ...body.map(row => metadata.map(([, value]) => safeCell(value)).concat(row))].map(row => row.map(value => `"${String(value).replaceAll('"', '""')}"`).join(',')).join('\r\n')
            : await writeExcelFile([{ sheet: 'Report', stickyRowsCount: 1, data: [[...columns], ...body] },
                { sheet: 'Details', data: metadata.map(row => row.map(safeCell)) }]).toBuffer();
        const headers = { ...privateHeaders, 'Content-Type': data.format === 'csv' ? 'text/csv; charset=utf-8' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition': `attachment; filename="hackopoly-${code.parse(edition.code)}-${data.report}.${data.format}"`, ...(next ? { 'X-Hackopoly-Next-Cursor': next } : {}) };
        return new Response(typeof content === 'string' ? content : new Uint8Array(content), { headers });
    });
}
