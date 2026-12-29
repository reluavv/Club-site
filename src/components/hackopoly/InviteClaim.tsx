'use client';

import { useEffect, useRef, useState } from 'react';
import { onIdTokenChanged, signOut } from 'firebase/auth';
import { TicketCheck } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { auth } from '@/lib/firebase';
import { getAuthHeaders } from '@/lib/authHeaders';
import { editionPath } from '@/lib/hackopoly/logic';
import { HackLink } from './Editorial';

const format = /^[a-f0-9]{64}\.[A-Za-z0-9_-]{43}$/;
export default function InviteClaim({ code, editionId }: { code: string; editionId: string }) {
    const router = useRouter();
    const [account, setAccount] = useState<'loading' | 'signed-out' | 'unverified' | 'verified'>('loading');
    const [hasLink, setHasLink] = useState(false);
    const [busy, setBusy] = useState(false);
    const [status, setStatus] = useState('');
    const fragment = useRef('');
    const pendingId = useRef<string | null>(null);
    const storage = `relu:invite:${code}`;
    const base = editionPath(code);
    const path = `${base}/invite`;
    useEffect(() => {
        const incoming = window.location.hash.slice(1);
        try {
            if (format.test(incoming)) {
                sessionStorage.setItem(storage, incoming);
                window.history.replaceState(window.history.state, '', window.location.pathname);
            }
            fragment.current = format.test(incoming) ? incoming : sessionStorage.getItem(storage) ?? '';
        } catch { fragment.current = incoming; }
        setHasLink(format.test(fragment.current));
        return onIdTokenChanged(auth, user => setAccount(!user ? 'signed-out' : user.emailVerified ? 'verified' : 'unverified'));
    }, [storage]);
    async function claim() {
        if (!format.test(fragment.current) || busy) return;
        const [inviteId, secret] = fragment.current.split('.');
        pendingId.current ??= crypto.randomUUID();
        setBusy(true);
        setStatus('');
        try {
            const headers = await getAuthHeaders();
            if (!headers) { setStatus('Sign in with the invited verified account first.'); return; }
            const response = await fetch('/api/hackopoly/invite', { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
                body: JSON.stringify({ editionId, inviteId, secret, requestId: pendingId.current }) });
            const data = await response.json();
            if (!response.ok) { setStatus(data.error ?? 'Cannot claim this invitation.'); return; }
            try { sessionStorage.removeItem(storage); } catch { /* continue if storage is blocked */ }
            router.replace(`${base}/dashboard`);
        } catch { setStatus('Unable to confirm the claim. Try again to check the same request.'); }
        finally { setBusy(false); }
    }
    return <section className="hk hk-shell"><div className="hk-frame max-w-3xl space-y-6">
        <header className="hk-masthead"><div><p className="hk-kicker">Hackopoly / {code}</p><h1 className="hk-title">Your team invitation</h1></div><span className="hk-emblem" aria-hidden><TicketCheck /></span></header>
        <div className="hk-card space-y-4">
            <h2 className="text-xl font-semibold">Claim access to this edition</h2>
            <p className="hk-muted">Sign in with the verified email that received the invitation. This grants access to the invited team only, not to other ReLU services.</p>
            {!hasLink && account !== 'loading' && <p className="hk-tag">Open the claim link from your invitation email in this tab.</p>}
            {account === 'unverified' && <p>Verify your email using the link in the invitation, then sign in again.</p>}
            {account === 'loading' && <p role="status">Checking sign-in…</p>}
            <div className="hk-actions">
                {account === 'signed-out' && <HackLink primary href={`/auth/login?redirect=${encodeURIComponent(path)}`}>Sign in with the invited email</HackLink>}
                {account === 'verified' && <button className="hk-button" data-primary disabled={!hasLink || busy} onClick={() => void claim()}>{busy ? 'Claiming…' : 'Claim invitation'}</button>}
                {(account === 'unverified' || account === 'verified') && <button className="hk-button" disabled={busy} onClick={() => void signOut(auth).catch(() => setStatus('Unable to sign out. Try again.'))}>Switch account</button>}
                <HackLink href={base}>Edition information</HackLink>
            </div>
            <p className="hk-notice" role="status">{status}</p>
        </div>
    </div></section>;
}
