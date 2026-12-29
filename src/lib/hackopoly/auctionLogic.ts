export const AUCTION_WALLET = 100;
export const BASE_BID = 10;
export const IDLE_MS = 5_000;
export const MAX_DOMAIN_TEAMS = 64;
export type Bid = { teamId: string; alias: string; amount: number; seq: number };
export type Slot = { id: string; code: string; title: string; capacity: number; remaining: number };
export type Round = { id: string; statementId: string; slots: number; bids: Bid[]; deadline: number | null; pausedMs: number | null; settled: boolean };
export type Auction = { order: Slot[]; pass: 1 | 2; cursor: number; round: Round | null; sequence: number; complete: boolean;
    commitment: string; seed: string | null; presentation: boolean; revision: number };
/** The next valid host action after the current round has settled. */
export function auctionProgress(state: Pick<Auction, 'order' | 'pass' | 'cursor' | 'complete'> & { round: Pick<Round, 'settled'> | null }) {
    if (state.complete || (state.round && !state.round.settled)) return { next: null, canAllocate: false };
    const cursor = state.order.findIndex((slot, index) => index > state.cursor && slot.remaining > 0);
    if (cursor >= 0) return { next: { pass: state.pass, cursor }, canAllocate: false };
    const second = state.pass === 1 ? state.order.findIndex(slot => slot.remaining > 0) : -1;
    if (second >= 0) return { next: { pass: 2 as const, cursor: second }, canAllocate: false };
    return { next: null, canAllocate: true };
}
export const multiplier = (bid: number) => 1 + .2 * Math.min(bid, 60) / 60;
export const minimum = (round: Round, teamId?: string) => {
    const own = round.bids.find(item => item.teamId === teamId);
    return own ? own.amount + 1 : round.bids.length < round.slots ? BASE_BID : round.bids.at(-1)!.amount + 1;
};
export function acceptBid(round: Round, bid: Bid, wallet: number, now: number) {
    if (round.settled || round.pausedMs !== null || round.deadline === null || now >= round.deadline || round.slots < 1 ||
        !Number.isSafeInteger(bid.amount) || bid.amount < minimum(round, bid.teamId) || bid.amount > wallet) return null;
    const bids = [...round.bids.filter(row => row.teamId !== bid.teamId), bid]
        .sort((a, b) => b.amount - a.amount || a.seq - b.seq).slice(0, round.slots);
    return { ...round, bids, deadline: now + IDLE_MS };
}
export function distribute<T extends Omit<Slot, 'capacity' | 'remaining'>>(shuffled: readonly T[], teams: number): Slot[] {
    return shuffled.map((item, index) => {
        const capacity = Math.floor(teams / shuffled.length) + Number(index < teams % shuffled.length);
        return { ...item, capacity, remaining: capacity };
    });
}
/** Square Hungarian assignment. Seeded row/slot permutations are performed by the caller. */
export function maxPreferences(rankings: readonly (readonly string[])[], slots: readonly string[]) {
    const n = slots.length;
    if (n !== rankings.length || n > MAX_DOMAIN_TEAMS) throw new Error('Invalid allocation dimensions');
    const u = Array(n + 1).fill(0), v = [...u], matched = [...u], way = [...u];
    for (let i = 1; i <= n; i++) {
        matched[0] = i;
        let j = 0;
        const min = Array(n + 1).fill(Infinity), used = Array(n + 1).fill(false);
        do {
            used[j] = true;
            const row = matched[j];
            let delta = Infinity, next = 0;
            for (let k = 1; k <= n; k++) if (!used[k]) {
                const index = rankings[row - 1].indexOf(slots[k - 1]);
                const cost = (index < 0 ? 4 : index) - u[row] - v[k];
                if (cost < min[k]) { min[k] = cost; way[k] = j; }
                if (min[k] < delta) { delta = min[k]; next = k; }
            }
            for (let k = 0; k <= n; k++) {
                if (used[k]) { u[matched[k]] += delta; v[k] -= delta; }
                else min[k] -= delta;
            }
            j = next;
        } while (matched[j] !== 0);
        do { const prev = way[j]; matched[j] = matched[prev]; j = prev; } while (j !== 0);
    }
    const out: string[] = Array(n);
    for (let i = 1; i <= n; i++) out[matched[i] - 1] = slots[i - 1];
    return out;
}
