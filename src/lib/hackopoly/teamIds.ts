import type { DocumentData, DocumentReference, Transaction } from 'firebase-admin/firestore';

export const hackopolyIdPattern = /^HP\d{3,}$/;
export const formatTeamId = (number: number) => `HP${String(number).padStart(3, '0')}`;
export const approvedRegistration = (data: DocumentData) => data.approvalStatus === 'approved' && ['registered', 'attended'].includes(data.status);
export function visibleTeamId(data: DocumentData) {
    return approvedRegistration(data) && typeof data.hackopolyTeamId === 'string' && hackopolyIdPattern.test(data.hackopolyTeamId) ? data.hackopolyTeamId : null;
}

// The edition's sequence and the registration are committed in the same transaction.
// The numeric reservation survives a return to review; the visible ID does not.
export function teamIdAllocator(tx: Transaction, editionRef: DocumentReference, edition: DocumentData) {
    const initial = edition.nextHackopolyTeamNo ?? 1;
    if (!Number.isSafeInteger(initial) || initial < 1) throw new Error('Invalid Hackopoly team ID sequence.');
    let next = initial;
    return {
        update(existing: DocumentData, patch: DocumentData) {
            const effective = { ...existing, ...patch };
            if (!approvedRegistration(effective)) return existing.hackopolyTeamId ? { ...patch, hackopolyTeamId: null } : patch;
            const saved = existing.hackopolyTeamNumber;
            const reserved = Number.isSafeInteger(saved) && saved > 0;
            if (!reserved && next >= Number.MAX_SAFE_INTEGER) throw new Error('Hackopoly team ID sequence exhausted.');
            const number = reserved ? saved : next++;
            return { ...patch, hackopolyTeamNumber: number, hackopolyTeamId: formatTeamId(number) };
        },
        commit() { if (next !== initial) tx.update(editionRef, { nextHackopolyTeamNo: next }); },
    };
}

// Read existing mappings in one batch. Do not create partial team or standings docs.
export async function linkedIdentityDocs(tx: Transaction, edition: DocumentReference, registrationIds: string[]) {
    if (!registrationIds.length) return new Map<string, DocumentReference[]>();
    const mappings = await tx.getAll(...registrationIds.map(id => edition.collection('registrations').doc(id)));
    const linked = mappings.flatMap(doc => {
        const team = doc.get('teamId');
        return typeof team === 'string' && /^[a-zA-Z0-9_-]+$/.test(team) ? [{ registration: doc.id, team }] : [];
    });
    const docs = linked.length ? await tx.getAll(...linked.flatMap(({ team }) => [edition.collection('teams').doc(team), edition.collection('liveStandings').doc(team)])) : [];
    return new Map(linked.map(({ registration }, index) => [registration, docs.slice(index * 2, index * 2 + 2).filter(doc => doc.exists).map(doc => doc.ref)]));
}

/** Resolve pre-migration snapshots without mutating immutable results. */
export async function historicalIds(tx: Transaction, edition: DocumentReference, teamIds: string[]) {
    const docs = teamIds.length ? await tx.getAll(...[...new Set(teamIds)].map(id => edition.collection('teams').doc(id)), { fieldMask: ['hackopolyTeamId'] }) : [];
    return new Map<string, string>(docs.flatMap(doc => {
        const value = doc.get('hackopolyTeamId');
        return typeof value === 'string' && hackopolyIdPattern.test(value) ? [[doc.id, value] as const] : [];
    }));
}
