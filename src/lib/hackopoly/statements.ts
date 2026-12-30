import { z } from 'zod';
import { BASE_BID } from './auctionLogic.ts';
import { editInput } from './editions.ts';
import { id, statementSchema, text, type Statement } from './model.ts';
import { audit, changeEdition, db, editions, getEdition, list, MAX_STATEMENTS, need, organiser, pageInput, receipt, response, scoped, writable } from './server.ts';

const input = z.discriminatedUnion('action', [
    z.strictObject({ action: z.literal('list'), editionId: id, ...pageInput }),
    z.strictObject({ action: z.literal('save'), ...editInput, statementId: id.optional(), statement: statementSchema, reason: text(500).optional() }),
]);
export async function statementsPost(request: Request) {
    return response(async () => {
        const context = await organiser(request, 'statements');
        const data = input.parse(await request.json());
        const ref = editions().doc(data.editionId);
        if (data.action === 'list') {
            await scoped(context, ref, 'view');
            await getEdition(ref);
            return list(ref, 'statements', data);
        }
        const catalogue = ref.collection('statements');
        const target = data.statementId ? catalogue.doc(data.statementId) : catalogue.doc();
        return db().runTransaction(async tx => {
            await scoped(context, ref, 'manage', tx);
            const edition = await getEdition(ref, tx);
            const op = await receipt(tx, ref, context.uid, 'statement.save', data.requestId, data);
            if (op.saved) return op.saved;
            writable(edition, data.revision);
            const old = (await tx.get(target)).data() as Statement | undefined;
            const value = { ...data.statement, auctionSlots: data.statement.auctionSlots === undefined ? old?.auctionSlots ?? null : data.statement.auctionSlots };
            need(!data.statementId || old, 'INVALID', 'Statement not found.', 404);
            need(edition.rules, 'INVALID', 'Configure the rules first.', 400);
            need(edition.rules.domains.some(domain => domain.id === value.domainId) && !(value.archived && value.published), 'INVALID', 'Check the statement’s domain and visibility.', 400);
            need(edition.rules.liveAuction ? value.basePrice === BASE_BID : value.basePrice <= edition.rules.priceCap,
                'INVALID', edition.rules.liveAuction ? `Auction statements must open at ${BASE_BID} points.` : 'The base price cannot exceed the edition’s price cap.', 400);
            const sameStructure = old && old.code === value.code && old.domainId === value.domainId && old.basePrice === value.basePrice && (old.auctionSlots ?? null) === value.auctionSlots && old.published === value.published && old.archived === value.archived;
            need(edition.stage === 'setup' || (sameStructure && data.reason), 'WRONG_STAGE', 'Only reasoned text corrections are allowed after release.');
            const key = ref.collection('statementCodes').doc(value.code);
            const [existing, count] = await Promise.all([tx.get(key), old ? null : tx.get(catalogue.select().limit(MAX_STATEMENTS))]);
            need(!existing.exists || existing.get('statementId') === target.id, 'CONFLICT', 'Statement code already used.');
            need(!count || count.size < MAX_STATEMENTS, 'LIMIT_REACHED', 'The edition catalogue is full.');
            const now = Date.now();
            if (old) tx.create(target.collection('history').doc(op.key), { ...old, reason: data.reason ?? null, by: context.uid, supersededAt: now });
            if (old && old.code !== value.code) tx.delete(ref.collection('statementCodes').doc(old.code));
            tx.set(key, { statementId: target.id });
            tx.set(target, { ...value, finalPrice: old?.finalPrice ?? null, priceVersion: old?.priceVersion ?? null,
                sold: old?.sold ?? 0, createdAt: old?.createdAt ?? now, updatedAt: now });
            const after = changeEdition(tx, ref, edition, edition.stage === 'setup' ? { approval: null, ruleRevision: edition.ruleRevision + 1 } : {});
            audit(tx, ref, context.uid, 'statement.save', target.id, data.requestId, data.reason ?? null,
                { code: value.code, published: value.published, archived: value.archived, basePrice: value.basePrice, auctionSlots: value.auctionSlots });
            return op.save({ statementId: target.id, revision: after.revision });
        });
    });
}
