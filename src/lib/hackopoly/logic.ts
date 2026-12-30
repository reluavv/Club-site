import { countActiveParticipants, isPublished, registrationPhase, type EventPolicy, type RegistrationCapacityLike } from '../registrationCapacity.ts';
import { stages, type Edition, type Rules, type Stage } from './model.ts';

export const editionPath = (code: string) => `/hackopoly/editions/${encodeURIComponent(code)}`;
export function price(base: number, count: number, rules: Rules) {
    if (rules.pricingRuleId !== 'linear-interest' || rules.pricingRuleVersion !== 1) throw new Error('Unsupported pricing version');
    return Math.min(rules.priceCap, base + rules.priceStep * Math.max(0, count - rules.priceFreeTeams));
}
export function windowState(edition: Pick<Edition, 'stage' | 'pausedRemainingMs' | 'stageEndsAt' | 'purchasesClosed'>, stage: 'interest' | 'purchase', now: number) {
    if (edition.stage !== stage) return 'WRONG_STAGE';
    if (edition.pausedRemainingMs !== null) return 'PAUSED';
    if ((stage === 'purchase' && edition.purchasesClosed) || edition.stageEndsAt === null || now >= edition.stageEndsAt) return 'WINDOW_CLOSED';
    return 'open';
}
export function nextStage(from: Stage, to: Stage) {
    return stages.indexOf(to) === stages.indexOf(from) + 1;
}
export function participantKind(email: string | undefined, verified: boolean, disabledOrAdmin: boolean, rules: Pick<Rules, 'allowExternal' | 'collegeDomains'>) {
    if (!verified || disabledOrAdmin || !email) return null;
    const domain = email.trim().toLowerCase().split('@').at(-1);
    if (domain && rules.collegeDomains.includes(domain)) return 'student';
    return rules.allowExternal ? 'external' : null;
}
export function rank<T extends { points: number }>(rows: readonly T[]) {
    let position = 0;
    return [...rows].sort((a, b) => b.points - a.points).map((row, i, ordered) => {
        if (!i || ordered[i - 1].points !== row.points) position = i + 1;
        return { ...row, rank: position };
    });
}
export function scoreResult(idea: number, final: number, board: number, low: number, high: number, weights: Rules['weights']) {
    const boardComponent = low === high ? weights.board : weights.board * (board - low) / (high - low);
    return { boardComponent, total: (idea * weights.idea + final * weights.final) / 100 + boardComponent };
}
export type LinkedEvent = EventPolicy & { status?: string; registrationStatus?: string; maxParticipants?: number | null; minTeamSize?: number; maxTeamSize?: number; venue?: string; hackopolyReservedTeams?: number; hackopolyReservedParticipants?: number };
export type RegistrationRow = RegistrationCapacityLike & { teamName?: string };
export function capacityState(event: LinkedEvent, rows: readonly RegistrationRow[] | null) {
    if ((event.maxTeams != null && (!Number.isSafeInteger(event.maxTeams) || event.maxTeams < 0)) ||
        (event.maxParticipants != null && (!Number.isSafeInteger(event.maxParticipants) || event.maxParticipants < 0))) return 'unknown';
    if (!event.maxTeams && !event.maxParticipants) return 'available';
    if (!rows) return 'unknown';
    const active = rows.filter(r => r.status !== 'cancelled' && r.status !== 'waitlisted');
    if (event.maxTeams && active.filter(r => r.teamName).length + (event.hackopolyReservedTeams || 0) >= event.maxTeams) return 'full';
    const minimum = event.minTeamSize || 1;
    return event.maxParticipants && countActiveParticipants(active, minimum) + (event.hackopolyReservedParticipants || 0) + minimum > event.maxParticipants ? 'full' : 'available';
}
export type Banner = { state: 'open' | 'upcoming' | 'closed' | 'full' | 'live' | 'paused' | 'check'; name: string; venue: string; startsAt: number | null; opensAt: number | null; deadline: number | null; timezone: string; learn: string; action: string | null };
export function bannerState(edition: Edition | null, event: LinkedEvent | null, now: number, rows: readonly RegistrationRow[] | null = null): Banner | null {
    if (!edition || edition.rehearsal || edition.status !== 'published' || edition.outcome || edition.stage === 'completed' || !edition.eventId || !event || !isPublished(event, now)) return null;
    if (!Number.isSafeInteger(event.maxTeamSize) || Number(event.maxTeamSize) < 2) return null;
    const learn = editionPath(edition.code);
    const eventPath = edition.eventId.startsWith('hackopoly-') ? `${learn}/register` : `/events?event=${encodeURIComponent(edition.eventId)}`;
    const deadline = [event.registrationClosesAt, event.endsAt].filter((t): t is number => typeof t === 'number' && Number.isFinite(t)).reduce<number | null>((a, b) => a === null ? b : Math.min(a, b), null);
    const phase = registrationPhase(event, now);
    const cap = capacityState(event, rows);
    const state = edition.stage !== 'setup' ? (edition.pausedRemainingMs === null ? 'live' : 'paused')
        : phase !== 'open' ? phase : cap === 'full' ? 'full' : cap === 'unknown' || deadline === null ? 'check' : 'open';
    return { state, name: edition.name, venue: edition.venue, startsAt: edition.startsAt, opensAt: event.registrationOpensAt ?? null, deadline,
        timezone: edition.timezone, learn, action: state === 'open' || state === 'check' ? eventPath : state === 'upcoming' ? null : `${learn}/dashboard` };
}
