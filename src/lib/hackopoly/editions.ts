import { z } from 'zod';
import { FieldValue, type Transaction, type DocumentReference } from 'firebase-admin/firestore';
import { registrationPhase } from '@/lib/registrationCapacity';
import { type ServerAuthContext } from '@/lib/serverAuthz';
import { inviteRecipient, memberships } from './membershipIndex.ts';
import { purgeEventRecords } from '@/lib/pastEventDeletion';
import { capabilities, code, decodeEdition, detailsSchema, id, integer, requestId, text, type Details, type Edition } from './model.ts';
import { access, audit, changeEdition, codes, current, db, digest, editions, events, getEdition, list, MAX_STATEMENTS, need, organiser, pageInput, receipt, requireHackopoly, response, scoped, writable } from './server.ts';

const empty: Details = { name: 'Hackopoly', timezone: 'Asia/Kolkata', startsAt: null, endsAt: null, venue: '', about: '', archiveSummary: '', rules: null };
const base = { editionId: id, requestId, revision: integer(0, Number.MAX_SAFE_INTEGER) };
const schedule = z.strictObject({ opensAt: integer(1, 8640000000000000), closesAt: integer(1, 8640000000000000), requireApproval: z.boolean() }).refine(v => v.opensAt < v.closesAt, 'Registration must close after opening.');
function validateSchedule(details: Details, timing?: z.infer<typeof schedule>) {
    need(!details.startsAt || !details.endsAt || details.endsAt > details.startsAt, 'INVALID', 'The event must end after it starts.', 400);
    need(!timing || !details.startsAt || timing.closesAt <= details.startsAt, 'INVALID', 'Registration must close before the event starts.', 400);
}
function eventFields(edition: Details & { code: string }, timing?: z.infer<typeof schedule>) {
    const format = (options: Intl.DateTimeFormatOptions) => edition.startsAt ? new Intl.DateTimeFormat('en-IN', { ...options, timeZone: 'Asia/Kolkata' }).format(edition.startsAt) : '';
    return { hackopolyCode: edition.code, title: edition.name, description: edition.about, venue: edition.venue, startsAt: edition.startsAt, endsAt: edition.endsAt,
        date: format({ dateStyle: 'long' }), time: edition.startsAt ? `${format({ timeStyle: 'short' })} IST` : '', eventType: 'hackathon', requireVerified: true,
        hackopolyCollegeDomains: edition.rules?.collegeDomains ?? [],
        minTeamSize: edition.rules?.teamMinSize ?? 2, maxTeamSize: edition.rules?.teamMaxSize ?? 4, maxTeams: edition.rules?.maxTeams ?? null,
        ...(timing ? { registrationOpensAt: timing.opensAt, registrationClosesAt: timing.closesAt, requireApproval: timing.requireApproval, registrationStatus: 'open' } : {}) };
}
const input = z.discriminatedUnion('action', [
    z.strictObject({ action: z.literal('list'), ...pageInput }),
    z.strictObject({ action: z.literal('get'), editionId: id, registrationStats: z.boolean().optional(), auctionProgress: z.boolean().optional() }),
    z.strictObject({ action: z.literal('create'), code, name: text(120), rehearsal: z.boolean(), sourceId: id.optional(), requestId, details: detailsSchema.optional(), schedule: schedule.optional() }),
    z.strictObject({ action: z.literal('update'), ...base, details: detailsSchema, eventId: id.nullable().optional(), schedule: schedule.optional() }),
    z.strictObject({ action: z.enum(['approveRegistration', 'approveRules', 'publish', 'unpublish', 'archive', 'closeRegistration', 'reopenRegistration']), ...base, confirmed: z.literal(true) }),
    z.strictObject({ action: z.literal('cancel'), ...base, reason: text(500), confirmed: z.literal(true) }),
    z.strictObject({ action: z.literal('publishRecap'), ...base, archiveSummary: z.string().trim().max(15000), confirmed: z.literal(true) }),
    z.strictObject({ action: z.enum(['deleteRehearsal', 'deleteDraft', 'purgeArchive']), ...base, confirmed: z.literal(true) }),
]);
export function registrationDigest(edition: Edition, event: Record<string, unknown> | undefined) {
    const fields = ['publishAt', 'startsAt', 'endsAt', 'registrationOpensAt', 'registrationClosesAt', 'maxTeams', 'maxParticipants', 'minTeamSize', 'maxTeamSize', 'requireApproval', 'requireVerified', 'eligibleClasses', 'venue', 'date'];
    return digest([edition.name, edition.startsAt, edition.endsAt, edition.timezone, edition.venue, edition.about, edition.eventId,
        edition.rules && { min: edition.rules.teamMinSize, max: edition.rules.teamMaxSize, cap: edition.rules.maxTeams,
            external: edition.rules.allowExternal, invites: edition.rules.invitesEnabled, domains: edition.rules.collegeDomains },
        fields.map(key => event?.[key] ?? null)]);
}
export async function readLinked(tx: Transaction, edition: Edition) {
    if (!edition.eventId) return undefined;
    const [live, draft] = await tx.getAll(db().collection('events').doc(edition.eventId), db().collection('event_drafts').doc(edition.eventId));
    return live.data() ?? draft.data();
}
export function registrationBlockers(edition: Edition, event?: Record<string, unknown>) {
    if (edition.rehearsal) return [];
    const blockers: string[] = [];
    if (!edition.startsAt || !edition.endsAt || !edition.venue || !edition.about) blockers.push('Set the edition dates, venue and public information.');
    if (!edition.rules) blockers.push('Set participant eligibility and team size/capacity.');
    if (!edition.eventId || !event) blockers.push('Link an existing ReLU event.');
    else {
        if (Number(event.maxTeamSize) < 2 || !event.maxTeamSize) blockers.push('The linked event must use team registration.');
        if (edition.rules && (event.minTeamSize !== edition.rules.teamMinSize || event.maxTeamSize !== edition.rules.teamMaxSize || (event.maxTeams || null) !== edition.rules.maxTeams)) blockers.push('Match team size and team capacity to the linked event.');
        if (typeof event.registrationClosesAt !== 'number') blockers.push('Set the registration deadline.');
        if (event.hackopolyCode && (typeof event.registrationOpensAt !== 'number' || Number(event.registrationClosesAt) <= event.registrationOpensAt || Number(event.registrationClosesAt) > Number(edition.startsAt))) blockers.push('Registration must open and close before the edition starts.');
    }
    return blockers;
}
async function listEditions(context: ServerAuthContext, data: { cursor?: string; limit: number }) {
    const query = editions().orderBy('__name__');
    const rows = (await (data.cursor ? query.startAfter(data.cursor) : query).limit(data.limit + 1).get()).docs;
    const selected = rows.slice(0, data.limit);
    return { rows: selected.flatMap(doc => {
        const edition = decodeEdition(doc.data());
        return edition ? [{ id: doc.id, code: edition.code,
            name: edition.name, status: edition.status, stage: edition.stage, startsAt: edition.startsAt, rehearsal: edition.rehearsal, outcome: edition.outcome }] : [];
    }), next: rows.length > data.limit ? selected.at(-1)?.id ?? null : null, isCTO: context.isCTO };
}
export async function editionsPost(request: Request) {
    let operation = 'editions:parse';
    return response(async () => {
        const data = input.parse(await request.json());
        operation = `editions:${data.action}:authorize`;
        const context = await organiser(request, data.action === 'list' || data.action === 'get' ? 'editions:read' : 'editions');
        operation = `editions:${data.action}`;
        if (data.action === 'list') return listEditions(context, data);
        if (data.action !== 'get') requireHackopoly(context, 'manage');
        if (data.action === 'create') {
            if (data.details) validateSchedule(data.details, data.schedule);
            const ref = editions().doc();
            return db().runTransaction(async tx => {
                const key = codes().doc(data.code);
                const existing = (await tx.get(key)).data();
                if (existing) {
                    need(existing.actorUid === context.uid && existing.requestId === data.requestId && existing.hash === digest(data), 'CONFLICT', 'Edition code already reserved.');
                    return { editionId: existing.editionId };
                }
                const source = data.sourceId ? editions().doc(data.sourceId) : null;
                const old = source ? await getEdition(source, tx) : null;
                const statements = source ? (await tx.get(source.collection('statements').limit(MAX_STATEMENTS + 1))).docs : [];
                need(statements.length <= MAX_STATEMENTS, 'LIMIT_REACHED', 'The source catalogue is too large to copy.');
                const now = Date.now();
                const eventId = data.rehearsal ? null : `hackopoly-${ref.id}`;
                const edition: Edition = { ...empty, ...data.details, ...(old ? { about: data.details?.about || old.about, rules: old.rules ? { ...old.rules, invitesEnabled: false } : data.details?.rules ?? null } : {}),
                    archiveSummary: '', name: data.name, schemaVersion: 1, code: data.code, rehearsal: data.rehearsal, status: 'draft', eventId,
                    revision: 0, ruleRevision: 0, stage: 'setup', createdAt: now, updatedAt: now, outcome: null, cancelledAt: null,
                    cancellationReason: null, stageEndsAt: null, pausedRemainingMs: null, priceVersion: 0, pricesFinalisedAt: null,
                    purchasesClosed: false, operationId: null, frozenRevision: null, publishedResultRevision: null, nextTeamNo: 1, nextHackopolyTeamNo: 1, teamCount: 0,
                    registrationApproval: null, approval: null };
                tx.create(ref, edition);
                if (eventId) {
                    tx.create(events().doc(eventId), { editionId: ref.id });
                    tx.create(db().collection('event_drafts').doc(eventId), { ...eventFields(edition, data.schedule), publication: 'draft', status: 'upcoming', createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
                }
                tx.create(key, { editionId: ref.id, actorUid: context.uid, requestId: data.requestId, hash: digest(data) });
                for (const document of statements) {
                    const { code, domainId, title, summary, body, basePrice, auctionSlots } = document.data();
                    const statement = ref.collection('statements').doc();
                    tx.create(statement, { code, domainId, title, summary, body, basePrice, auctionSlots: auctionSlots ?? null, published: false, archived: false,
                        sold: 0, finalPrice: null, priceVersion: null, createdAt: now, updatedAt: now });
                    tx.create(ref.collection('statementCodes').doc(code), { statementId: statement.id });
                }
                audit(tx, ref, context.uid, 'edition.create', ref.id, data.requestId, null, { sourceId: data.sourceId ?? null, rehearsal: data.rehearsal });
                return { editionId: ref.id };
            });
        }
        const ref = editions().doc(data.editionId);
        if (data.action === 'purgeArchive') {
            need(context.isCTO, 'FORBIDDEN', 'Only the CTO may permanently delete an archived edition.', 403);
            const deletion = db().collection('audit_logs').doc(`hackopoly-archive-delete-${ref.id}`);
            const edition = await db().runTransaction(async tx => {
                const [root, prior, pointer] = await tx.getAll(ref, deletion, current());
                if (!root.exists && prior.exists) return null;
                const edition = decodeEdition(root.data());
                need(edition, 'NO_EDITION', 'Edition not found.', 404);
                if (edition.operationId === 'archive-purge') return edition;
                need(edition.status === 'archived' && !edition.operationId && edition.revision === data.revision, 'CONFLICT', 'Refresh and archive the edition before permanently deleting it.');
                if (edition.eventId) {
                    const [live, draft, owner] = await tx.getAll(db().collection('events').doc(edition.eventId), db().collection('event_drafts').doc(edition.eventId), events().doc(edition.eventId));
                    need((!owner.exists || owner.get('editionId') === ref.id) && [live, draft].every(row => !row.exists || row.get('hackopolyCode') === edition.code || owner.get('editionId') === ref.id && !row.get('hackopolyCode') && row.get('status') === 'past'), 'CONFLICT', 'The linked event is not exclusively owned by this archived edition.');
                    for (const row of [live, draft]) if (row.exists) tx.update(row.ref, { deleting: true, publication: 'draft', registrationStatus: 'closed', attendanceStatus: 'ended', isFeedbackOpen: false });
                }
                if (pointer.get('editionId') === ref.id) tx.delete(current());
                tx.update(ref, { status: 'draft', operationId: 'archive-purge', revision: FieldValue.increment(1) });
                return edition;
            });
            if (!edition) return { deleted: true };
            for (const [collection, index] of [['roster', memberships], ['grants', access], ['invites', inviteRecipient]] as const) {
                for (;;) {
                    const page = await ref.collection(collection).limit(100).get();
                    if (page.empty) break;
                    const batch = db().batch();
                    for (const row of page.docs) batch.delete(index(row.id).doc(ref.id));
                    await batch.commit();
                    for (const row of page.docs) await db().recursiveDelete(row.ref);
                }
            }
            for (const child of await ref.listCollections()) await db().recursiveDelete(child);
            const linkedRefs: DocumentReference[] = [];
            if (edition.eventId) {
                await purgeEventRecords(db(), edition.eventId);
                for (const name of ['events', 'event_drafts']) {
                    const linked = db().collection(name).doc(edition.eventId);
                    for (const child of await linked.listCollections()) await db().recursiveDelete(child);
                    linkedRefs.push(linked);
                }
                linkedRefs.push(events().doc(edition.eventId));
            }
            await db().runTransaction(async tx => {
                if (!(await tx.get(ref)).exists) return;
                for (const linked of linkedRefs) tx.delete(linked);
                tx.delete(ref);
                tx.delete(codes().doc(edition.code));
                tx.set(deletion, { action: 'hackopoly.archive.permanentDelete', actorUid: context.uid, editionId: ref.id, timestamp: FieldValue.serverTimestamp() });
            });
            return { deleted: true };
        }
        if (data.action === 'deleteRehearsal' || data.action === 'deleteDraft') {
            const tombstone = db().collection('hackopoly_rehearsal_deletions').doc(ref.id);
            const state = await db().runTransaction(async tx => {
                const prior = (await tx.get(tombstone)).data();
                if (prior) return prior.status as string;
                const edition = await getEdition(ref, tx);
                const [live, draft, owner] = edition.eventId ? await tx.getAll(
                    db().collection('events').doc(edition.eventId), db().collection('event_drafts').doc(edition.eventId), events().doc(edition.eventId),
                ) : [];
                const registered = edition.eventId ? await tx.get(db().collection('registrations').where('eventId', '==', edition.eventId).limit(1)) : null;
                const ownedEvent = (live?.exists || draft?.exists) && (!owner?.exists || owner.get('editionId') === ref.id) &&
                    [live, draft].every(row => !row?.exists || row.get('hackopolyCode') === edition.code);
                need(data.action === 'deleteRehearsal' ? edition.rehearsal && !edition.eventId : !edition.rehearsal && edition.status === 'draft' && edition.stage === 'setup' && !edition.outcome && ownedEvent && registered?.empty,
                    'FORBIDDEN', 'Only private rehearsals or unused drafts can be deleted.', 403);
                if (live && draft && owner) { tx.delete(live.ref); tx.delete(draft.ref); tx.delete(owner.ref); }
                need(!edition.operationId && data.revision === edition.revision, 'CONFLICT', 'Finish the current operation and refresh before deleting.');
                tx.create(tombstone, { status: 'deleting', editionId: ref.id, code: edition.code, requestedAt: Date.now(), actorUid: context.uid });
                tx.update(ref, { status: 'draft', operationId: 'rehearsal-delete', revision: FieldValue.increment(1) });
                return 'deleting';
            });
            if (state !== 'deleted') {
                for (const [collection, index] of [['roster', memberships], ['grants', access], ['invites', inviteRecipient]] as const) {
                    let cursor: string | undefined;
                    for (;;) {
                        const base = ref.collection(collection).orderBy('__name__');
                        const rows = (await (cursor ? base.startAfter(cursor) : base).limit(100).get()).docs;
                        if (!rows.length) break;
                        const batch = db().batch();
                        for (const row of rows) batch.delete(index(row.id).doc(ref.id));
                        await batch.commit();
                        cursor = rows.at(-1)!.id;
                    }
                }
                await db().recursiveDelete(ref);
                await tombstone.update({ status: 'deleted', completedAt: Date.now() });
            }
            return { deleted: true };
        }
        if (data.action === 'get') {
            await scoped(context, ref, 'view');
            const { edition, event } = await db().runTransaction(async tx => {
                const edition = await getEdition(ref, tx);
                return { edition, event: await readLinked(tx, edition) };
            }, { readOnly: true });
            const ownedSetup = edition.stage === 'setup' && !edition.outcome && event?.hackopolyCode === edition.code && Boolean(edition.eventId);
            const unused = ownedSetup && (await db().collection('registrations').where('eventId', '==', edition.eventId).limit(1).get()).empty;
            const registrations = db().collection('registrations').where('eventId', '==', edition.eventId);
            const domains = data.auctionProgress && edition.rules?.liveAuction && edition.stage !== 'setup' ? edition.rules.domains : [];
            const [counts, rooms] = await Promise.all([
                data.registrationStats && edition.eventId && event ? Promise.all([
                    registrations.count().get(), registrations.where('status', 'in', ['registered', 'waitlisted']).where('approvalStatus', '==', 'pending').count().get(),
                ]).then(([total, pending]) => ({ total: total.data().count, pending: pending.data().count })).catch(() => null) : null,
                domains.length ? db().getAll(...domains.map(domain => ref.collection('auctionLive').doc(domain.id)), { fieldMask: ['complete', 'pass', 'cursor', 'round.pausedMs', 'round.deadline', 'round.settled'] }) : [],
            ]);
            const auction = rooms.map((room, index) => ({ id: domains[index].id, name: domains[index].name, pass: room.get('pass') ?? null,
                status: !room.exists ? 'Not started' : room.get('complete') ? 'Complete' : room.get('round.settled') ? 'Round settled' : room.get('round.pausedMs') != null ? 'Paused' : room.get('round.deadline') ? 'Bidding round' : 'Preparing' }));
            return { edition, counts, auction, canDeleteDraft: !edition.rehearsal && edition.status === 'draft' && (edition.operationId === 'rehearsal-delete' || unused),
                canUnpublish: edition.status === 'published' && edition.stage === 'setup' && (edition.rehearsal || !ownedSetup || unused),
                registration: event ? { manuallyClosed: event.registrationStatus === 'closed' && event.hackopolyNeedsApproval !== true, opensAt: event.registrationOpensAt ?? null, closesAt: event.registrationClosesAt ?? null, status: registrationPhase(event), requireApproval: event.requireApproval === true } : null, registrationBlockers: registrationBlockers(edition, event), registrationApproved: edition.registrationApproval?.digest === registrationDigest(edition, event) };
        }
        return db().runTransaction(async tx => {
            await scoped(context, ref, 'manage', tx);
            const edition = await getEdition(ref, tx);
            const op = await receipt(tx, ref, context.uid, `edition.${data.action}`, data.requestId, data);
            if (op.saved) return op.saved;
            need(data.revision === edition.revision, 'CONFLICT', 'The edition changed. Refresh and try again.');
            need(!edition.operationId && !edition.revisionPending, 'BUSY', 'Finish the running operation or correction first.', 503);
            const now = Date.now();
            let update: Partial<Edition>;
            if (data.action === 'update') {
                writable(edition);
                validateSchedule(data.details, data.schedule);
                need(edition.stage === 'setup', 'WRONG_STAGE', 'Settings are locked after release.');
                need(!edition.rehearsal || !data.eventId, 'INVALID', 'Rehearsals cannot link real events.', 400);
                need(!edition.eventId || data.eventId === undefined || edition.eventId === data.eventId, 'CONFLICT', 'A linked event cannot be replaced or reused.');
                if (data.eventId && !edition.eventId) {
                    const [link, event] = await Promise.all([tx.get(events().doc(data.eventId)), tx.get(db().collection('events').doc(data.eventId))]);
                    need(event.exists && !link.exists, 'CONFLICT', 'The event does not exist or already belongs to an edition.');
                    tx.create(events().doc(data.eventId), { editionId: ref.id });
                }
                const eventId = edition.eventId ?? data.eventId ?? null;
                const linked = edition.eventId ? await readLinked(tx, edition) : undefined;
                let registrationApproval = edition.registrationApproval;
                if (eventId && linked?.hackopolyCode === edition.code) {
                    const nextEvent = { ...linked, ...eventFields({ ...data.details, code: edition.code }, data.schedule) };
                    validateSchedule(data.details, data.schedule ?? (typeof linked.registrationOpensAt === 'number' && typeof linked.registrationClosesAt === 'number' ? {
                        opensAt: linked.registrationOpensAt, closesAt: linked.registrationClosesAt, requireApproval: linked.requireApproval === true,
                    } : undefined));
                    const limitsChanged = data.details.rules?.teamMinSize !== edition.rules?.teamMinSize || data.details.rules?.teamMaxSize !== edition.rules?.teamMaxSize || data.details.rules?.maxTeams !== edition.rules?.maxTeams || Boolean(data.schedule && data.schedule.requireApproval !== linked.requireApproval);
                    if (limitsChanged) {
                        const oldCap = edition.rules?.maxTeams ?? Infinity;
                        const newCap = data.details.rules?.maxTeams ?? Infinity;
                        const approvalChanged = (nextEvent.requireApproval === true) !== (linked.requireApproval === true);
                        const tighterSizes = Number(nextEvent.minTeamSize) > Number(linked.minTeamSize) || Number(nextEvent.maxTeamSize) < Number(linked.maxTeamSize);
                        if (approvalChanged || tighterSizes || newCap < oldCap) {
                            const entries = await tx.get(db().collection('registrations').where('eventId', '==', eventId).limit(1));
                            need(entries.empty && !linked.hackopolyReservedTeams, 'CONFLICT', 'Existing entries prevent tightening limits or changing approval policy. You can still increase capacity, widen team sizes or edit the schedule.');
                        }
                    }
                    const nextDigest = registrationDigest({ ...edition, ...data.details, eventId }, nextEvent);
                    const previouslyApproved = edition.registrationApproval?.digest === registrationDigest(edition, linked);
                    // A manager editing an already-approved live setup would also be allowed to approve it.
                    // Keep the existing manual open/closed state; the schedule still controls the effective phase.
                    registrationApproval = previouslyApproved && linked.publication === 'published' ? { at: now, by: context.uid, digest: nextDigest }
                        : edition.registrationApproval?.digest === nextDigest ? edition.registrationApproval : null;
                    const { registrationStatus: _scheduleDefault, ...fields } = eventFields({ ...data.details, code: edition.code }, data.schedule);
                    void _scheduleDefault;
                    tx.update(db().collection(linked.publication === 'draft' ? 'event_drafts' : 'events').doc(eventId), { ...fields,
                        ...(data.schedule && !linked.registrationStatus ? { registrationStatus: 'open' } : {}), updatedAt: FieldValue.serverTimestamp() });
                } else if (eventId !== edition.eventId) registrationApproval = null;
                const rulesChanged = digest(edition.rules) !== digest(data.details.rules);
                update = { ...data.details, eventId, registrationApproval, approval: rulesChanged ? null : edition.approval, ruleRevision: edition.ruleRevision + Number(rulesChanged) };
            } else if (data.action === 'closeRegistration' || data.action === 'reopenRegistration') {
                writable(edition);
                need(edition.status === 'published' && edition.stage === 'setup' && edition.eventId, 'WRONG_STAGE', 'Registration can only be closed during published setup.');
                const event = await readLinked(tx, edition);
                need(event?.hackopolyCode === edition.code, 'CONFLICT', 'Use the Events workspace to close this legacy linked event.');
                const reopening = data.action === 'reopenRegistration';
                if (reopening) {
                    need(edition.registrationApproval?.digest === registrationDigest(edition, event), 'CONFLICT', 'Approve the current registration settings first.');
                    need(typeof event.registrationClosesAt === 'number' && event.registrationClosesAt > now, 'CONFLICT', 'Set a future registration deadline before reopening.');
                }
                tx.update(db().collection('events').doc(edition.eventId), { registrationStatus: reopening ? 'open' : 'closed', hackopolyNeedsApproval: false, updatedAt: FieldValue.serverTimestamp() });
                update = {};
            } else if (data.action === 'publishRecap') {
                need(!edition.rehearsal && edition.stage === 'completed' && !!edition.publishedResultRevision && !edition.outcome, 'WRONG_STAGE', 'Publish team results before publishing a public recap.');
                update = { archiveSummary: data.archiveSummary, recapPublishedAt: now };
            } else if (data.action === 'approveRegistration' || data.action === 'approveRules') {
                writable(edition);
                need(edition.stage === 'setup', 'WRONG_STAGE', 'Approval is only available during setup.');
                if (data.action === 'approveRegistration') {
                    const event = await readLinked(tx, edition);
                    const blockers = registrationBlockers(edition, event);
                    need(!blockers.length, 'INVALID', blockers.join(' '), 400);
                    if (edition.eventId && event?.hackopolyNeedsApproval === true) tx.update(db().collection('events').doc(edition.eventId), { registrationStatus: 'open', hackopolyNeedsApproval: false });
                    update = { registrationApproval: { at: now, by: context.uid, digest: registrationDigest(edition, event) } };
                } else {
                    const statements = (await tx.get(ref.collection('statements').limit(MAX_STATEMENTS + 1))).docs;
                    need(edition.rules && statements.some(doc => doc.get('published') === true && doc.get('archived') === false), 'INVALID', 'Set the rules and publish at least one statement draft.', 400);
                    update = { approval: { at: now, by: context.uid, revision: edition.ruleRevision, digest: digest([edition.rules, statements.map(doc => doc.data())]) } };
                }
            } else {
                const pointer = edition.rehearsal ? null : await tx.get(current());
                const selected = pointer?.get('editionId') ?? null;
                const clear = () => { if (pointer && selected === ref.id) tx.set(current(), { editionId: null, revision: FieldValue.increment(1) }, { merge: true }); };
                if (data.action === 'publish') {
                    need(edition.status === 'draft' && edition.stage === 'setup' && !edition.outcome, 'WRONG_STAGE', 'Only an uncancelled setup draft can be published.');
                    need(!selected || selected === ref.id, 'CONFLICT', 'Another real edition is already published.');
                    if (!edition.rehearsal) {
                        const event = await readLinked(tx, edition);
                        const blockers = registrationBlockers(edition, event);
                        need(!blockers.length, 'INVALID', blockers.join(' '), 400);
                        need(edition.registrationApproval?.digest === registrationDigest(edition, event), 'INVALID', 'Approve the current registration settings first.', 400);
                        need(event, 'INVALID', 'The linked registration event is missing.', 400);
                        if (event.hackopolyCode === edition.code) {
                            tx.create(db().collection('events').doc(edition.eventId!), { ...event, publication: 'published' });
                            tx.delete(db().collection('event_drafts').doc(edition.eventId!));
                        }
                        tx.set(current(), { editionId: ref.id, revision: FieldValue.increment(1) }, { merge: true });
                    }
                    update = { status: 'published' };
                } else if (data.action === 'unpublish') {
                    need(edition.status === 'published' && edition.stage === 'setup' && !edition.outcome, 'WRONG_STAGE', 'Only a setup edition can return to draft.');
                    const linked = await readLinked(tx, edition);
                    if (edition.eventId && linked?.hackopolyCode === edition.code) {
                        const registrations = await tx.get(db().collection('registrations').where('eventId', '==', edition.eventId).limit(1));
                        need(registrations.empty, 'CONFLICT', 'Registration has started. Close registration instead of returning the edition to draft.');
                        tx.create(db().collection('event_drafts').doc(edition.eventId), { ...linked, publication: 'draft' });
                        tx.delete(db().collection('events').doc(edition.eventId));
                    }
                    clear(); update = { status: 'draft' };
                } else if (data.action === 'cancel') {
                    need(context.isCTO && !edition.outcome && edition.status === 'published' && edition.stage !== 'completed', 'FORBIDDEN', 'Only a published, unfinished edition can be cancelled by the CTO.', 403);
                    clear(); update = { outcome: 'cancelled', cancelledAt: now, cancellationReason: data.reason, stageEndsAt: null, pausedRemainingMs: null };
                } else {
                    need(edition.status === 'published' && (edition.stage === 'completed' || edition.outcome === 'cancelled'), 'WRONG_STAGE', 'Complete or cancel the edition before archiving.');
                    need(edition.rehearsal || edition.outcome === 'cancelled' || edition.publishedResultRevision, 'WRONG_STAGE', 'Publish team results before archiving.');
                    clear(); update = { status: 'archived', outcome: edition.outcome ?? 'normal' };
                }
            }
            if (['cancel', 'archive'].includes(data.action) && edition.eventId === `hackopoly-${ref.id}`) {
                tx.update(db().collection(edition.status === 'draft' ? 'event_drafts' : 'events').doc(edition.eventId), { status: 'past', registrationStatus: 'closed' });
            }
            const after = changeEdition(tx, ref, edition, update);
            audit(tx, ref, context.uid, `edition.${data.action}`, ref.id, data.requestId, data.action === 'cancel' ? data.reason : null,
                { from: edition.revision, to: after.revision, status: after.status });
            return op.save({ editionId: ref.id, revision: after.revision });
        });
    }, () => operation);
}
const grantInput = z.discriminatedUnion('action', [
    z.strictObject({ action: z.literal('list'), editionId: id, ...pageInput }),
    z.strictObject({ action: z.literal('set'), ...base, uid: id, capabilities: z.array(z.enum(capabilities)).max(3) }),
]);
export async function grantsPost(request: Request) {
    return response(async () => {
        const context = await organiser(request, 'grants');
        need(context.isCTO, 'FORBIDDEN', 'Only the CTO can manage edition grants.', 403);
        const data = grantInput.parse(await request.json());
        const ref = editions().doc(data.editionId);
        await getEdition(ref);
        if (data.action === 'list') return list(ref, 'grants', data);
        need(false, 'CONFLICT', 'Edition grants are read-only history. Change access in Club Roles.', 410);
    });
}

export const editInput = base;
export type EditionRef = DocumentReference;
