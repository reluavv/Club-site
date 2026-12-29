import { type Transaction } from 'firebase-admin/firestore';
import { countActiveParticipants, isPublished, registrationPhase } from '@/lib/registrationCapacity';
import { db, need } from './server.ts';
import { type Edition } from './model.ts';

// The linked Event document is the common lock used by the regular registration
// API. Its reservation totals are accounted for by that same API on any future
// reopening. There is no independent manual admission counter.
export async function reserveSeats(tx: Transaction, edition: Edition, teams: number, participants: number, memberUids: readonly string[] = []) {
    if (edition.rehearsal) return () => {};
    need(edition.eventId, 'WRONG_STAGE', 'Link a ReLU event before reserving seats.');
    const eventRef = db().collection('events').doc(edition.eventId);
    const [snapshot, registrations] = await Promise.all([tx.get(eventRef), tx.get(db().collection('registrations').where('eventId', '==', edition.eventId).limit(2001))]);
    const event = snapshot.data();
    need(event && isPublished(event) && registrationPhase(event) === 'closed', 'WRONG_STAGE', 'Manual and invited seats are only activated after linked registration closes.');
    need(registrations.size <= 2000, 'LIMIT_REACHED', 'Linked registration capacity cannot be reconciled.');
    const active = registrations.docs.map(row => row.data()).filter(row => row.status !== 'cancelled' && row.status !== 'waitlisted');
    need(!active.some(row => memberUids.some(uid => row.userId === uid || row.participantIds?.includes(uid))), 'CONFLICT', 'This account already has an active event registration. Import or resolve it first.');
    const reservedTeams = (event.hackopolyReservedTeams ?? 0) + teams;
    const reservedParticipants = (event.hackopolyReservedParticipants ?? 0) + participants;
    need(reservedTeams >= 0 && reservedParticipants >= 0, 'CONFLICT', 'Reserved registration capacity needs reconciliation.');
    need((!event.maxTeams || active.filter(row => row.teamName).length + reservedTeams <= event.maxTeams) &&
        (!event.maxParticipants || countActiveParticipants(active, event.minTeamSize || 1) + reservedParticipants <= event.maxParticipants), 'LIMIT_REACHED', 'Linked event capacity has been reached.');
    return () => tx.update(eventRef, { hackopolyReservedTeams: reservedTeams, hackopolyReservedParticipants: reservedParticipants });
}
