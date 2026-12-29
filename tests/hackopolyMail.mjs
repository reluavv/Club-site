import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export async function readInvitation(directory, document, origin, code) {
    const value = (await document.get()).data();
    assert.equal(value.delivery, 'sent');
    const mail = JSON.parse(await readFile(join(directory, `${document.id}-${value.hash}.json`), 'utf8'));
    assert.equal(mail.to[0].address, value.email);
    const links = [...mail.text.matchAll(/https?:\/\/[^\s]+/g)].map(([link]) => new URL(link));
    const claim = links.find(link => link.origin === origin && link.hash);
    assert.equal(claim?.pathname, `/hackopoly/editions/${code}/invite`);
    const [inviteId, secret] = claim.hash.slice(1).split('.');
    assert.equal(inviteId, document.id);
    assert.equal(hash(secret), value.hash);
    const actions = new Map(links.filter(link => link.searchParams.has('mode')).map(link => {
        assert.equal(link.origin, 'http://127.0.0.1:9197');
        assert.equal(link.searchParams.get('continueUrl'), `${origin}/hackopoly/editions/${code}/invite`);
        return [link.searchParams.get('mode'), link.searchParams.get('oobCode')];
    }));
    return { inviteId, secret, actions };
}
export async function authAction(action, payload) {
    const res = await fetch(`http://127.0.0.1:9197/identitytoolkit.googleapis.com/v1/accounts:${action}?key=demo`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    });
    assert.equal(res.status, 200, `Firebase Auth emulator did not accept ${action}`);
    return res.json();
}
export async function activateNewAccount(email, invitation) {
    const password = randomUUID();
    const reset = invitation.actions.get('resetPassword');
    const verification = invitation.actions.get('verifyEmail');
    assert.ok(reset && verification);
    await authAction('update', { oobCode: verification });
    await authAction('resetPassword', { oobCode: reset, newPassword: password });
    const verified = await authAction('signInWithPassword', { email, password, returnSecureToken: true });
    return { uid: verified.localId, token: verified.idToken };
}
