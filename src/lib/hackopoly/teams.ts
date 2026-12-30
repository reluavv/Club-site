import { approvedRegistration, hackopolyIdPattern, linkedIdentityDocs, teamIdAllocator, visibleTeamId } from './teamIds.ts';
import { asText, registrationRoster, rosterIssues, type Directory } from './adminPresentation.ts';
import { z } from 'zod';
import { type DocumentReference, type Transaction } from 'firebase-admin/firestore';
import { getAdminAuth } from '@/lib/firebaseAdmin';
import { isPublished, registrationPhase } from '@/lib/registrationCapacity';
import { editInput, readLinked } from './editions.ts';
import { participantKind } from './logic.ts';
import { reserveSeats } from './seats.ts';
import { indexMember, memberships } from './membershipIndex.ts';
import { id, text, type Edition, type Member, type Rules, type Team } from './model.ts';
import { actor, audit, currentEdition, db, digest, editions, getEdition, list, MAX_STATEMENTS, MAX_TEAMS, need, organiser, pageInput, receipt, response, scoped, writable, type Actor } from './server.ts';

const teamInput = z.discriminatedUnion('action', [
    z.strictObject({ action: z.literal('list'), editionId: id, contacts: z.boolean().optional(), ...pageInput }),
    z.strictObject({ action: z.literal('directory'), editionId: id, statements: z.boolean().optional() }),
    z.strictObject({ action: z.literal('preview'), editionId: id, ...pageInput }),
    z.strictObject({ action: z.literal('registrations'), editionId: id, shortId: z.string().regex(hackopolyIdPattern).optional(), ...pageInput }),
    z.strictObject({ action: z.literal('backfillIds'), editionId: id, cursor: id.optional() }),
    z.strictObject({ action: z.literal('lookup'), editionId: id, email: z.email().max(254) }),
    z.strictObject({ action: z.literal('sync'), ...editInput, registrationId: id, domainId: id.nullable() }),
    z.strictObject({ action: z.literal('reconcile'), ...editInput, registrationId: id, domainId: id.nullable(), reason: text(500) }),
    z.strictObject({ action: z.literal('edit'), ...editInput, teamId: id, name: text(100), memberIds: z.array(id).min(1).max(20), leaderUid: id, domainId: id.nullable(), reason: text(500) }),
    z.strictObject({ action: z.literal('withdraw'), ...editInput, teamId: id, reason: text(500) }),
    z.strictObject({ action: z.literal('create'), ...editInput, name: text(100), memberIds: z.array(id).min(1).max(20), leaderUid: id, domainId: id.nullable() }),
]);
const validRegistration = (data: FirebaseFirestore.DocumentData | undefined, eventId: string, rules: Rules) => {
    if (!data || data.eventId !== eventId || !['registered', 'attended'].includes(data.status) || ['pending', 'rejected'].includes(data.approvalStatus) || typeof data.teamName !== 'string') return null;
    const ids = data.participantIds;
    if (!Array.isArray(ids) || ids.length < rules.teamMinSize || ids.length > rules.teamMaxSize || new Set(ids).size !== ids.length || !ids.includes(data.userId) || !ids.every(uid => id.safeParse(uid).success)) return null;
    return { name: data.teamName, leaderUid: data.userId as string, memberIds: ids as string[] };
};
async function importMembers(uids: string[], rules: Rules) {
    const auth = await getAdminAuth().getUsers(uids.map(uid => ({ uid })));
    return Promise.all(uids.map(async uid => {
        const account = auth.users.find(user => user.uid === uid);
        const profile = (await db().collection('users').doc(uid).get()).data();
        const kind = participantKind(account?.email, Boolean(account?.emailVerified), !account || account.disabled, rules);
        need(kind, 'FORBIDDEN', 'A roster member is not eligible or has not verified their email.', 403);
        return { uid, kind, name: (account?.displayName || profile?.displayName || 'Participant').slice(0, 120),
            institution: null, rollNo: kind === 'student' && typeof profile?.rollNo === 'string' ? profile.rollNo.slice(0, 80) : null } satisfies Member;
    }));
}
export async function requireParticipant(tx: Transaction, ref: DocumentReference, edition: Edition, identity: Actor) {
    const [staff, roster] = await Promise.all([tx.get(db().collection('admins').doc(identity.uid)), tx.get(ref.collection('roster').doc(identity.uid))]);
    const kind = edition.rules && participantKind(identity.email, identity.verified, staff.exists, edition.rules);
    const teamId = roster.get('teamId');
    need(kind && roster.get('active') === true && typeof teamId === 'string', 'NOT_ON_TEAM', 'You do not have an active team in this edition.', 403);
    const teamRef = ref.collection('teams').doc(teamId);
    const team = (await tx.get(teamRef)).data() as Team | undefined;
    need(team?.status === 'active' && team.members.some(member => member.uid === identity.uid && member.kind === kind), 'NOT_ON_TEAM', 'You do not have an active team in this edition.', 403);
    return { teamId, teamRef, team, leader: team.leaderUid === identity.uid };
}
export function writeTeam(tx: Transaction, ref: DocumentReference, target: DocumentReference, team: Team) {
    tx.set(target, team);
    tx.set(ref.collection('liveStandings').doc(target.id), {
        label: team.label, hackopolyTeamId: team.hackopolyTeamId ?? null, name: team.name, domainId: team.domainId, status: team.status,
        starting: team.initialWallet, remaining: team.wallet, rawBoard: team.board,
        statement: team.auction?.title ?? null, expenditure: team.auction?.paid ?? null, method: team.auction?.method ?? null, auditRef: team.auction?.auditRef ?? null,
        multiplier: team.auction?.multiplier ?? null,
    }, { merge: true });
    tx.set(ref.collection('teamViews').doc(target.id), { version: team.revision, wallet: team.wallet, board: team.board, domainId: team.domainId, status: team.status });
}
async function rosterProfiles(uids: readonly (string | null)[]) {
    const refs = [...new Set(uids)].flatMap(uid => uid && id.safeParse(uid).success ? [db().collection('users').doc(uid)] : []);
    const profiles = new Map<string, FirebaseFirestore.DocumentData>();
    // Bound each batch even for unusually large or historical registration pages.
    for (let i = 0; i < refs.length; i += 250) {
        const docs = await db().getAll(...refs.slice(i, i + 250), { fieldMask: ['displayName', 'email', 'rollNo', 'class', 'section'] });
        for (const doc of docs) if (doc.exists) profiles.set(doc.id, doc.data()!);
    }
    return profiles;
}

