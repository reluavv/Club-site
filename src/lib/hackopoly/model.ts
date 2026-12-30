import { z } from 'zod';

export const id = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/);
export const code = z.string().regex(/^[A-Z0-9][A-Z0-9-]{0,23}$/);
export const requestId = z.string().uuid();
export const integer = (min: number, max: number) => z.number().int().min(min).max(max);
export const text = (max: number) => z.string().trim().min(1).max(max);
const time = integer(1, 8_640_000_000_000_000);
export const stages = ['setup', 'released', 'interest', 'interest_closed', 'purchase', 'development', 'monopoly_night', 'frozen', 'completed'] as const;
export type Stage = typeof stages[number];
export const capabilities = ['view', 'manage', 'judge'] as const;
export type Capability = typeof capabilities[number];
const unique = (values: readonly string[]) => new Set(values).size === values.length;
const pair = z.tuple([integer(-10000, 10000), integer(-10000, 10000)]);
export const rulesSchema = z.strictObject({
    domains: z.array(z.strictObject({ id, name: text(80), description: z.string().trim().max(500) })).min(1).max(16),
    startingPoints: integer(1, 1000000), priceStep: integer(0, 1000000), priceCap: integer(0, 1000000), priceFreeTeams: integer(0, 500),
    interestMinutes: integer(1, 120), purchaseMinutes: integer(1, 120), maxInterests: integer(1, 30), allowInterestWithdrawal: z.boolean(),
    requireInterestToBuy: z.boolean(), maxPurchases: integer(1, 20), statementCapacity: integer(1, 500).nullable(),
    actors: z.enum(['leader', 'member']), sharedWallet: z.boolean(), boardStart: integer(-10000, 10000),
    battle: z.strictObject({ attackerWins: pair, challengedWins: pair, attacksPerTeam: integer(1, 20), maxTimesChallenged: integer(1, 20),
        categories: z.array(text(100)).min(1).max(30), restoreUnplayedVoid: z.boolean() }),
    weights: z.strictObject({ idea: integer(0, 100), final: integer(0, 100), board: integer(0, 100) }),
    allowExternal: z.boolean().default(false), invitesEnabled: z.boolean().default(false),
    collegeDomains: z.array(z.string().regex(/^(?:[a-z0-9-]+\.)+[a-z]{2,63}$/)).min(1).max(20),
    teamMinSize: integer(1, 20), teamMaxSize: integer(1, 20), maxTeams: integer(1, 500).nullable(),
    pricingRuleId: z.literal('linear-interest'), pricingRuleVersion: z.literal(1), showCounts: z.boolean(),
    liveAuction: z.boolean().optional(), auctionStatementCapacity: integer(1, 64).nullable().optional(),
    auctionBoardFormula: z.enum(['legacy', 'nonnegative-times-multiplier']).optional(),
    leaderboardVisible: z.boolean(), tiePolicy: z.literal('shared-rank'), equalBoardPolicy: z.literal('full-credit'),
}).refine(r => unique(r.domains.map(d => d.id)) && unique(r.battle.categories) && unique(r.collegeDomains), 'Duplicate domain or category')
  .refine(r => !r.liveAuction || (r.domains.length === 4 && r.startingPoints === 100 && r.maxPurchases === 1), 'Live auction requires four domains, 100 starting points and one allocation per team')
  .refine(r => r.weights.idea + r.weights.final + r.weights.board === 100, 'Weights must sum to 100')
  .refine(r => r.priceCap <= r.startingPoints && r.teamMinSize <= r.teamMaxSize && (!r.invitesEnabled || r.allowExternal), 'Invalid price, team size, or invite policy');
