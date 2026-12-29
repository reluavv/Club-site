import { type DocumentReference, type Transaction } from 'firebase-admin/firestore';
import { access, db, digest, editions } from './server.ts';
import { type Team } from './model.ts';

export const memberships = (uid: string) => db().collection('hackopoly_memberships').doc(uid).collection('editions');
export function indexMember(tx: Transaction, edition: DocumentReference, uid: string, teamId: string) {
    tx.set(memberships(uid).doc(edition.id), { teamId, joinedAt: Date.now() });
}

// The existing deletion route revokes Firebase Auth first. This bounded cleanup
// preserves non-identifying gameplay and can be rerun using a CTO session.
const cleanupJob = (uid: string) => db().collection('hackopoly_cleanup').doc(uid);
export const inviteRecipient = (hash: string) => db().collection('hackopoly_invite_recipients').doc(hash).collection('editions');

/** Store only the address digest before deleting Auth, so a deletion can resume without the email. */
export async function checkpointMembershipCleanup(uid: string, email?: string) {
    if (email) await cleanupJob(uid).set({ recipientHash: digest(email.trim().toLowerCase()) }, { merge: true });
}

export async function redactMemberships(uid: string) {
    const job = cleanupJob(uid);
    const hash = (await job.get()).get('recipientHash');
    const recipientIndex = typeof hash === 'string' ? inviteRecipient(hash) : null;
    const memberIndex = memberships(uid);
    const grantIndex = access(uid);
    for (let batch = 0; batch < 10; batch++) {
        const [members, grants, invites] = await Promise.all([memberIndex.limit(10).get(), grantIndex.limit(10).get(), recipientIndex?.limit(10).get()]);
        if (members.empty && grants.empty && (!invites || invites.empty)) { await job.delete(); return true; }
        for (const editionId of new Set([...members.docs, ...grants.docs, ...(invites?.docs ?? [])].map(row => row.id))) await db().runTransaction(async tx => {
            const ref = editions().doc(editionId);
            const rosterRef = ref.collection('roster').doc(uid);
            const roster = await tx.get(rosterRef);
            const teamId = roster.get('teamId');
            const teamRef = typeof teamId === 'string' ? ref.collection('teams').doc(teamId) : null;
            const team = teamRef ? (await tx.get(teamRef)).data() as Team | undefined : null;
            const inviteRef = recipientIndex ? ref.collection('invites').doc(hash) : null;
            const invite = inviteRef ? await tx.get(inviteRef) : null;
            if (invite?.exists && (invite.get('status') === 'pending' || invite.get('status') === 'revoked' || invite.get('claimedUid') === uid || invite.get('provisionedUid') === uid)) {
                tx.update(invite.ref, { status: 'revoked', email: '', hash: '', claimedUid: null, provisionedUid: null, updatedAt: Date.now() });
            }
            if (teamRef && team) tx.update(teamRef, { members: team.members.filter(member => member.uid !== uid), leaderUid: team.leaderUid === uid ? null : team.leaderUid, revision: team.revision + 1 });
            tx.delete(rosterRef);
            tx.delete(ref.collection('grants').doc(uid));
            tx.delete(memberIndex.doc(editionId));
            tx.delete(grantIndex.doc(editionId));
            if (recipientIndex) tx.delete(recipientIndex.doc(editionId));
        });
    }
    return false;
}
