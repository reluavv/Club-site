'use client';

import NumericInput from './NumericInput';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { onIdTokenChanged } from 'firebase/auth';
import { Gavel, Radio } from 'lucide-react';
import { auth, db } from '@/lib/firebase';
import { getAuthHeaders } from '@/lib/authHeaders';
import { useActionDialog } from '@/components/ui/ActionDialog';
import { useToast } from '@/components/ui/Toast';
import Markdown from '@/components/ui/Markdown';
import { auctionProgress, BASE_BID, multiplier, type Auction } from '@/lib/hackopoly/auctionLogic';
import { HackLink } from './Editorial';

type Setup = { editionId: string; domainId: string; teamId: string; serverNow: number; label: string; leader: boolean; wallet: number; preferences: string[] | null;
    assignment: { statementId: string; title: string; paid: number; multiplier: number; method: string } | null;
    statements: { id: string; code: string; title: string; summary: string; body: string }[] };
type Live = Omit<Auction, 'round'> & { round: (Omit<NonNullable<Auction['round']>, 'bids'> & { bids: { alias: string; amount: number; seq: number }[] }) | null };
type Props = { code: string; admin?: { editionId: string; domainId: string }; presentation?: boolean };
export default function AuctionRoom({ code, admin, presentation = false }: Props) {
    const [setup, setSetup] = useState<Setup | null>(null);
    const [live, setLive] = useState<Live | null>(null);
    const [connected, setConnected] = useState(false);
    const [signedIn, setSignedIn] = useState<boolean | null>(null);
    const [notice, setNotice] = useState('');
    const [busy, setBusy] = useState(false);
    const [amount, setAmount] = useState('');
    const [lastAccepted, setLastAccepted] = useState<{ roundId: string; amount: number } | null>(null);
    const [clock, setClock] = useState(0);
    const [offset, setOffset] = useState(0);
    const [retry, setRetry] = useState<Record<string, unknown> | null>(null);
    const pending = useRef(false);

    const dialog = useActionDialog();
    const toast = useToast();
    const editionId = admin?.editionId ?? setup?.editionId;
    const domainId = admin?.domainId ?? setup?.domainId;
    const refresh = useCallback(async () => {
        if (admin?.editionId) return;
        const uid = auth.currentUser?.uid;
        if (!uid) return;
        try {
            const started = Date.now();
            const headers = await getAuthHeaders();
            if (!headers) return;
            const res = await fetch(`/api/hackopoly/auction?code=${encodeURIComponent(code)}`, { headers, cache: 'no-store' });
            const result = await res.json();
            if (auth.currentUser?.uid !== uid) return;
            if (!res.ok) { setNotice(result.error); return; }
            setSetup(result);
            setOffset(result.serverNow - (Date.now() + started) / 2);
        } catch { setNotice('Could not load the auction. Reconnect and try again.'); }
    }, [admin?.editionId, code]);
    useEffect(() => onIdTokenChanged(auth, user => { setSignedIn(Boolean(user)); if (user) void refresh(); else { setSetup(null); setLive(null); setRetry(null); } }), [refresh]);
    useEffect(() => {
        if (!editionId || !domainId || !signedIn) return;
        const unsub = onSnapshot(doc(db, 'hackopoly', editionId, 'auctionLive', domainId), { includeMetadataChanges: true }, snapshot => {
            setConnected(!snapshot.metadata.fromCache);
            if (!snapshot.metadata.fromCache) setLive(snapshot.exists() ? snapshot.data() as Live : null);
        }, () => { setLive(null); setConnected(false); setNotice('Live access was denied. Check your edition permissions or reconnect.'); });
        return unsub;
    }, [editionId, domainId, signedIn]);
    const round = live?.round;
    const deadline = round?.deadline ?? null;
    useEffect(() => {
        if (!deadline) return;
        const update = () => setClock(Date.now() + offset);
        update(); const interval = setInterval(update, 100);
        return () => clearInterval(interval);
    }, [deadline, offset]);
    const send = useCallback(async (body: Record<string, unknown>) => {
        if (!editionId || !domainId || pending.current) return false;
        pending.current = true; setBusy(true); setNotice('');
        try {
            const headers = await getAuthHeaders();
            if (!headers) return false;
            const res = await fetch(`/api/${admin ? 'admin/' : ''}hackopoly/auction`, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' },
                body: JSON.stringify({ editionId, domainId, ...body }) });
            const result = await res.json();
            if (!res.ok) {
                if (res.status >= 500) throw new Error('Retryable');
                setNotice(result.error); setRetry(null);
                return false;
            }
            setRetry(null);
            if (body.action === 'bid') {
                setLastAccepted({ roundId: String(body.roundId), amount: Number(body.amount) });
                setAmount('');
                toast.success('Bid accepted.');
            }
            if (body.action === 'preferences') { toast.success('Ranking saved.'); void refresh(); }
            return true;
        } catch {
            setNotice('Outcome uncertain. Retry the same request before taking another action.'); setRetry(body);
            return false;
        } finally { pending.current = false; setBusy(false); }
    }, [admin, domainId, editionId, refresh, toast]);

    useEffect(() => { if (round?.settled || live?.complete) void refresh(); }, [round?.settled, live?.complete, refresh]);
    const own = round && !round.settled ? round.bids.find(bid => bid.alias === setup?.label) : undefined;
    const required = own ? own.amount + 1 : round && round.bids.length >= round.slots ? (round.bids.at(-1)?.amount ?? 9) + 1 : BASE_BID;
    const bid = amount === '' ? required : Number(amount);
    const remaining = deadline ? Math.max(0, deadline - (clock || Date.now() + offset)) : 0;
    const slot = live?.order.find(item => item.id === round?.statementId);
    const progress = live && auctionProgress(live);
    const statement = setup?.statements.find(item => item.id === slot?.id);
    const canBid = Boolean(setup?.leader && !setup.assignment && connected && deadline && remaining > 0 && !busy && !retry);
    const controlsLocked = busy || !connected || Boolean(retry);
    const status = live?.complete ? 'Complete' : round?.settled ? 'Settled' : round?.pausedMs != null ? 'Paused' : deadline ? remaining ? 'Bidding live' : 'Finalising' : round ? 'Preparation' : 'Awaiting opening';
    async function action(action: string, extra: Record<string, unknown> = {}) {
        if (!connected || retry) return;
        let reason: string | undefined;
        if (action === 'pause' || action === 'resume' || action === 'withdraw') {
            const answer = await dialog({ title: action === 'withdraw' ? 'Withdraw a team' : `${action === 'pause' ? 'Pause' : 'Resume'} domain auction`, description: 'Record the technical incident for the auction audit.', action: 'Confirm', field: { label: 'Reason', maxLength: 500 } });
            if (!answer) return;
            reason = answer;
        }
        await send({ action, revision: live?.revision ?? 0, requestId: crypto.randomUUID(), ...(reason ? { reason } : {}), ...extra });
    }
    const preparePrefs = setup?.leader && live && !live.complete && live.pass === 1 && (!round || !round.settled && round.deadline === null && round.pausedMs === null && live.sequence === 0) && !presentation;
    return <div className="hk hk-shell"><section className={admin ? 'hk-auction space-y-5' : 'hk-frame hk-auction space-y-5'}>
        <header className="hk-masthead"><div><p className="hk-kicker">Hackopoly / {code} {live ? `· pass ${live.pass}` : ''}</p><h1 className="hk-title">Live auction</h1></div><span className="hk-emblem" aria-hidden><Gavel /></span></header>
        {signedIn === false && !admin && <HackLink primary href={`/auth/login?redirect=${encodeURIComponent(`/hackopoly/editions/${code}/auction`)}`}>Sign in to your team</HackLink>}
        <p className="hk-notice" role="status">{notice}</p>
        {retry && <button className="hk-button" disabled={busy} onClick={() => void send(retry)}>Retry same request</button>}
        {(!presentation || live?.presentation) && <>
            <div className="hk-market"><div><p className="hk-kicker"><Radio size={14} className="mr-2 inline" />{connected ? 'Live connection' : 'Connecting or offline'}</p><h2 className="text-2xl font-semibold">{slot?.title ?? 'Domain auction board'}</h2><p className="hk-muted">{status}</p></div>
                <div className="hk-auction-clock" aria-label={deadline ? 'Time remaining' : status}>{deadline ? (remaining / 1000).toFixed(1) : round?.pausedMs != null ? 'Ⅱ' : '—'}</div></div>
            {statement && <details className="hk-card"><summary className="cursor-pointer">Read the active statement</summary><p className="my-2">{statement.summary}</p><Markdown>{statement.body}</Markdown></details>}
            {live && <div className="hk-auction-grid">
                <div className="hk-card space-y-3"><h2 className="text-2xl font-semibold">{round?.settled ? 'Round results' : 'Provisional winners'}</h2>
                    {round?.bids.length ? <ol>{round.bids.map((item, i) => <li className="hk-score" key={item.alias}><b>#{i + 1}</b><span>{item.alias}</span><b>{item.amount} pts</b></li>)}</ol> : <p className="hk-muted">No accepted bids yet.</p>}
                    <p>{round && !round.settled ? `${round.slots - round.bids.length} provisional slots open · ${required} minimum qualifying bid` : 'The host controls when the next round opens.'}</p></div>
                <div className="hk-card space-y-3"><h2 className="text-2xl font-semibold">Statement order and capacity</h2><ol>{live.order.map((s, i) => <li className="hk-score" key={s.id}><b>{i + 1}</b><span>{s.title}</span><span>{s.remaining}/{s.capacity}</span></li>)}</ol>
                    <details><summary>Capacity draw and tie-break commitment</summary><code className="break-all">{live.commitment}</code>{live.seed && <p className="break-all">Revealed seed: {live.seed}</p>}</details></div>
            </div>}
        </>}
        {presentation && !live?.presentation && <p className="hk-card">The organiser has not enabled presentation mode for this domain.</p>}
        {setup && !presentation && setup.statements.length > 0 && <details className="hk-card"><summary className="cursor-pointer font-semibold">All statements in your domain</summary>
            <div className="hk-auction-grid mt-4">{setup.statements.map(item => <article className="hk-card hk-deed space-y-2" key={item.id}>
                <p className="hk-kicker">{item.code} · {BASE_BID} point base</p><h2>{item.title}</h2><p className="hk-muted">{item.summary}</p>
                <details><summary className="cursor-pointer">Full statement</summary><Markdown>{item.body}</Markdown></details>
            </article>)}</div>
        </details>}
        {setup && !presentation && <div className="hk-card space-y-4"><h2 className="text-2xl font-semibold">{setup.label} · Your position</h2>
            <dl className="hk-wallet"><div><dt>Available</dt><dd>{setup.wallet - (own?.amount ?? 0)}</dd></div><div><dt>Reserved</dt><dd>{own?.amount ?? 0}</dd></div><div><dt>{setup.assignment ? 'Confirmed multiplier' : 'Estimated if you win'}</dt><dd>{(setup.assignment?.multiplier ?? multiplier(Math.max(BASE_BID, Number.isFinite(bid) ? bid : BASE_BID))).toFixed(3)}×</dd></div></dl>
            {setup.assignment ? <p>Final allocation: <strong>{setup.assignment.title}</strong> · {setup.assignment.paid} points paid</p> : own ? <p>You are provisionally winning at {own.amount} points.</p> : round && !round.settled && lastAccepted?.roundId === round.id ? <p className="hk-tag">Outbid · {lastAccepted.amount} points released</p> : <p className="hk-muted">No points are reserved unless your bid is in a winning slot.</p>}
            {!setup.assignment && setup.leader && <form className="hk-actions" onSubmit={(event: FormEvent) => { event.preventDefault(); if (canBid && round) void send({ action: 'bid', roundId: round.id, amount: bid, teamHint: setup.teamId, requestId: crypto.randomUUID() }); }}>
                <label className="grid gap-1">Bid amount<NumericInput className="hk-input" min={required} max={setup.wallet} placeholder={String(required)} draft={amount} onChange={event => setAmount(event.target.value)} onBlur={event => setAmount(event.currentTarget.value)} /></label>
                <button type="button" className="hk-button" onClick={() => setAmount(String(required))} disabled={!canBid || required > setup.wallet}>Minimum</button>
                <button type="button" className="hk-button" onClick={() => setAmount(String(Math.min(setup.wallet, required + 5)))} disabled={!canBid || required > setup.wallet}>Minimum + 5</button>
                <button className="hk-button" data-primary disabled={!canBid || bid < required || bid > setup.wallet || !Number.isInteger(bid)}>{busy ? 'Sending…' : 'Place bid'}</button>
            </form>}
        </div>}
        {preparePrefs && <form className="hk-card space-y-3" onSubmit={event => {
            event.preventDefault(); const form = new FormData(event.currentTarget); const rankings = [0, 1, 2, 3].map(i => form.get(`rank${i}`));
            if (new Set(rankings).size !== 4) { setNotice('Choose a different statement for each rank.'); return; }
            void send({ action: 'preferences', rankings, requestId: crypto.randomUUID() });
        }}><h2 className="text-xl font-semibold">Private fallback rankings</h2><p className="hk-muted">Rank all four statements before the first pass begins.</p>
            {[0, 1, 2, 3].map(i => <label className="grid gap-1" key={i}>Choice {i + 1}<select required name={`rank${i}`} className="hk-input" defaultValue={setup.preferences?.[i] ?? ''}><option value="">Select a statement</option>{live.order.map(slot => <option key={slot.id} value={slot.id}>{slot.title}</option>)}</select></label>)}
            <button className="hk-button" disabled={busy || !connected}>Save ranking</button></form>}
        {admin && !presentation && <div className="hk-actions">
            {!live && <button className="hk-button" disabled={controlsLocked} onClick={() => void action('prepare')}>Publish capacity draw</button>}
            {live && !live.complete && <>
                {progress?.next && <button className="hk-button" disabled={controlsLocked} onClick={() => void action('preview')}>{progress.next.pass !== live.pass ? 'Prepare second pass' : 'Prepare next round'}</button>}
                {round && !round.settled && !deadline && round.pausedMs === null && <button className="hk-button" data-primary disabled={controlsLocked} onClick={() => void action('start')}>Open five-second bidding</button>}
                {deadline && remaining > 0 && <button className="hk-button" disabled={controlsLocked} onClick={() => void action('pause')}>Pause round</button>}
                {round?.pausedMs != null && <button className="hk-button" disabled={controlsLocked} onClick={() => void action('resume')}>Resume round</button>}
                {progress?.canAllocate && <button className="hk-button" disabled={controlsLocked} onClick={() => void action('allocate')}>Finalise remaining allocations</button>}
                {(!deadline || round?.settled) && <form className="hk-actions" onSubmit={event => { event.preventDefault(); void action('withdraw', { teamId: new FormData(event.currentTarget).get('teamId') }); }}>
                    <label className="grid gap-1">Team record ID<input className="hk-input" name="teamId" required /></label><button className="hk-button" disabled={controlsLocked}>Withdraw team</button>
                </form>}
                <button className="hk-button" disabled={controlsLocked} onClick={() => void action('presentation', { enabled: !live.presentation })}>{live.presentation ? 'Disable' : 'Enable'} presentation</button>
            </>}
        </div>}
    </section></div>;
}
