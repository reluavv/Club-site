'use client';

import Link from 'next/link';

import { useCallback, useEffect, useRef, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { onIdTokenChanged } from 'firebase/auth';
import { Gavel, Radio } from 'lucide-react';
import { auth, db } from '@/lib/firebase';
import { getAuthHeaders } from '@/lib/authHeaders';
import { useActionDialog } from '@/components/ui/ActionDialog';
import { useToast } from '@/components/ui/Toast';
import Markdown from '@/components/ui/Markdown';
import { auctionProgress, BASE_BID, BID_INCREMENTS, IDLE_MS, OPENING_BID_BASE, bidBase, canClaimOpeningSlot, multiplier, type Auction } from '@/lib/hackopoly/auctionLogic';
import { teamLabel, type TeamOption } from '@/lib/hackopoly/adminPresentation';
import { ParticipantSkeleton, HackLink } from './Editorial';

type Setup = { editionId: string; domainId: string; teamId: string; serverNow: number; label: string; hackopolyTeamId: string | null; leader: boolean; wallet: number; preferences: string[] | null;
    assignment: { statementId: string; title: string; paid: number; multiplier: number; method: string } | null;
    statements: { id: string; code: string; title: string; summary: string; body: string }[] };
type Live = Omit<Auction, 'round'> & { round: (Omit<NonNullable<Auction['round']>, 'bids'> & { bids: { alias: string; hackopolyTeamId: string | null; amount: number; seq: number }[] }) | null };
type Props = { code: string; admin?: { editionId: string; domainId: string }; presentation?: boolean; teams?: TeamOption[]; onProgress?: (domain: string, status: string) => void };
function RoundClock({ deadline, offset, paused }: { deadline: number | null; offset: number; paused: boolean }) {
    const read = () => deadline ? Math.max(0, deadline - Date.now() - offset) : 0;
    const [remaining, setRemaining] = useState(read);
    useEffect(() => {
        if (!deadline) return;
        const update = () => setRemaining(Math.max(0, deadline - Date.now() - offset));
        update();
        const interval = setInterval(update, 100);
        return () => clearInterval(interval);
    }, [deadline, offset]);
    return <div><div className="hk-auction-clock" aria-label={deadline ? 'Time remaining' : paused ? 'Paused' : 'No active countdown'}>{deadline ? (remaining / 1000).toFixed(1) : paused ? 'Ⅱ' : '—'}</div>{deadline && <span className="hk-muted">seconds left</span>}</div>;
}

export default function AuctionRoom({ code, admin, presentation = false, teams = [], onProgress }: Props) {
    const [setup, setSetup] = useState<Setup | null>(null);
    const [live, setLive] = useState<Live | null>(null);
    const [connected, setConnected] = useState(false);
    const [signedIn, setSignedIn] = useState<boolean | null>(null);
    const [notice, setNotice] = useState('');
    const [busy, setBusy] = useState(false);
    const [lastAccepted, setLastAccepted] = useState<{ roundId: string; amount: number } | null>(null);
    const [expiredDeadline, setExpiredDeadline] = useState<number | null>(null);
    const [offset, setOffset] = useState(0);
    const [withdrawn, setWithdrawn] = useState<string[]>([]);
    const [retry, setRetry] = useState<Record<string, unknown> | null>(null);
    const pending = useRef(false);

    const dialog = useActionDialog();
    const toast = useToast();
    const editionId = admin?.editionId ?? setup?.editionId;
    const domainId = admin?.domainId ?? setup?.domainId;
    const refresh = useCallback(async () => {
        const uid = auth.currentUser?.uid;
        if (!uid) return;
        try {
            const headers = await getAuthHeaders();
            if (!headers) return;
            const started = Date.now();
            const res = await fetch(admin?.editionId ? '/api/admin/hackopoly/auction' : `/api/hackopoly/auction?code=${encodeURIComponent(code)}`, { headers, cache: 'no-store' });
            const received = Date.now();
            const result = await res.json();
            if (auth.currentUser?.uid !== uid) return;
            if (!res.ok) { setNotice(result.error); return; }
            if (!admin?.editionId) setSetup(result);
            // Midpoints of both sides exclude server-side Firebase/transaction time.
            // Do not mistake a slow setup read for a fast client clock.
            setOffset((result.serverNow + (result.serverReceivedAt ?? result.serverNow)) / 2 - (received + started) / 2);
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
        const timer = setTimeout(() => setExpiredDeadline(deadline), Math.max(0, deadline - Date.now() - offset));
        return () => clearTimeout(timer);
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
    const highest = bidBase(round);
    const openingAvailable = round && canClaimOpeningSlot(round, Boolean(own));
    const minimum = openingAvailable ? BASE_BID : highest + 1;
    const waitingForAcceptedBid = lastAccepted?.roundId === round?.id && (lastAccepted?.amount ?? 0) > highest;
    const remaining = deadline && expiredDeadline !== deadline ? Math.max(0, deadline - Date.now() - offset) : 0;
    const slot = live?.order.find(item => item.id === round?.statementId);
    const progress = live && auctionProgress(live);
    const statement = setup?.statements.find(item => item.id === slot?.id);
    const canBid = Boolean(setup?.leader && !setup.assignment && connected && deadline && remaining > 0 && round && round.slots > 0 && !waitingForAcceptedBid && !busy && !retry);
    const currentMultiplier = setup?.assignment?.multiplier ?? (own ? multiplier(own.amount) : null);
    const controlsLocked = busy || !connected || Boolean(retry);
    const status = live?.complete ? 'Complete' : round?.settled ? 'Settled' : round?.pausedMs != null ? 'Paused' : deadline ? remaining ? 'Bidding live' : 'Finalising' : round ? 'Preparation' : 'Awaiting opening';
    useEffect(() => { if (admin && domainId && connected) onProgress?.(domainId, live ? status : 'Not started'); }, [admin, connected, domainId, live, onProgress, status]);
    async function action(action: string, extra: Record<string, unknown> = {}) {
        if (!connected || retry) return;
        let reason: string | undefined;
        if (action === 'pause' || action === 'resume' || action === 'withdraw') {
            const answer = await dialog({ title: action === 'withdraw' ? 'Withdraw a team' : `${action === 'pause' ? 'Pause' : 'Resume'} domain auction`, description: 'Record the technical incident for the auction audit.', action: 'Confirm', field: { label: 'Reason', maxLength: 500 } });
            if (!answer) return;
            reason = answer;
        }
        const saved = await send({ action, revision: live?.revision ?? 0, requestId: crypto.randomUUID(), ...(reason ? { reason } : {}), ...extra });
        if (saved && action === 'withdraw' && typeof extra.teamId === 'string') {
            const teamId = extra.teamId;
            setWithdrawn(current => [...current, teamId]);
            toast.success('Team withdrawn from this domain.');
        }
    }
    const preparePrefs = setup?.leader && live && !live.complete && live.pass === 1 && (!round || !round.settled && round.deadline === null && round.pausedMs === null && live.sequence === 0) && !presentation;
    const place = (amount: number, opening = false) => {
        if (!setup || !canBid || !round || !deadline || amount > setup.wallet || Date.now() + offset >= deadline) return;
        void send({ action: 'bid', roundId: round.id, expectedHighest: highest, amount, teamHint: setup.teamId, requestId: crypto.randomUUID(), ...(opening ? { opening: true } : {}) });
    };
    return <div className={admin ? "hk hk-shell" : "hk hk-shell hk-participant"}><section className={admin ? 'hk-auction space-y-5' : 'hk-frame hk-auction space-y-5'}>
        <header className={admin ? 'hk-masthead' : 'hk-page-heading'}><div>{!admin && <Link className="hk-back" href={`/hackopoly/editions/${code}/dashboard`}>← Team dashboard</Link>}<h1 className="hk-title">Live auction</h1></div>{admin && <span className="hk-emblem" aria-hidden><Gavel /></span>}</header>
        {signedIn === false && !admin && <HackLink primary href={`/auth/login?redirect=${encodeURIComponent(`/hackopoly/editions/${code}/auction`)}`}>Sign in to your team</HackLink>}
        <p className="hk-notice" role="status">{notice}</p>
        {admin && !presentation && live && <p className="hk-muted">Pass {live.pass} of 2 · {live.order.reduce((sum, item) => sum + item.capacity - item.remaining, 0)} of {live.order.reduce((sum, item) => sum + item.capacity, 0)} statement slots filled</p>}
        {!admin && signedIn && !setup && notice && <button className="hk-button" onClick={() => { setNotice(''); void refresh(); }}>Retry loading auction</button>}
        {retry && <button className="hk-button" disabled={busy} onClick={() => void send(retry)}>Retry same request</button>}
        {setup?.hackopolyTeamId && <p className="hk-kicker">Hackopoly Team ID: {setup.hackopolyTeamId}</p>}
        {!admin && signedIn !== false && !setup && !notice && <ParticipantSkeleton label="Loading auction room" />}
        {(!presentation || live?.presentation) && (admin || setup) && <>
            <div className={admin ? 'hk-market' : 'hk-auction-round'}><div><p className="hk-kicker"><Radio size={14} className="mr-2 inline" />{admin ? connected ? 'Live connection' : 'Connecting or offline' : connected ? status : 'Connecting or offline'}</p><h2>{slot?.title ?? 'Waiting for the next problem'}</h2>{admin && <p className="hk-muted">{status}</p>}{statement && <p className="hk-muted">{statement.summary}</p>}</div>
                <RoundClock key={deadline} deadline={deadline} offset={offset} paused={round?.pausedMs != null} /></div>
            {statement && <details className="hk-disclosure"><summary>Read full problem</summary><Markdown>{statement.body}</Markdown></details>}
            {setup && !presentation && <div className={admin ? "hk-card space-y-4" : "hk-bid-panel"}><h2>{setup.assignment ? 'Your problem' : 'Your bid'}</h2>
            <dl className="hk-facts hk-bid-facts"><div><dt>Available</dt><dd>{setup.wallet - (own?.amount ?? 0)} pts</dd></div><div><dt>Reserved</dt><dd>{own?.amount ?? 0} pts</dd></div>
                <div><dt>{highest === OPENING_BID_BASE ? 'Opening price' : 'Highest bid'}</dt><dd>{highest === OPENING_BID_BASE ? BASE_BID : highest} pts</dd></div>
                <div><dt>{setup.assignment ? 'Final multiplier' : 'Bid multiplier'}</dt><dd>{currentMultiplier !== null ? `${currentMultiplier.toFixed(3)}×` : '—'}</dd></div></dl>
            {setup.assignment ? <p>Final allocation: <strong>{setup.assignment.title}</strong> · {setup.assignment.paid} points paid</p> : own ? <p>You’re in a winning spot at {own.amount} points. That can change before bidding closes.</p> : round && !round.settled && !waitingForAcceptedBid && lastAccepted?.roundId === round.id ? <p className="hk-tag">Outbid · {lastAccepted.amount} points released</p> : <p className="hk-muted">{!connected ? 'Waiting for a live connection.' : !setup.leader ? 'Your team captain places bids.' : !deadline ? 'Wait for the organiser to open bidding.' : remaining ? `Choose an increment to bid. An accepted bid resets the timer to ${IDLE_MS / 1000} seconds.` : 'Bidding has closed for this round.'}</p>}
            {!setup.assignment && setup.leader && <>
                {openingAvailable && <button type="button" className="hk-button hk-opening" data-primary disabled={!canBid || setup.wallet < BASE_BID} onClick={() => place(BASE_BID, true)}>Take an opening slot · 10 pts</button>}
                <div className="hk-bid-options" role="group" aria-label="Bid increments">
                    {BID_INCREMENTS.map(increment => {
                        const total = highest + increment;
                        return <button key={increment} type="button" className="hk-button" data-primary disabled={!canBid || highest === OPENING_BID_BASE || total > setup.wallet}
                            aria-label={`+${increment}: bid ${total} points`}
                            onClick={() => place(total)}><strong>+{increment}</strong><small>{highest === OPENING_BID_BASE ? '—' : `${total} pts`}</small></button>;
                    })}
                </div>
                {canBid && minimum > setup.wallet && <p className="hk-muted">Not enough points to raise the bid.</p>}
            </>}

        </div>}
            {round && <section className="hk-live-panel"><header><h2>{round.settled ? 'Round results' : 'Provisional winners'}</h2>{!round.settled && <span className="hk-meta">{round.slots - round.bids.length} of {round.slots} slots open</span>}</header>
                    {round?.bids.length ? <ol>{round.bids.map((item, i) => {
                        const team = admin && !presentation ? teams.find(team => team.label === item.alias) : undefined;
                        return <li className="hk-score" key={item.alias}><b>#{i + 1}</b><span>{(item.hackopolyTeamId ?? team?.hackopolyTeamId) && <span className="hk-tag mr-2">{item.hackopolyTeamId ?? team?.hackopolyTeamId}</span>}{team?.name ?? (item.hackopolyTeamId ? null : item.alias)}{team?.captain && <small className="block hk-muted">Captain: {team.captain}</small>}</span><b>{item.amount} pts</b></li>;
                    })}</ol> : <p className="hk-muted">No accepted bids yet.</p>}
            </section>}
            {live && <details className="hk-disclosure" open={Boolean(admin || presentation) || undefined}><summary>{round?.settled ? 'Round results and auction details' : 'Live bids and auction details'}</summary>
                <div className="space-y-3"><h2 className="text-2xl font-semibold">Statement order and capacity</h2><ol>{live.order.map((s, i) => <li className="hk-score" key={s.id}><b>{i + 1}</b><span>{s.title}</span><span>{s.remaining}/{s.capacity}</span></li>)}</ol>
                    <details><summary>Capacity draw and tie-break commitment</summary><code className="break-all">{live.commitment}</code>{live.seed && <p className="break-all">Revealed seed: {live.seed}</p>}</details></div>
            </details>}
        </>}
        {presentation && !live?.presentation && <p className="hk-card">The organiser has not enabled presentation mode for this domain.</p>}
        {setup && !presentation && setup.statements.length > 0 && <details className="hk-card"><summary className="cursor-pointer font-semibold">All statements in your domain</summary>
            <div className="hk-auction-grid mt-4">{setup.statements.map(item => <article className="hk-card hk-deed space-y-2" key={item.id}>
                <p className="hk-kicker">{item.code} · {BASE_BID} point base</p><h2>{item.title}</h2><p className="hk-muted">{item.summary}</p>
                <details><summary className="cursor-pointer">Full statement</summary><Markdown>{item.body}</Markdown></details>
            </article>)}</div>
        </details>}
        {preparePrefs && <form className="hk-card space-y-3" onSubmit={event => {
            event.preventDefault(); const form = new FormData(event.currentTarget); const rankings = [0, 1, 2, 3].map(i => form.get(`rank${i}`));
            if (new Set(rankings).size !== 4) { setNotice('Choose a different statement for each rank.'); return; }
            void send({ action: 'preferences', rankings, requestId: crypto.randomUUID() });
        }}><h2 className="text-xl font-semibold">Rank your backup choices</h2><p className="hk-muted">Choose your favourites before bidding starts. We use this list if you don’t win a problem.</p>
            {[0, 1, 2, 3].map(i => <label className="grid gap-1" key={i}>Choice {i + 1}<select required name={`rank${i}`} className="hk-input" defaultValue={setup.preferences?.[i] ?? ''}><option value="">Select a statement</option>{live.order.map(slot => <option key={slot.id} value={slot.id}>{slot.title}</option>)}</select></label>)}
            <button className="hk-button" disabled={busy || !connected}>Save ranking</button></form>}
        {admin && !presentation && <div className="hk-actions">
            {!live && <button className="hk-button" disabled={controlsLocked} onClick={() => void action('prepare')}>Publish capacity draw</button>}
            {live && !live.complete && <>
                {progress?.next && <button className="hk-button" disabled={controlsLocked} onClick={() => void action('preview')}>{progress.next.pass !== live.pass ? 'Prepare second pass' : 'Prepare next round'}</button>}
                {round && !round.settled && !deadline && round.pausedMs === null && <button className="hk-button" data-primary disabled={controlsLocked} onClick={() => void action('start')}>Open {IDLE_MS / 1000}-second bidding</button>}
                {deadline && remaining > 0 && <button className="hk-button" disabled={controlsLocked} onClick={() => void action('pause')}>Pause round</button>}
                {round?.pausedMs != null && <button className="hk-button" disabled={controlsLocked} onClick={() => void action('resume')}>Resume round</button>}
                {progress?.canAllocate && <button className="hk-button" disabled={controlsLocked} onClick={() => void action('allocate')}>Finalise remaining allocations</button>}
                {(!deadline || round?.settled) && <form className="hk-actions" onSubmit={event => { event.preventDefault(); void action('withdraw', { teamId: new FormData(event.currentTarget).get('teamId') }); }}>
                    <label className="grid gap-1">Team to withdraw<select name="teamId" className="hk-input" required defaultValue=""><option value="">Choose a team in this domain</option>{teams.filter(team => !withdrawn.includes(team.id)).map(team => <option key={team.id} value={team.id}>{teamLabel(team)}</option>)}</select></label><button className="hk-button" disabled={controlsLocked || !teams.some(team => !withdrawn.includes(team.id))}>Withdraw team</button>
                </form>}
                <button className="hk-button" disabled={controlsLocked} onClick={() => void action('presentation', { enabled: !live.presentation })}>{live.presentation ? 'Disable' : 'Enable'} presentation</button>
            </>}
        </div>}
    </section></div>;
}
