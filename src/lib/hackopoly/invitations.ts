import { randomBytes, timingSafeEqual } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import nodemailer from 'nodemailer';
import { z } from 'zod';
import { getAdminAuth } from '@/lib/firebaseAdmin';
import { registrationPhase } from '@/lib/registrationCapacity';
import { editInput, readLinked } from './editions.ts';
import { editionPath, participantKind } from './logic.ts';
import { id, integer, requestId, type Edition, type Invite, type Team } from './model.ts';
import { reserveSeats } from './seats.ts';
import { indexMember, inviteRecipient } from './membershipIndex.ts';
import { actor, audit, currentEdition, db, digest, editions, getEdition, list, need, organiser, pageInput, receipt, response, scoped, writable } from './server.ts';
import { writeTeam } from './teams.ts';

const inviteIdSchema = z.string().regex(/^[a-f0-9]{64}$/);
const inviteAdmin = z.discriminatedUnion('action', [
    z.strictObject({ action: z.literal('list'), editionId: id, ...pageInput }),
    z.strictObject({ action: z.literal('create'), ...editInput, teamId: id, email: z.email().max(254), hours: integer(1, 168) }),
    z.strictObject({ action: z.literal('resend'), ...editInput, inviteId: inviteIdSchema, hours: integer(1, 168) }),
    z.strictObject({ action: z.literal('revoke'), ...editInput, inviteId: inviteIdSchema }),
]);
function inviteEnabled(edition: Edition) {
    need(edition.rules?.allowExternal && edition.rules.invitesEnabled, 'FORBIDDEN', 'External invitations are disabled. Ask an organiser to enable approved email delivery for this edition.', 403);
    need(edition.stage === 'setup', 'WRONG_STAGE', 'Invitations are only available during setup.');
}
function mailSettings() {
    let origin: URL | undefined;
    try { origin = new URL(process.env.APP_ORIGIN ?? ''); } catch { /* fail closed */ }
    const emulator = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID === 'demo-relu' && process.env.FIREBASE_AUTH_EMULATOR_HOST === '127.0.0.1:9197';
    const sink = process.env.HACKOPOLY_LOCAL_MAIL_DIR;
    // Allow the isolated dev, alternate dev and standalone launchers only.
    if (emulator && process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8197' && origin && /^http:\/\/127\.0\.0\.1:342[789]\/$/.test(origin.href) && sink && isAbsolute(sink)) {
        return { origin: origin.origin, email: 'hackopoly@example.test', password: null, sink };
    }
    need(!emulator && origin?.protocol === 'https:' && origin.href === `${origin.origin}/` && !origin.username && !origin.password && process.env.EMAIL_USER && process.env.EMAIL_PASS,
        'BUSY', 'Invitation email delivery is disabled or not configured for this deployment.', 503);
    return { origin: origin.origin, email: process.env.EMAIL_USER, password: process.env.EMAIL_PASS, sink: null };
}
function safeToken(a: string, b: string) { return /^[a-f0-9]{64}$/.test(a) && timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex')); }
export async function invitesPost(request: Request) {
    return response(async () => {
        const context = await organiser(request, 'invites');
        const data = inviteAdmin.parse(await request.json());
        const ref = editions().doc(data.editionId);
        if (data.action === 'list') {
            await scoped(context, ref, 'manage'); await getEdition(ref);
            const result = await list(ref, 'invites', data);
            return { ...result, rows: result.rows.map(row => {
                const { id, teamId, status, delivery, expiresAt } = row as Record<string, unknown>;
                return { id, teamId, status, delivery, expiresAt };
            }) };
        }
        await scoped(context, ref, 'manage');
        if (data.action !== 'revoke') inviteEnabled(await getEdition(ref));
        // Persist pending/failed status even when delivery isn't available. The
        // receiver cannot activate a seat unless a successful send is recorded.
        const secret = randomBytes(32).toString('base64url');
        const hash = digest(secret);
        const inviteId = data.action === 'create' ? digest(data.email.trim().toLowerCase()) : data.inviteId;
        const target = ref.collection('invites').doc(inviteId);
        const plan = await db().runTransaction(async tx => {
            await scoped(context, ref, 'manage', tx);
            const edition = await getEdition(ref, tx);
            const op = await receipt(tx, ref, context.uid, `invite.${data.action}`, data.requestId, data);
            if (op.saved) return { retry: true as const, result: op.saved };
            writable(edition, data.revision);
            await currentEdition(ref, edition, tx);
            const previous = (await tx.get(target)).data() as Invite | undefined;
            if (data.action === 'revoke') {
                need(previous?.status === 'pending', 'CONFLICT', 'There is no pending invitation to revoke.');
                tx.update(target, { status: 'revoked', hash: '', updatedAt: Date.now() });
                audit(tx, ref, context.uid, 'invite.revoke', inviteId, data.requestId);
                return { retry: true as const, result: op.save({ inviteId, status: 'revoked' }) };
            }
            inviteEnabled(edition);
            if (!edition.rehearsal) {
                const event = await readLinked(tx, edition);
                need(event && registrationPhase(event) === 'closed', 'WRONG_STAGE', 'Close linked registration before sending invitations.');
            }
            need(data.action === 'create' ? !previous || (previous.status === 'revoked' || (previous.status === 'pending' && previous.expiresAt <= Date.now())) : previous?.status === 'pending',
                'CONFLICT', 'An invitation already exists. Use resend or revoke instead.');
            const teamId = data.action === 'create' ? data.teamId : previous!.teamId;
            const email = data.action === 'create' ? data.email.trim().toLowerCase() : previous!.email;
            const [teamDoc, pending] = await Promise.all([tx.get(ref.collection('teams').doc(teamId)), tx.get(ref.collection('invites').where('teamId', '==', teamId).limit(501))]);
            const team = teamDoc.data() as Team | undefined;
            const now = Date.now();
            need(pending.size <= 500 && team?.status === 'active' && team.members.length + pending.docs.filter(row => row.id !== inviteId && row.get('status') === 'pending' && row.get('expiresAt') > now).length < edition.rules!.teamMaxSize,
                'LIMIT_REACHED', 'The team has no unreserved member slot.');
            const entry: Invite = { email, editionId: ref.id, teamId, role: 'participant', hash, expiresAt: now + data.hours * 3600000,
                status: 'pending', delivery: 'pending', provisionedUid: previous?.provisionedUid ?? null, claimedUid: null, createdAt: previous?.createdAt ?? now, updatedAt: now };
            tx.set(target, entry);
            tx.set(inviteRecipient(inviteId).doc(ref.id), { inviteId });
            audit(tx, ref, context.uid, `invite.${data.action}`, inviteId, data.requestId, null, { teamId });
            op.save({ inviteId, status: 'pending' });
            return { retry: false as const, entry, code: edition.code };
        });
        if (plan.retry) return plan.result;
        let delivery: Invite['delivery'] = 'failed';
        let provisionedUid = plan.entry.provisionedUid;
        try {
            const config = mailSettings();
            const auth = getAdminAuth();
            const email = plan.entry.email;
            need(!config.sink || email.endsWith('@example.test'), 'INVALID', 'Local invitation mail requires synthetic recipients.', 400);
            const lookup = () => auth.getUserByEmail(email).catch((error: { code?: string }) => {
                if (error.code !== 'auth/user-not-found') throw error;
                return null;
            });
            let recipient = await lookup();
            const inviteOwnedUid = `hkp-${digest([ref.id, inviteId]).slice(0, 48)}`;
            if (!recipient) {
                recipient = await auth.createUser({ uid: inviteOwnedUid, email, password: randomBytes(32).toString('base64url'), emailVerified: false }).catch(async (error: { code?: string }) => {
                    if (error.code !== 'auth/email-already-exists' && error.code !== 'auth/uid-already-exists') throw error;
                    return lookup();
                });
            }
            need(recipient && !recipient.disabled && !(await db().collection('admins').doc(recipient.uid).get()).exists, 'FORBIDDEN', 'Recipient is not eligible.', 403);
            const owned = recipient.uid === inviteOwnedUid || recipient.uid === provisionedUid;
            if (owned) provisionedUid = recipient.uid;
            const path = `${editionPath(plan.code)}/invite`;
            const callback = { url: `${config.origin}${path}`, handleCodeInApp: false };
            const steps = ['ReLU has invited you to Hackopoly as a participant.'];
            // Only provisioned accounts receive a setup link. Existing accounts
            // keep passwords/sessions and recover them through the normal flow.
            if (!recipient.emailVerified) steps.push(`Verify your email: ${await auth.generateEmailVerificationLink(email, callback)}`);
            if (owned && !recipient.emailVerified) steps.push(`Set your initial password: ${await auth.generatePasswordResetLink(email, callback)}`);
            else if (owned && plan.entry.delivery !== 'sent') steps.push('If you have not set a password, use Forgot password on the sign-in page.');
            steps.push(`Sign in and claim your invitation: ${config.origin}${path}#${inviteId}.${secret}`, 'This invitation expires and can be used only once.');
            const message = { from: `ReLU <${config.email}>`, to: email, subject: 'Your Hackopoly participant invitation', text: steps.join('\n\n') };
            if (config.sink) {
                need(email.endsWith('@example.test'), 'INVALID', 'Local invitation mail is limited to synthetic example.test recipients.', 400);
                const output = await nodemailer.createTransport({ jsonTransport: true }).sendMail(message);
                await writeFile(join(config.sink, `${inviteId}-${hash}.json`), output.message, { flag: 'wx', mode: 0o600 });
            } else {
                const transport = nodemailer.createTransport({ service: 'gmail', auth: { user: config.email, pass: config.password! }, connectionTimeout: 7000, socketTimeout: 15000 });
                try { await transport.sendMail(message); }
                finally { transport.close(); }
            }
            delivery = 'sent';
        } catch (error) {
            // Never log the provider message, recipient, link or credentials.
            const code = error && typeof error === 'object' && 'code' in error ? error.code : null;
            if (typeof code === 'string' && /^(?:[A-Z_]{2,40}|auth\/[a-z-]{2,60})$/.test(code)) console.warn('[hackopoly] invitation delivery failed', code);
        }
        return db().runTransaction(async tx => {
            const latest = (await tx.get(target)).data() as Invite | undefined;
            if (latest?.hash !== hash || latest.status !== 'pending') return { inviteId, status: latest?.status ?? 'unavailable' };
            tx.update(target, { delivery, provisionedUid, updatedAt: Date.now() });
            audit(tx, ref, context.uid, `invite.delivery.${delivery}`, inviteId, data.requestId);
            return { inviteId, status: 'pending', delivery, ...(delivery === 'failed' ? { message: 'Email did not send. Check delivery configuration, then resend to create a new link.' } : {}) };
        });
    });
}
const redeem = z.strictObject({ editionId: id, inviteId: inviteIdSchema, secret: z.string().regex(/^[a-zA-Z0-9_-]{43}$/), requestId });
export async function redeemPost(request: Request) {
    return response(async () => {
        const identity = await actor(request, 'invite.redeem');
        const data = redeem.parse(await request.json());
        const ref = editions().doc(data.editionId);
        return db().runTransaction(async tx => {
            const edition = await getEdition(ref, tx);
            const target = ref.collection('invites').doc(data.inviteId);
            const [snap, admin, roster] = await tx.getAll(target, db().collection('admins').doc(identity.uid), ref.collection('roster').doc(identity.uid));
            const invite = snap.data() as Invite | undefined;
            need(invite && invite.editionId === ref.id && invite.role === 'participant' && invite.email === identity.email?.trim().toLowerCase(), 'FORBIDDEN', 'This invitation does not match the signed-in verified email.', 403);
            need(!admin.exists, 'FORBIDDEN', 'Admin and applicant accounts cannot join as participants.', 403);
            const op = await receipt(tx, ref, identity.uid, 'invite.redeem', data.requestId, { inviteId: data.inviteId, hash: digest(data.secret) });
            if (op.saved && invite.claimedUid === identity.uid && roster.get('active') === true) return op.saved;
            await currentEdition(ref, edition, tx); writable(edition); inviteEnabled(edition);
            need(invite.status === 'pending' && invite.delivery === 'sent' && invite.expiresAt > Date.now() && safeToken(invite.hash, digest(data.secret)),
                'CONFLICT', 'This invitation is expired, revoked, already used or not yet delivered. Contact your organiser.');
            need(!roster.exists, 'CONFLICT', 'This account already belongs to a team.');
            const teamRef = ref.collection('teams').doc(invite.teamId);
            const team = (await tx.get(teamRef)).data() as Team | undefined;
            const kind = participantKind(identity.email, identity.verified, false, edition.rules!);
            need(kind && team?.status === 'active' && team.members.length < edition.rules!.teamMaxSize, 'LIMIT_REACHED', 'Team is unavailable or full.');
            const reserve = await reserveSeats(tx, edition, 0, 1, [identity.uid]);
            const now = Date.now();
            reserve();
            writeTeam(tx, ref, teamRef, { ...team, members: [...team.members, { uid: identity.uid, kind, name: 'Invited participant', institution: null, rollNo: null }], revision: team.revision + 1 });
            tx.create(roster.ref, { teamId: teamRef.id, active: true, createdAt: now });
            indexMember(tx, ref, identity.uid, teamRef.id);
            tx.update(target, { status: 'claimed', claimedUid: identity.uid, hash: '', updatedAt: now });
            audit(tx, ref, identity.uid, 'invite.claim', target.id, data.requestId, null, { teamId: teamRef.id });
            return op.save({ href: `${editionPath(edition.code)}/dashboard` });
        });
    });
}
