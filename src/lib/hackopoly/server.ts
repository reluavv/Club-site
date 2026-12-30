import { createHash, randomUUID } from 'node:crypto';
import { type DocumentReference, type Transaction } from 'firebase-admin/firestore';
import { z } from 'zod';
import { getAdminFirestore } from '@/lib/firebaseAdmin';
import { verifyAuthToken } from '@/lib/serverAuth';
import { getAdminContext, type ServerAuthContext } from '@/lib/serverAuthz';
import { canHackopoly } from '@/lib/hackopoly/access';
import { checkRateLimit } from '@/lib/rateLimit';
import { privateHeaders } from '@/lib/cachePolicy';
import { decodeEdition, id, type Audit, type Capability, type Edition } from './model.ts';
import { safeErrorDetails } from './errorLog.ts';

export const db = getAdminFirestore;
export const editions = () => db().collection('hackopoly');
export const current = () => db().doc('hackopoly_config/current');
export const codes = () => db().collection('hackopoly_codes');
export const events = () => db().collection('hackopoly_events');
export const access = (uid: string) => db().collection('hackopoly_access').doc(uid).collection('editions');
export const MAX_TEAMS = 500;
export const MAX_STATEMENTS = 120;
export type Actor = NonNullable<Awaited<ReturnType<typeof verifyAuthToken>>>;
export class HackopolyError extends Error {
    constructor(public code: string, message: string, public status = 409, public details?: Record<string, number>) { super(message); }
}
export function need(condition: unknown, code: string, message: string, status = 409): asserts condition {
    if (!condition) throw new HackopolyError(code, message, status);
}
function canonical(value: unknown): string {
    if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
    if (value !== null && typeof value === 'object') return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
    return JSON.stringify(value) ?? 'null';
}
export const digest = (value: unknown) => createHash('sha256').update(canonical(value)).digest('hex');
export const json = (data: unknown, status = 200) => Response.json(data, { status, headers: privateHeaders });
export async function response(fn: () => Promise<unknown>, operation?: () => string) {
    try { const data = await fn(); return data instanceof Response ? data : json(data); }
    catch (err) {
        if (err instanceof HackopolyError) return json({ error: err.message, code: err.code, ...err.details }, err.status);
        if (err instanceof z.ZodError) return json({ error: err.issues.map(issue => `${issue.path.join('.') || 'request'}: ${issue.message}`).join('; ').slice(0, 500), code: 'INVALID' }, 400);
        if (err instanceof SyntaxError) return json({ error: 'Invalid JSON.', code: 'INVALID' }, 400);
        const incidentId = randomUUID();
        // Next's dev log transport can discard object console arguments.
        console.error(`[hackopoly] Request failed ${JSON.stringify({ incidentId, operation: operation?.() ?? 'unknown', ...safeErrorDetails(err) })}`);
        return json({ error: 'Hackopoly is temporarily unavailable. Retry using the same request ID.', code: 'BUSY', incidentId }, 503);
    }
}
export async function verifiedActor(request: Request): Promise<Actor> {
    const identity = await verifyAuthToken(request);
    need(identity, 'UNAUTHORIZED', 'Sign in to continue.', 401);
    need(identity.verified && identity.email, 'UNVERIFIED', 'Verify your email and sign in again.', 403);
    return identity;
}
export async function meterActor(identity: Actor, action: string) {
    const limit = await checkRateLimit(identity.uid, `hackopoly:${action}`, { max: action === 'purchase' ? 70 : 100, windowMs: 60_000 });
    need(limit.allowed, 'RATE_LIMITED', 'Too many requests. Try again shortly.', 429);
}
export async function actor(request: Request, action: string): Promise<Actor> {
    const identity = await verifiedActor(request);
    await meterActor(identity, action);
    return identity;
}
export async function organiser(request: Request, action: string) {
    const [identity, context] = await Promise.all([actor(request, `admin:${action}`), getAdminContext(request)]);
    need(context?.isAdmin && context.uid === identity.uid, 'FORBIDDEN', 'A verified organiser session is required.', 403);
    requireHackopoly(context, 'view');
    return context;
}

