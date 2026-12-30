import { type Event } from '@/types';
import { publicRead } from '@/lib/publicRead';
import { isPublished } from '@/lib/registrationCapacity';
import { code, decodeEdition, type Edition } from './model.ts';
import { bannerState, type LinkedEvent, type RegistrationRow } from './logic.ts';
import { codes, current, db, editions } from './server.ts';
import { registrationDigest } from './editions.ts';

const readActive = publicRead(async () => {
    // Coalesce concurrent reads only. No stored result needs invalidation when
    // another instance edits capacity, registration or the edition pointer.
    return db().runTransaction(async tx => {
        const pointer = (await tx.get(current())).get('editionId');
        if (typeof pointer !== 'string') return null;
        const edition = decodeEdition((await tx.get(editions().doc(pointer))).data());
        if (!edition || !edition.eventId || edition.rehearsal || edition.status !== 'published' || edition.outcome) return null;
        const event = (await tx.get(db().collection('events').doc(edition.eventId))).data();
        if (!event || !isPublished(event)) return null;
        let rows: RegistrationRow[] | null = null;
        if (edition.stage === 'setup' && (event.maxTeams || event.maxParticipants)) {
            const capacity = await tx.get(db().collection('registrations').where('eventId', '==', edition.eventId)
                .select('status', 'teamName', 'participantIds').limit(2001));
            if (capacity.size <= 2000) rows = capacity.docs.map(row => row.data() as RegistrationRow);
        }
        return { edition, event: event as LinkedEvent, rows, approved: edition.registrationApproval?.digest === registrationDigest(edition, event) };
    }, { readOnly: true });
});
function activeBanner(data: Awaited<ReturnType<typeof readActive>>) {
    if (!data) return null;
    const banner = bannerState(data.edition, data.event, Date.now(), data.rows);
    if (banner?.state === 'open' && !data.approved) return { ...banner, state: 'check' as const };
    return banner;
}

export async function homepageBanner() { return activeBanner(await readActive()); }

function publicFormat(edition: Edition) {
    const rules = edition.rules;
    return rules ? { min: rules.teamMinSize, max: rules.teamMaxSize, maxTeams: rules.maxTeams, liveAuction: Boolean(rules.liveAuction),
        externalInvites: rules.allowExternal && rules.invitesEnabled, domains: rules.domains.map(({ name, description }) => ({ name, description })) } : null;
}
const publicRecap = (edition: Edition) => edition.recapPublishedAt || (edition.status === 'archived' && !edition.eventId?.startsWith('hackopoly-')) ? edition.archiveSummary : '';

export async function publicEdition(raw: string) {
    const parsed = code.safeParse(raw);
    if (!parsed.success) return null;
    const lookup = (await codes().doc(parsed.data).get()).get('editionId');
    if (typeof lookup !== 'string') return null;
    const edition = decodeEdition((await editions().doc(lookup).get()).data());
    if (!edition || edition.rehearsal || edition.status === 'draft') return null;
    const historical = edition.stage === 'completed' || edition.status === 'archived' || edition.outcome === 'cancelled';
    return { code: edition.code, name: edition.name, venue: edition.venue, startsAt: edition.startsAt, endsAt: edition.endsAt,
        timezone: edition.timezone, format: publicFormat(edition), stage: historical ? null : edition.stage, historical,
        cancelled: edition.outcome === 'cancelled', about: historical ? publicRecap(edition) : edition.about };
}
export async function registrationEvent(code: string): Promise<Event | null> {
    const data = await readActive();
    if (!data?.edition.eventId || data.edition.code !== code || data.edition.stage !== 'setup') return null;
    const { event } = data;
    const raw = event as unknown as Event;
    return { id: data.edition.eventId, title: raw.title, description: raw.description, fullDescription: '', details: [], isFeedbackOpen: false, date: raw.date, time: raw.time, venue: raw.venue,
        image: raw.image ?? '', status: raw.status, eventType: raw.eventType, publication: raw.publication, startsAt: raw.startsAt, endsAt: raw.endsAt,
        registrationOpensAt: raw.registrationOpensAt, registrationClosesAt: raw.registrationClosesAt, registrationStatus: data.approved ? raw.registrationStatus : 'closed',
        minTeamSize: raw.minTeamSize, maxTeamSize: raw.maxTeamSize, maxTeams: raw.maxTeams, requireApproval: raw.requireApproval, requireVerified: raw.requireVerified };
}

export async function publicDiscovery() {
    const [active, archive, completed] = await Promise.all([readActive(), editions().where('status', '==', 'archived').limit(100).get(), editions().where('stage', '==', 'completed').limit(100).get()]);
    const previous = new Map([...archive.docs, ...completed.docs].map(doc => [doc.id, decodeEdition(doc.data())]));
    return { active: active && active.edition.stage !== 'completed' ? { code: active.edition.code, name: active.edition.name, venue: active.edition.venue, startsAt: active.edition.startsAt, endsAt: active.edition.endsAt, timezone: active.edition.timezone, stage: active.edition.stage, format: publicFormat(active.edition), opensAt: active.event.registrationOpensAt ?? null, closesAt: active.event.registrationClosesAt ?? null, banner: activeBanner(active) } : null,
        archive: [...previous.values()].flatMap(edition => edition && !edition.rehearsal && edition.status !== 'draft' ? [{ code: edition.code, name: edition.name, startsAt: edition.startsAt, timezone: edition.timezone, cancelled: edition.outcome === 'cancelled', hasResults: Boolean(edition.publishedResultRevision), highlights: publicRecap(edition) }] : []).sort((a,b) => (b.startsAt ?? 0) - (a.startsAt ?? 0)) };
}