export type Rules = z.infer<typeof rulesSchema>;
export const detailsSchema = z.strictObject({
    name: text(120), timezone: text(80).refine(zone => {
        try { new Intl.DateTimeFormat('en-IN', { timeZone: zone }); return true; } catch { return false; }
    }, 'Invalid time zone'), startsAt: time.nullable(), endsAt: time.nullable(), venue: z.string().trim().max(200),
    about: z.string().trim().max(15000), archiveSummary: z.string().trim().max(15000), rules: rulesSchema.nullable(),
}).refine(v => !v.startsAt || !v.endsAt || v.startsAt < v.endsAt, 'The end must follow the start');
export type Details = z.infer<typeof detailsSchema>;
export type Edition = Details & {
    schemaVersion: 1; code: string; revision: number; ruleRevision: number; createdAt: number; updatedAt: number;
    status: 'draft' | 'published' | 'archived'; rehearsal: boolean; eventId: string | null; outcome: 'cancelled' | 'normal' | null;
    cancelledAt: number | null; cancellationReason: string | null; stage: Stage; stageEndsAt: number | null;
    pausedRemainingMs: number | null; priceVersion: number; pricesFinalisedAt: number | null;
    purchasesClosed: boolean; operationId: string | null; frozenRevision: string | null; resultRevision?: string | null; revisionPending?: boolean; publishedResultRevision: string | null;
    approval: { revision: number; by: string; at: number; digest: string } | null;
    registrationApproval: { by: string; at: number; digest: string } | null;
    recapPublishedAt?: number;
    nextTeamNo: number; nextHackopolyTeamNo?: number; historicalTeamIdsBackfilled?: boolean; teamCount: number;
};
export const statementSchema = z.strictObject({ code, domainId: id, title: text(160), summary: text(1000), body: text(20000), basePrice: integer(0, 1000000), auctionSlots: integer(1, 64).nullable().optional(), published: z.boolean(), archived: z.boolean() });
export type Statement = z.infer<typeof statementSchema> & { finalPrice: number | null; priceVersion: number | null; sold: number; createdAt: number; updatedAt: number };
export type Member = { uid: string; name: string; kind: 'student' | 'external'; institution: string | null; rollNo: string | null };
export type Team = {
    label: string; hackopolyTeamId?: string | null; name: string; domainId: string | null; leaderUid: string | null; members: Member[]; status: 'active' | 'withdrawn';
    registrationId: string | null; wallet: number; board: number; initialWallet: number | null; initialBoard: number | null;
    interestIds: string[]; purchaseCount: number; attacksUsed: number; timesChallenged: number; surrendered: boolean;
    auction?: { statementId: string; title: string; paid: number; multiplier: number; method: 'bid' | 'matching'; auditRef: string };
    pendingBattle: string | null; attackedEver?: boolean; revision: number; createdAt: number;
};
export type AdminGrant = { uid: string; capabilities: Capability[]; updatedAt: number };
export type Interest = { teamId: string; statementId: string; active: boolean; createdAt: number; updatedAt: number; revision: number };
export type Allocation = { teamId: string; statementId: string; purchaseId: string; active: boolean; seq: number };
export type Purchase = { teamId: string; statementId: string; price: number; balanceAfter: number; seq: number; source: 'team' | 'assigned'; priceVersion: number; byUid: string; requestId: string; createdAt: number };
export type Ledger = { teamId: string; account: 'wallet' | 'board'; type: 'opening' | 'purchase' | 'assignment' | 'reversal' | 'adjustment' | 'battle' | 'battle_void'; amount: number; balanceAfter: number; reason: string; ref: string | null; actorUid: string; createdAt: number };
export type Battle = { attackerId: string; defenderId: string; category: string; status: 'pending' | 'decided' | 'void'; winnerId: string | null; deltas: [number, number] | null; judgeUid: string | null; createdAt: number; decidedAt: number | null };
export type Score = { idea: number | null; final: number | null; disqualified: boolean; reason: string | null; updatedAt: number };
export type Operation = { id: string; kind: 'release' | 'finalise' | 'freeze' | 'complete'; cursor: string | null; processed: number; expected: number; ruleRevision: number; startedAt: number; startedBy: string; checksum?: string; exceptional?: boolean; predecessor?: string | null; status: 'running' | 'done' };
export type SnapshotRow = { teamId: string; hackopolyTeamId?: string | null; label: string; name: string; domainId: string | null; points: number; rank: number; rawBoard?: number; adjustedBoard?: number | null; auction?: { statement: string; starting: number; expenditure: number; remaining: number; multiplier: number; method: 'bid' | 'matching' }; idea?: number; final?: number; boardComponent?: number; total?: number };
export type SnapshotManifest = { kind: 'frozen' | 'results'; count: number; ruleRevision: number; createdAt: number; checksum: string; predecessor: string | null };
export type Invite = { email: string; editionId: string; teamId: string; role: 'participant'; hash: string; expiresAt: number; status: 'pending' | 'claimed' | 'revoked'; delivery: 'pending' | 'sent' | 'failed'; provisionedUid: string | null; claimedUid: string | null; createdAt: number; updatedAt: number };
export type RegistrationMapping = { registrationId: string; teamId: string; memberIds: string[]; createdAt: number };
export type Audit = { editionId: string; actorUid: string; action: string; target: string; requestId: string; createdAt: number; reason: string | null; changes?: Record<string, unknown> };

/** Unknown future schemas fail closed; v1 is never rewritten on read. */
export function decodeEdition(value: unknown): Edition | null {
    if (!value || typeof value !== 'object' || !('schemaVersion' in value) || value.schemaVersion !== 1) return null;
    return value as Edition;
}