export async function teamsPost(request: Request) {
    return response(async () => {
        const context = await organiser(request, 'teams');
        const data = teamInput.parse(await request.json());
        const ref = editions().doc(data.editionId);
        const canRead = data.action === 'directory' || (data.action === 'list' && !data.contacts);
        await scoped(context, ref, canRead ? 'view' : 'manage');
        const edition = await getEdition(ref);
        if (data.action === 'directory') {
            const [teams, statements] = await Promise.all([
                ref.collection('teams').where('status', '==', 'active').select('name', 'label', 'leaderUid', 'members', 'domainId', 'hackopolyTeamId').limit(MAX_TEAMS).get(),
                data.statements ? ref.collection('statements').select('code', 'title', 'domainId', 'published', 'archived', 'finalPrice').limit(MAX_STATEMENTS).get() : null,
            ]);
            return { teams: teams.docs.map(row => ({ id: row.id, name: asText(row.get('name')) ?? 'Unnamed team', label: asText(row.get('label')) ?? '',
                captain: asText((row.get('members') as Member[] | undefined)?.find(member => member.uid === row.get('leaderUid'))?.name),
                domainId: asText(row.get('domainId')), hackopolyTeamId: asText(row.get('hackopolyTeamId')) })),
            statements: statements?.docs.map(row => ({ id: row.id, title: asText(row.get('title')) ?? 'Untitled statement', code: asText(row.get('code')) ?? '',
                domainId: asText(row.get('domainId')), published: row.get('published') === true, archived: row.get('archived') === true, priced: row.get('finalPrice') != null })) ?? [] } satisfies Directory;
        }
        if (data.action === 'list') {
            const page = await list(ref, 'teams', data);
            if (!data.contacts) return page;
            const rows = page.rows as unknown as (Team & { id: string })[];
            const uids = [...new Set(rows.flatMap(row => (row.members ?? []).map(member => member.uid)))];
            const profiles = await rosterProfiles(uids);
            // Invited external accounts can exist without a student profile.
            const missing = uids.filter(uid => id.safeParse(uid).success && !asText(profiles.get(uid)?.email));
            const emails = new Map<string, string>();
            for (let i = 0; i < missing.length; i += 100) {
                const result = await getAdminAuth().getUsers(missing.slice(i, i + 100).map(uid => ({ uid }))).catch(() => null);
                for (const account of result?.users ?? []) if (account.email) emails.set(account.uid, account.email);
            }
            return { ...page, rows: rows.map(row => ({ ...row, members: (row.members ?? []).map(member => ({ ...member, email: asText(profiles.get(member.uid)?.email) ?? emails.get(member.uid) ?? null })) })) };
        }
        if (data.action === 'backfillIds') return db().runTransaction(async tx => {
            const snapshot = await tx.get(ref);
            need(edition.eventId && snapshot.get('eventId') === edition.eventId, 'WRONG_STAGE', 'This edition has no linked registration event.');
            need(!snapshot.get('operationId'), 'BUSY', 'Wait for the edition operation to finish before assigning team IDs.', 503);
            const query = db().collection('registrations').where('eventId', '==', edition.eventId).orderBy('__name__');
            const docs = (await tx.get((data.cursor ? query.startAfter(data.cursor) : query).limit(101))).docs;
            const page = docs.slice(0, 100);
            const eligible = page.filter(row => approvedRegistration(row.data()) && !visibleTeamId(row.data()));
            const linked = await linkedIdentityDocs(tx, ref, eligible.map(row => row.id));
            const ids = teamIdAllocator(tx, ref, snapshot.data()!);
            for (const row of eligible) {
                const result = ids.update(row.data(), {});
                tx.update(row.ref, result);
                for (const target of linked.get(row.id) ?? []) tx.update(target, { hackopolyTeamId: result.hackopolyTeamId });
            }
            ids.commit();
            if ([...linked.values()].some(targets => targets.length)) tx.update(ref, { historicalTeamIdsBackfilled: true });
            if (eligible.length) audit(tx, ref, context.uid, 'team.ids.backfill', ref.id, page.at(-1)!.id, null, { assigned: eligible.length });
            return { assigned: eligible.length, next: docs.length > 100 ? page.at(-1)?.id ?? null : null };
        });
        if (data.action === 'registrations' || data.action === 'preview') {
            need(edition.eventId, 'WRONG_STAGE', 'This edition has no linked registration event.');
            const event = (await db().collection('events').doc(edition.eventId).get()).data();
            if (data.action === 'preview') need(edition.stage === 'setup' && event && isPublished(event) && registrationPhase(event) === 'closed' && edition.rules,
                'WRONG_STAGE', 'Close linked registration during setup before importing teams.');
            let query = db().collection('registrations').where('eventId', '==', edition.eventId).orderBy('__name__');
            if (data.action === 'registrations' && data.shortId) query = query.where('hackopolyTeamId', '==', data.shortId);
            const rows = (await (data.cursor ? query.startAfter(data.cursor) : query).limit(data.limit + 1).get()).docs;
            const page = rows.slice(0, data.limit);
            const [profiles, mappings] = await Promise.all([
                rosterProfiles(page.flatMap(row => registrationRoster(row.data()).members.map(member => member.uid))),
                page.length ? db().getAll(...page.map(row => ref.collection('registrations').doc(row.id))) : [],
            ]);
            const linkedRefs = [...new Set(mappings.map(row => row.get('teamId')).filter((uid): uid is string => id.safeParse(uid).success))];
            const linked = new Map(linkedRefs.length ? (await db().getAll(...linkedRefs.map(uid => ref.collection('teams').doc(uid)), { fieldMask: ['domainId', 'status'] })).map(doc => [doc.id, doc.data()] as const) : []);
            return { rows: page.map((row, index) => {
                const registration = row.data();
                const roster = registrationRoster(registration, profiles);
                const candidate = edition.rules && validRegistration(registration, edition.eventId!, edition.rules);
                const mapped = mappings[index];
                const team = linked.get(mapped.get('teamId'));
                const min = event?.minTeamSize ?? edition.rules?.teamMinSize ?? null;
                const max = event?.maxTeamSize ?? edition.rules?.teamMaxSize ?? null;
                const importStatus = !candidate ? 'ineligible' : !mapped.exists ? 'new' : team?.status !== 'active' ? 'unavailable' : mapped.get('fingerprint') === digest(candidate) ? 'imported' : 'changed';
                const issues = rosterIssues(roster.memberCount, min, max, roster.members.some(member => member.captain && Boolean(member.uid)), roster.inconsistent);
                if (!asText(registration.teamName)) issues.push('Team name not recorded');
                if (mapped.exists && team?.status !== 'active') issues.push('Linked team is withdrawn or missing');
                if (mapped.exists && (!candidate || importStatus === 'changed')) issues.push('Registration no longer matches the imported roster');
                const registeredAt = registration.registeredAt;
                return { id: row.id, hackopolyTeamId: visibleTeamId(registration), teamName: asText(registration.teamName), members: roster.members, memberCount: roster.memberCount, min, max, issues,
                    registeredAt: typeof registeredAt?.toMillis === 'function' ? registeredAt.toMillis() : typeof registeredAt === 'number' ? registeredAt : null,
                    domainId: asText(team?.domainId) ?? asText(registration.domainId), registrationStatus: registration.status ?? null, approvalStatus: registration.approvalStatus ?? null,
                    status: data.action === 'preview' ? importStatus : registration.status ?? null, importStatus, teamId: mapped.get('teamId') ?? null };
            }), next: rows.length > data.limit ? page.at(-1)?.id ?? null : null };
        }
        need(edition.rules, 'INVALID', 'Configure edition rules first.', 400);
        const rules = edition.rules;
        if (data.action === 'lookup') {
            need(edition.status !== 'archived' && edition.stage === 'setup' && !edition.outcome, 'WRONG_STAGE', 'Account lookup is available only during setup.');
            const account = await getAdminAuth().getUserByEmail(data.email.trim().toLowerCase()).catch(() => null);
            if (!account) return { member: null };
            const [staff, profile] = await Promise.all([db().collection('admins').doc(account.uid).get(),
                account.displayName ? null : db().collection('users').doc(account.uid).get()]);
            const kind = participantKind(account.email, account.emailVerified, account.disabled || staff.exists, rules);
            return { member: kind ? { uid: account.uid, name: asText(account.displayName) ?? asText(profile?.get('displayName')) ?? 'Participant', kind, email: account.email ?? null } : null };
        }
        if (data.action === 'withdraw') return db().runTransaction(async tx => {
            await scoped(context, ref, 'manage', tx);
            const fresh = await getEdition(ref, tx);
            const op = await receipt(tx, ref, context.uid, 'team.withdraw', data.requestId, data);
            if (op.saved) return op.saved;
            writable(fresh, data.revision);
            need(fresh.stage === 'setup', 'WRONG_STAGE', 'Teams may only withdraw before release.');
            const target = ref.collection('teams').doc(data.teamId);
            const team = (await tx.get(target)).data() as Team | undefined;
            need(team?.status === 'active', 'CONFLICT', 'Choose an active team.');
            const pending = (await tx.get(ref.collection('invites').where('teamId', '==', target.id).limit(501))).docs;
            need(pending.length <= 500, 'LIMIT_REACHED', 'Resolve this team’s invitation records first.');
            const release = team.registrationId ? () => {} : await reserveSeats(tx, fresh, -1, -team.members.length);
            release();
            writeTeam(tx, ref, target, { ...team, status: 'withdrawn', revision: team.revision + 1 });
            for (const member of team.members) {
                tx.delete(ref.collection('roster').doc(member.uid));
                tx.delete(memberships(member.uid).doc(ref.id));
            }
            for (const invite of pending) if (invite.get('status') === 'pending') tx.update(invite.ref, { status: 'revoked', hash: '', updatedAt: Date.now() });
            tx.delete(ref.collection('teamNames').doc(digest(team.name.normalize('NFKC').toLowerCase())));
            tx.update(ref, { teamCount: fresh.teamCount - 1 });
            audit(tx, ref, context.uid, 'team.withdraw', target.id, data.requestId, data.reason);
            return op.save({ teamId: target.id });
        });
        const registrationRef = data.action === 'sync' || data.action === 'reconcile' ? db().collection('registrations').doc(data.registrationId) : null;
        const candidate = registrationRef ? validRegistration((await registrationRef.get()).data(), edition.eventId ?? '', rules) : data.action === 'create' || data.action === 'edit' ? { name: data.name, memberIds: data.memberIds, leaderUid: data.leaderUid } : null;
        need(candidate, 'INVALID', 'Registration is not an approved eligible team.', 400);
        need(new Set(candidate.memberIds).size === candidate.memberIds.length && candidate.memberIds.includes(candidate.leaderUid), 'INVALID', 'Choose a unique roster and a leader on that roster.', 400);
        const members = await importMembers(candidate.memberIds, rules);
        return db().runTransaction(async tx => {
            await scoped(context, ref, 'manage', tx);
            const fresh = await getEdition(ref, tx);
            const op = await receipt(tx, ref, context.uid, `team.${data.action}`, data.requestId, data);
            if (op.saved) return op.saved;
            writable(fresh, data.revision);
            need(fresh.stage === 'setup' && fresh.rules && fresh.ruleRevision === edition.ruleRevision, 'WRONG_STAGE', 'Roster work is available only during setup.');

            need(!data.domainId || fresh.rules.domains.some(domain => domain.id === data.domainId), 'WRONG_DOMAIN', 'Choose a configured domain.');
            const mapping = registrationRef ? ref.collection('registrations').doc(registrationRef.id) : null;
            let hackopolyTeamId: string | null = null;
            let existingTeamId = data.action === 'edit' ? data.teamId : null;
            if (registrationRef && mapping) {
                const [event, registration, previous] = await Promise.all([readLinked(tx, fresh), tx.get(registrationRef), tx.get(mapping)]);
                need(event && isPublished(event) && registrationPhase(event) === 'closed', 'WRONG_STAGE', 'Close linked registration before importing.');
                need(digest(validRegistration(registration.data(), fresh.eventId ?? '', fresh.rules)) === digest(candidate), 'CONFLICT', 'Registration changed. Preview again.');
                const registrationData = registration.data()!;
                hackopolyTeamId = visibleTeamId(registrationData);
                if (previous.exists && data.action === 'reconcile') existingTeamId = previous.get('teamId');
                else if (previous.exists) {
                    need(previous.get('fingerprint') === digest(candidate), 'CONFLICT', 'Imported registration changed. Resolve the roster conflict explicitly.');
                    const mappedTeam = (await tx.get(ref.collection('teams').doc(previous.get('teamId')))).data();
                    need(mappedTeam?.status === 'active', 'CONFLICT', 'This imported team was withdrawn. Resolve the linked event registration before continuing.');
                    return op.save({ teamId: previous.get('teamId'), alreadyImported: true, hackopolyTeamId });
                }
            }
            need(data.action !== 'reconcile' || existingTeamId, 'CONFLICT', 'Import this registration first.');
            need(members.length >= fresh.rules.teamMinSize && members.length <= fresh.rules.teamMaxSize, 'INVALID', 'The roster does not match team-size rules.', 400);
            const name = text(100).parse(candidate.name);
            const nameRef = ref.collection('teamNames').doc(digest(name.normalize('NFKC').toLowerCase()));
            const roster = members.map(member => ref.collection('roster').doc(member.uid));
            const target = existingTeamId ? ref.collection('teams').doc(existingTeamId) : ref.collection('teams').doc();
            const previous = existingTeamId ? (await tx.get(target)).data() as Team | undefined : undefined;
            need(!existingTeamId || (previous?.status === 'active' && (data.action !== 'edit' || !previous.registrationId)), 'CONFLICT', 'Use reconciliation for an imported team; only active manual teams can be edited directly.');
            const snapshots = await tx.getAll(nameRef, ...roster, ...members.map(member => db().collection('admins').doc(member.uid)));
            need(snapshots.every((snap, i) => !snap.exists || (i <= members.length && snap.get('teamId') === target.id)), 'CONFLICT', 'The team name or member is already in use, or a member is an admin.');
            need(existingTeamId || fresh.teamCount < Math.min(fresh.rules.maxTeams ?? MAX_TEAMS, MAX_TEAMS), 'LIMIT_REACHED', 'Edition team capacity has been reached.');
            if (previous && data.action === 'reconcile') {
                const mapped = await tx.get(mapping!);
                const registeredIds = new Set<string>(mapped.get('memberIds') ?? []);
                need(previous.members.every(member => registeredIds.has(member.uid)), 'CONFLICT', 'Resolve invited members before reconciling this registration.');
            }
            const pending = previous ? (await tx.get(ref.collection('invites').where('teamId', '==', target.id).limit(501))).docs : [];
            need(pending.length <= 500 && members.length + pending.filter(doc => doc.get('status') === 'pending' && doc.get('expiresAt') > Date.now()).length <= fresh.rules.teamMaxSize,
                'LIMIT_REACHED', 'Resolve pending member invitations before changing this roster.');
            const oldMemberIds = new Set(previous?.members.map(member => member.uid));
            const reserve = data.action === 'create' || data.action === 'edit' ? await reserveSeats(tx, fresh, previous ? 0 : 1,
                members.length - (previous?.members.length ?? 0), candidate.memberIds.filter(uid => !oldMemberIds.has(uid))) : () => {};
            const now = Date.now();
            const team: Team = { label: previous?.label ?? `HKP${fresh.code.replaceAll('-', '')}-${String(fresh.nextTeamNo).padStart(3, '0')}`,
                name, hackopolyTeamId: registrationRef ? hackopolyTeamId : previous?.hackopolyTeamId ?? null, domainId: data.domainId, leaderUid: candidate.leaderUid, members, status: 'active', registrationId: registrationRef?.id ?? null,
                wallet: 0, board: 0, initialWallet: null, initialBoard: null, interestIds: [], purchaseCount: 0, attacksUsed: 0, timesChallenged: 0,
                surrendered: false, pendingBattle: null, revision: previous ? previous.revision + 1 : 0, createdAt: previous?.createdAt ?? now };
            reserve();
            writeTeam(tx, ref, target, team);
            for (const entry of roster) {
                if (oldMemberIds.has(entry.id)) continue;
                tx.create(entry, { teamId: target.id, active: true, createdAt: now });
                indexMember(tx, ref, entry.id, target.id);
            }
            if (previous) {
                for (const uid of oldMemberIds) if (!candidate.memberIds.includes(uid)) {
                    tx.delete(ref.collection('roster').doc(uid));
                    tx.delete(memberships(uid).doc(ref.id));
                }
                const oldName = ref.collection('teamNames').doc(digest(previous.name.normalize('NFKC').toLowerCase()));
                if (oldName.id !== nameRef.id) tx.delete(oldName);
            }
            tx.set(nameRef, { teamId: target.id });
            if (registrationRef && mapping) tx.set(mapping, { teamId: target.id, registrationId: registrationRef.id, memberIds: candidate.memberIds, fingerprint: digest(candidate), createdAt: now });
            if (!existingTeamId) tx.update(ref, { nextTeamNo: fresh.nextTeamNo + 1, teamCount: fresh.teamCount + 1 });
            audit(tx, ref, context.uid, `team.${data.action}`, target.id, data.requestId, 'reason' in data ? data.reason : null);
            return op.save({ teamId: target.id, label: team.label, hackopolyTeamId: team.hackopolyTeamId });
        });
    });
}

export async function domainPost(request: Request) {
    return response(async () => {
        const identity = await actor(request, 'domain');
        const data = z.strictObject({ editionId: id, domainId: id, requestId: editInput.requestId, teamRevision: editInput.revision }).parse(await request.json());
        const ref = editions().doc(data.editionId);
        return db().runTransaction(async tx => {
            const edition = await getEdition(ref, tx);
            const { teamId, teamRef, team, leader } = await requireParticipant(tx, ref, edition, identity);
            need(leader, 'NOT_LEADER', 'Only the team leader can set the domain.', 403);
            const op = await receipt(tx, ref, teamId, 'domain', data.requestId, data);
            if (op.saved) return op.saved;
            await currentEdition(ref, edition, tx);
            writable(edition);
            need(edition.stage === 'setup' && edition.rules?.domains.some(domain => domain.id === data.domainId), 'WRONG_STAGE', 'Choose a configured domain during setup.');
            need(team.revision === data.teamRevision, 'CONFLICT', 'The team changed. Refresh and try again.');
            writeTeam(tx, ref, teamRef, { ...team, domainId: data.domainId, revision: team.revision + 1 });
            return op.save({ domainId: data.domainId });
        });
    });
}