export function requireHackopoly(context: ServerAuthContext, capability: Capability) {
    need(context.isAdmin && canHackopoly(context, capability), 'FORBIDDEN', `Your Club Role does not allow Hackopoly ${capability} access.`, 403);
}

export async function scoped(context: ServerAuthContext, _ref: DocumentReference, capability: Capability, _tx?: Transaction) {
    requireHackopoly(context, capability);
}
export async function getEdition(ref: DocumentReference, tx?: Transaction): Promise<Edition> {
    return requireEditionData((await (tx ? tx.get(ref) : ref.get())).data());
}
export function requireEditionData(data: unknown): Edition {
    const edition = decodeEdition(data);
    need(edition, 'NO_EDITION', 'Edition not found.', 404);
    return edition;
}
export function writable(edition: Edition, revision?: number) {
    need(edition.outcome !== 'cancelled' && edition.status !== 'archived' && edition.stage !== 'completed', 'WRONG_STAGE', 'This edition is read-only.');
    need(edition.operationId === null, 'BUSY', 'An edition operation is in progress.', 503);
    if (revision !== undefined) need(edition.revision === revision, 'CONFLICT', 'The edition changed. Refresh and try again.');
}
export async function currentEdition(ref: DocumentReference, edition: Edition, tx: Transaction) {
    if (!edition.rehearsal) {
        need(edition.status === 'published' && (await tx.get(current())).get('editionId') === ref.id, 'CONFLICT', 'This edition is no longer current.');
    } else need(edition.status === 'published', 'WRONG_STAGE', 'Publish this private rehearsal first.');
}
export const receiptRef = (ref: DocumentReference, scope: string, action: string, request: string) => ref.collection('receipts').doc(digest([scope, action, request]));
export async function receipt(tx: Transaction, ref: DocumentReference, scope: string, action: string, requestId: string, payload: unknown) {
    const entry = receiptRef(ref, scope, action, requestId);
    return receiptFrom(tx, entry, payload, (await tx.get(entry)).data());
}
export function receiptFrom(tx: Transaction, entry: DocumentReference, payload: unknown, saved?: FirebaseFirestore.DocumentData) {
    const key = entry.id;
    const hash = digest(payload);
    need(!saved || saved.hash === hash, 'CONFLICT', 'This request ID was already used for a different action payload.');
    return { key, saved: saved?.result as Record<string, unknown> | undefined,
        save(result: Record<string, unknown>) { tx.create(entry, { hash, result, createdAt: Date.now() }); return result; } };
}
export function audit(tx: Transaction, ref: DocumentReference, actorUid: string, action: string, target: string, requestId: string, reason: string | null = null, changes?: Record<string, unknown>) {
    const entry: Audit = { editionId: ref.id, actorUid, action, target, requestId, createdAt: Date.now(), reason, ...(changes ? { changes } : {}) };
    tx.create(ref.collection('audit').doc(), entry);
}
export function changeEdition(tx: Transaction, ref: DocumentReference, before: Edition, patch: Partial<Edition>) {
    const after = { ...before, ...patch, revision: before.revision + 1, updatedAt: Date.now() };
    tx.set(ref, after);
    tx.set(ref.collection('public').doc('live'), { version: after.revision, stage: after.stage, stageEndsAt: after.stageEndsAt,
        paused: after.pausedRemainingMs !== null, showCounts: Boolean(after.rules?.showCounts),
        auctionBoardFormula: after.rules?.auctionBoardFormula ?? 'legacy', sharedWallet: Boolean(after.rules?.sharedWallet),
        leaderboardVisible: after.stage === 'monopoly_night' && !after.operationId && Boolean(after.rules?.leaderboardVisible), publishedResultRevision: after.publishedResultRevision });
    return after;
}
export const pageInput = { cursor: id.optional(), limit: z.number().int().min(1).max(100).default(30) };
export async function list(ref: DocumentReference, collection: string, input: { cursor?: string; limit: number }) {
    const base = ref.collection(collection).orderBy('__name__');
    const rows = (await (input.cursor ? base.startAfter(input.cursor) : base).limit(input.limit + 1).get()).docs;
    return { rows: rows.slice(0, input.limit).map(row => ({ ...row.data(), id: row.id })), next: rows.length > input.limit ? rows[input.limit - 1].id : null };
}
