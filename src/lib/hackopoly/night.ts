import { recordNames } from './adminRecords.ts';
import { randomInt } from 'node:crypto';
import { z } from 'zod';
import { editInput } from './editions.ts';
import { id, text, type Battle, type Score, type Team } from './model.ts';
import { audit, currentEdition, db, digest, editions, getEdition, list, need, organiser, pageInput, receipt, response, scoped, writable } from './server.ts';
import { writeTeam } from './teams.ts';
import { ledger } from './transactions.ts';

const reason = text(500);
const battles = z.discriminatedUnion('action', [
    z.strictObject({ action: z.literal('list'), editionId: id, ...pageInput }),
    z.strictObject({ action: z.literal('draw'), ...editInput, attackerId: id, defenderId: id }),
    z.strictObject({ action: z.literal('result'), ...editInput, battleId: id, winnerId: id }),
    z.strictObject({ action: z.literal('void'), ...editInput, battleId: id, reason }),
    z.strictObject({ action: z.literal('surrender'), ...editInput, teamId: id, reason }),
]);
export async function battlesPost(request: Request) {
    return response(async () => {
        const context = await organiser(request, 'battles');
        const data = battles.parse(await request.json());
        const ref = editions().doc(data.editionId);
        if (data.action === 'list') {
            await scoped(context, ref, 'view'); await getEdition(ref);
            const page = await list(ref, 'battles', data);
            return { ...page, rows: await recordNames(ref, page.rows, { attacker: 'attackerId', defender: 'defenderId', winner: 'winnerId' }) };
        }
        return db().runTransaction(async tx => {
            await scoped(context, ref, 'judge', tx);
            const edition = await getEdition(ref, tx);
            const op = await receipt(tx, ref, context.uid, `battle.${data.action}`, data.requestId, data);
            if (op.saved) return op.saved;
            writable(edition, data.revision);
            await currentEdition(ref, edition, tx);
            need(edition.stage === 'monopoly_night' && edition.pausedRemainingMs === null && edition.rules, 'WRONG_STAGE', 'Battles require an unpaused Monopoly Night.');
            const rules = edition.rules;
            if (data.action === 'surrender') {
                const target = ref.collection('teams').doc(data.teamId);
                const team = (await tx.get(target)).data() as Team | undefined;
                need(team?.status === 'active' && !team.surrendered && !team.attacksUsed && !team.pendingBattle && !team.attackedEver, 'CONFLICT', 'This team cannot surrender.');
                writeTeam(tx, ref, target, { ...team, surrendered: true, revision: team.revision + 1 });
                audit(tx, ref, context.uid, 'battle.surrender', data.teamId, data.requestId, data.reason);
                return op.save({ surrendered: true });
            }
            const battleRef = ref.collection('battles').doc(data.action === 'draw' ? op.key : data.battleId);
            const existing = data.action === 'draw' ? null : (await tx.get(battleRef)).data() as Battle | undefined;
            need(data.action === 'draw' || existing, 'INVALID', 'Battle not found.', 404);
            const attackerId = data.action === 'draw' ? data.attackerId : existing!.attackerId;
            const defenderId = data.action === 'draw' ? data.defenderId : existing!.defenderId;
            need(attackerId !== defenderId, 'CONFLICT', 'A team cannot challenge itself.');
            const pairRef = ref.collection('pairs').doc(digest([attackerId, defenderId].sort()));
            const aRef = ref.collection('teams').doc(attackerId);
            const bRef = ref.collection('teams').doc(defenderId);
            const [first, second, pair] = await tx.getAll(aRef, bRef, pairRef);
            const a = first.data() as Team | undefined;
            const b = second.data() as Team | undefined;
            need(a?.status === 'active' && b?.status === 'active', 'CONFLICT', 'Both teams must be active.');
            const now = Date.now();
            if (data.action === 'draw') {
                need(!pair.exists && !a.surrendered && !b.surrendered && !a.pendingBattle && !b.pendingBattle && a.attacksUsed < rules.battle.attacksPerTeam && b.timesChallenged < rules.battle.maxTimesChallenged,
                    'CONFLICT', 'This pair is unavailable: check prior matches, counters, pending battles and surrender.');
                const category = rules.battle.categories[randomInt(rules.battle.categories.length)];
                const battle: Battle = { attackerId, defenderId, category, status: 'pending', winnerId: null, deltas: null, judgeUid: null, createdAt: now, decidedAt: null };
                tx.create(pairRef, { battleId: battleRef.id, createdAt: now });
                tx.create(battleRef, battle);
                writeTeam(tx, ref, aRef, { ...a, attacksUsed: a.attacksUsed + 1, attackedEver: true, pendingBattle: battleRef.id, revision: a.revision + 1 });
                writeTeam(tx, ref, bRef, { ...b, timesChallenged: b.timesChallenged + 1, pendingBattle: battleRef.id, revision: b.revision + 1 });
                audit(tx, ref, context.uid, 'battle.draw', battleRef.id, data.requestId, null, { attackerId, defenderId, category });
                return op.save({ battleId: battleRef.id, category });
            }
            const battle = existing!;
            if (data.action === 'result' && battle.status === 'decided') {
                need(battle.winnerId === data.winnerId, 'CONFLICT', 'A different winner was already recorded.');
                return op.save({ battleId: battleRef.id, winnerId: battle.winnerId });
            }
            need(battle.status !== 'void' && pair.get('battleId') === battleRef.id, 'CONFLICT', 'Battle is not active.');
            if (battle.status === 'pending') need(a.pendingBattle === battleRef.id && b.pendingBattle === battleRef.id, 'CONFLICT', 'Battle reservations are inconsistent.');
            let deltas: [number, number] | null = null;
            if (data.action === 'result') {
                need(data.winnerId === attackerId || data.winnerId === defenderId, 'INVALID', 'Winner must be one of the two teams.', 400);
                deltas = data.winnerId === attackerId ? rules.battle.attackerWins : rules.battle.challengedWins;
            } else if (battle.deltas && battle.status === 'decided') deltas = [-battle.deltas[0], -battle.deltas[1]];
            const account = rules.sharedWallet ? 'wallet' : 'board';
            const restored = data.action === 'void' && battle.status === 'pending' && rules.battle.restoreUnplayedVoid;
            const balanceA = a[account] + (deltas?.[0] ?? 0);
            const balanceB = b[account] + (deltas?.[1] ?? 0);
            need(Number.isSafeInteger(balanceA) && Number.isSafeInteger(balanceB) && (account === 'board' || (balanceA >= 0 && balanceB >= 0)), 'INSUFFICIENT_POINTS', 'Battle changes would cause an invalid wallet balance.');
            need(!restored || (a.attacksUsed > 0 && b.timesChallenged > 0), 'CONFLICT', 'Cannot restore battle counters.');
            if (restored) tx.delete(pairRef);
            const patch = data.action === 'void' ? { status: 'void', voidReason: data.reason, voidedAt: now, voidedBy: context.uid }
                : { status: 'decided', winnerId: data.winnerId, deltas, decidedAt: now, judgeUid: context.uid };
            tx.update(battleRef, patch);
            if (deltas) for (const [i, teamId] of [attackerId, defenderId].entries()) ledger(tx, ref, `${op.key}-${i}`, teamId, context.uid,
                data.action === 'void' ? 'battle_void' : 'battle', account, deltas[i], i ? balanceB : balanceA, data.action === 'void' ? data.reason : 'Battle result', battleRef.id);
            const pendingA = a.pendingBattle === battleRef.id ? null : a.pendingBattle;
            const pendingB = b.pendingBattle === battleRef.id ? null : b.pendingBattle;
            writeTeam(tx, ref, aRef, { ...a, [account]: balanceA, pendingBattle: pendingA, attacksUsed: a.attacksUsed - Number(restored), revision: a.revision + 1 });
            writeTeam(tx, ref, bRef, { ...b, [account]: balanceB, pendingBattle: pendingB, timesChallenged: b.timesChallenged - Number(restored), revision: b.revision + 1 });
            audit(tx, ref, context.uid, `battle.${data.action}`, battleRef.id, data.requestId, data.action === 'void' ? data.reason : null, { account, deltas, balanceA, balanceB });
            return op.save({ battleId: battleRef.id, ...patch });
        });
    });
}
const mark = z.number().min(0).max(100).refine(value => Math.abs(value * 100 - Math.round(value * 100)) < 1e-8, 'At most two decimals');
const scores = z.discriminatedUnion('action', [
    z.strictObject({ action: z.literal('standings'), editionId: id, ...pageInput }),
    z.strictObject({ action: z.literal('list'), editionId: id, ...pageInput }),
    z.strictObject({ action: z.literal('save'), ...editInput, teamId: id, field: z.enum(['idea', 'final']), value: mark, reason: reason.optional() }),
    z.strictObject({ action: z.literal('disqualify'), ...editInput, teamId: id, reason }),
]);
export async function scoresPost(request: Request) {
    return response(async () => {
        const context = await organiser(request, 'scores');
        const data = scores.parse(await request.json());
        const ref = editions().doc(data.editionId);
        if (data.action === 'list' || data.action === 'standings') {
            await scoped(context, ref, 'view');
            const edition = await getEdition(ref);
            if (data.action === 'list') {
                const page = await list(ref, 'scores', data);
                return { ...page, rows: await recordNames(ref, page.rows, { team: 'id' }) };
            }
            const revision = edition.resultRevision ?? edition.frozenRevision;
            if (!revision) return { rows: [], next: null };
            const snapshot = ref.collection('snapshots').doc(revision);
            const query = snapshot.collection('rows').orderBy('rank').orderBy('__name__');
            const after = data.cursor ? await snapshot.collection('rows').doc(data.cursor).get() : null;
            need(!after || after.exists, 'CONFLICT', 'The results changed. Refresh standings to start again.');
            const docs = (await (after ? query.startAfter(after) : query).limit(data.limit + 1).get()).docs;
            const page = docs.slice(0, data.limit).map(doc => ({ ...doc.data(), id: doc.id }));
            return { rows: await recordNames(ref, page, { team: 'teamId' }), next: docs.length > data.limit ? page.at(-1)?.id ?? null : null };
        }
        return db().runTransaction(async tx => {
            await scoped(context, ref, 'judge', tx);
            const edition = await getEdition(ref, tx);
            const op = await receipt(tx, ref, context.uid, `score.${data.action}`, data.requestId, data);
            if (op.saved) return op.saved;
            writable(edition, data.revision);
            await currentEdition(ref, edition, tx);
            const target = ref.collection('scores').doc(data.teamId);
            const [team, saved] = await tx.getAll(ref.collection('teams').doc(data.teamId), target);
            need(team.get('status') === 'active', 'INVALID', 'Active team not found.', 404);
            const old = saved.data() as Score | undefined;
            const score: Score = old ? { ...old } : { idea: null, final: null, disqualified: false, reason: null, updatedAt: Date.now() };
            if (data.action === 'disqualify') {
                need(edition.stage === 'development' || edition.stage === 'frozen', 'WRONG_STAGE', 'Disqualification is available before night or during final judging.');
                score.disqualified = true;
                score.reason = data.reason;
            } else {
                need(data.field === 'idea' ? ['development', 'monopoly_night', 'frozen'].includes(edition.stage) : edition.stage === 'frozen', 'WRONG_STAGE', 'This score cannot be entered at the current stage.');
                need((score[data.field] === null && (data.field !== 'idea' || edition.stage === 'development')) || data.reason, 'INVALID', 'Give a reason for a score correction.', 400);
                score[data.field] = data.value;
            }
            const after = { ...score, updatedAt: Date.now() };
            tx.set(target, after);
            audit(tx, ref, context.uid, `score.${data.action}`, data.teamId, data.requestId, data.reason ?? null, { previous: old ?? null, next: after });
            return op.save({ ok: true });
        });
    });
}
