'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowUpRight, Coins, Layers3, Trophy } from 'lucide-react';
import { onIdTokenChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { getAuthHeaders } from '@/lib/authHeaders';
import { useActionDialog } from '@/components/ui/ActionDialog';
import Markdown from '@/components/ui/Markdown';
import { editionPath } from '@/lib/hackopoly/logic';
import { StageTrack } from './Editorial';
import LiveStandings from './LiveStandings';
import type { Stage } from '@/lib/hackopoly/model';

type Statement = { id: string; code: string; title: string; summary: string; body: string; price: number; priceVersion: number | null; count: number | null; interested: boolean; held: boolean; soldOut: boolean };
type View = 'dashboard' | 'statements' | 'leaderboard';
type Dashboard = {
    editionId: string; now: number; edition: { name: string; stage: Stage; status: string; liveAuction: boolean; cancelled: boolean; stageEndsAt: number | null; paused: boolean; domains: { id: string; name: string }[] };
    team: { label: string; name: string; domainId: string | null; revision: number; wallet: number | null; board: number | null; initialWallet: number | null; rank: number | null; spent: number; boardNet: number | null; auction?: { title: string; paid: number; multiplier: number } | null };
    actions: { domain: boolean; purchase: boolean; interest: boolean; withdrawal: boolean; interestRequired: boolean };
    statements: Statement[];
    history: { id: string; type: string; account: string; amount: number; balanceAfter: number; createdAt: number }[];
    nextHistory: string | null;
    purchases: { id: string; title: string; price: number; reversed: boolean }[];
    leaderboard: { label: string; rank: number; name: string; points: number }[] | null;
    leaderboardVisible: boolean; result: { total?: number; idea?: number; final?: number; boardComponent?: number } | null;
};
function Countdown({ endsAt, now }: { endsAt: number; now: number }) {
    const [remaining, setRemaining] = useState(Math.max(0, Math.ceil((endsAt - now) / 1000)));
    useEffect(() => {
        const local = Date.now();
        const timer = setInterval(() => setRemaining(Math.max(0, Math.ceil((endsAt - now - (Date.now() - local)) / 1000))), 1000);
        return () => clearInterval(timer);
    }, [endsAt, now]);
    return <span>{remaining ? `${Math.floor(remaining / 60)}m ${remaining % 60}s remaining` : 'Window closed; awaiting organiser action'}</span>;
}
export default function TeamHub({ code, view }: { code: string; view: View }) {
    const [data, setData] = useState<Dashboard | null>(null);
    const [message, setMessage] = useState('Checking team access…');
    const [busy, setBusy] = useState(false);
    const [signedIn, setSignedIn] = useState<boolean | null>(null);
    const [history, setHistory] = useState<{ code: string; name: string }[]>([]);
    const [older, setOlder] = useState<{ rows: Dashboard['history']; next: string | null } | null>(null);
    const [historyBusy, setHistoryBusy] = useState(false);
    const [retry, setRetry] = useState<{ route: string; body: Record<string, unknown> } | null>(null);
    const inFlight = useRef(false);
    const controller = useRef<AbortController | null>(null);
    const confirm = useActionDialog();
    const router = useRouter();
    const path = editionPath(code);
    const refresh = useCallback(async () => {
        const next = new AbortController();
        controller.current?.abort();
        controller.current = next;
        try {
            const headers = await getAuthHeaders();
            if (next.signal.aborted || !headers) return;
            const res = await fetch(`/api/hackopoly/me?code=${encodeURIComponent(code)}&view=${view}`, { cache: 'no-store', headers, signal: next.signal });
            const result = await res.json();
            if (next.signal.aborted) return;
            if (!res.ok) { setData(null); setMessage(result.error ?? 'Unable to load this team.'); return; }
            setData(result);
        } catch { if (!next.signal.aborted) { setData(null); setMessage('Could not reach Hackopoly. Check your connection and refresh.'); } }
    }, [code, view]);
    useEffect(() => {
        const unsubscribe = onIdTokenChanged(auth, user => {
            setSignedIn(Boolean(user));
            if (user) {
                void refresh();
                void getAuthHeaders().then(async headers => {
                    if (!headers) return;
                    const response = await fetch('/api/hackopoly/editions', { headers, cache: 'no-store' });
                    if (response.ok && auth.currentUser?.uid === user.uid) setHistory((await response.json()).rows);
                }).catch(() => {});
            } else { controller.current?.abort(); setData(null); setRetry(null); setOlder(null); setHistory([]); setMessage('Sign in with your verified team account.'); }
        });
        const visible = () => { if (!document.hidden && auth.currentUser) void refresh(); };
        document.addEventListener('visibilitychange', visible);
        window.addEventListener('online', visible);
        return () => { unsubscribe(); controller.current?.abort(); document.removeEventListener('visibilitychange', visible); window.removeEventListener('online', visible); };
    }, [refresh]);
    async function loadHistory() {
        const cursor = older ? older.next : data?.nextHistory;
        const uid = auth.currentUser?.uid;
        if (!cursor || !uid || historyBusy) return;
        setHistoryBusy(true);
        try {
            const headers = await getAuthHeaders();
            if (!headers) return;
            const res = await fetch(`/api/hackopoly/me?code=${encodeURIComponent(code)}&view=dashboard&ledgerCursor=${encodeURIComponent(cursor)}`, { headers, cache: 'no-store' });
            if (auth.currentUser?.uid !== uid) return;
            if (!res.ok) { setOlder(null); await refresh(); return; }
            const page: Dashboard = await res.json();
            if (auth.currentUser?.uid !== uid) return;
            setOlder(prior => ({ rows: [...(prior?.rows ?? []), ...page.history], next: page.nextHistory }));
        } catch { setMessage('Older point activity could not be loaded. Try again.'); }
        finally { setHistoryBusy(false); }
    }
    const live = data?.edition.status === 'published' && !data.edition.cancelled && data.edition.stage !== 'completed';
    useEffect(() => {
        if (!live || (view === 'leaderboard' && data?.edition.liveAuction)) return;
        const interval = setInterval(() => { if (!document.hidden) void refresh(); }, 12000);
        return () => clearInterval(interval);
    }, [data?.edition.liveAuction, live, refresh, view]);
    const deadline = data?.edition.stageEndsAt;
    const serverNow = data?.now;
    useEffect(() => {
        if (!live || !deadline || !serverNow || deadline <= serverNow) return;
        const timer = setTimeout(() => { if (!document.hidden) void refresh(); }, Math.min(2_147_483_647, deadline - serverNow + 250));
        return () => clearTimeout(timer);
    }, [deadline, live, refresh, serverNow]);
    async function send(route: string, body: Record<string, unknown>) {
        if (inFlight.current) return;
        inFlight.current = true;
        setBusy(true); setMessage('');
        const uid = auth.currentUser?.uid;
        try {
            const headers = await getAuthHeaders();
            if (!headers || !uid) return;
            const res = await fetch(`/api/hackopoly/${route}`, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
            if (auth.currentUser?.uid !== uid) return;
            if (res.status >= 500) throw new Error('Write outcome is unknown.');
            const result = await res.json();
            setRetry(null);
            setMessage(res.ok ? route === 'purchase' ? 'Statement secured. Your wallet has been updated.' : route === 'interest' ? result.active ? 'Interest recorded for your team.' : 'Interest withdrawn.' : 'Team domain saved.' : result.error ?? 'The action was rejected.');
        } catch {
            if (auth.currentUser?.uid !== uid) return;
            setRetry({ route, body });
            setMessage('The outcome could not be confirmed. Refreshing team data; retry the same request if needed.');
        } finally { await refresh(); inFlight.current = false; setBusy(false); }
    }
    function submit(route: string, params: Record<string, unknown>) {
        if (!data || busy || retry) return;
        return send(route, { ...params, editionId: data.editionId, requestId: crypto.randomUUID() });
    }
    async function purchase(statement: Statement) {
        if (!data || data.team.wallet === null || !statement.priceVersion) return;
        const answer = await confirm({ title: `Buy ${statement.title}?`, description: `Price: ${statement.price} points.
Balance now: ${data.team.wallet}.
Balance after: ${data.team.wallet - statement.price}.`, action: 'Buy statement' });
        if (answer !== null) await submit('purchase', { statementId: statement.id, expectedPrice: statement.price, priceVersion: statement.priceVersion });
    }
    return <div className="hk hk-shell"><section className="hk-frame space-y-6">
        <header className="hk-masthead">
            <div><Link className="hk-kicker hk-back" href={path}><ArrowUpRight aria-hidden size={14} /> Edition information</Link>
                <p className="hk-kicker hk-muted">{data?.edition.name ?? 'Hackopoly'} / {code}</p>
                <h1 className="hk-title">{view === 'dashboard' ? 'Team dashboard' : view === 'statements' ? 'Statements' : 'Leaderboard'}</h1></div>
            <span className="hk-emblem" aria-hidden>{view === 'dashboard' ? <Coins /> : view === 'statements' ? <Layers3 /> : <Trophy />}</span>
        </header>
        <p className="hk-notice hk-muted" role="status">{data && message === 'Checking team access…' ? '' : message}</p>
        {signedIn && !data && <button className="hk-button" type="button" onClick={() => void refresh()}>Retry loading team</button>}
        {signedIn === false && <Link href={`/auth/login?redirect=${encodeURIComponent(`${path}/dashboard`)}`} className="hk-button" data-primary>Sign in</Link>}
        {retry && <button type="button" className="hk-button" disabled={busy} onClick={() => void send(retry.route, retry.body)}>Retry the same request</button>}
        {history.length > 1 && <label className="grid max-w-md gap-2">Your Hackopoly editions<select className="hk-input" value={code} onChange={event => router.push(`${editionPath(event.target.value)}/dashboard`)}>
            {!history.some(edition => edition.code === code) && <option value={code}>{code}</option>}
            {history.map(edition => <option value={edition.code} key={edition.code}>{edition.name} ({edition.code})</option>)}
        </select></label>}
        {data && <>
            <nav aria-label="Edition team tools" className="hk-nav">
                <Link aria-current={view === 'dashboard' ? 'page' : undefined} className="hk-button" href={`${path}/dashboard`}>Dashboard</Link>
                <Link aria-current={view === 'statements' ? 'page' : undefined} className="hk-button" href={`${path}/statements`}>Statements</Link>
                {data.edition.liveAuction && <Link className="hk-button" href={`${path}/auction`}>Live auction</Link>}
                {data.leaderboardVisible && <Link aria-current={view === 'leaderboard' ? 'page' : undefined} className="hk-button" href={`${path}/leaderboard`}>Leaderboard</Link>}
            </nav>
            <div className="hk-card space-y-3">
                <p className="hk-kicker">{data.team.label} · {data.edition.cancelled ? 'Cancelled' : data.edition.stage.replaceAll('_', ' ')}</p>
                <h2 className="my-2 text-2xl font-semibold">{data.team.name}</h2>
                <p>{data.edition.domains.find(d => d.id === data.team.domainId)?.name ?? 'No domain selected'}</p>
                {data.team.wallet !== null && <dl className="hk-wallet" aria-label="Points wallet">
                    <div><dt>Available points</dt><dd>{data.team.wallet}</dd></div>
                    <div><dt>Starting wallet</dt><dd>{data.team.initialWallet}</dd></div>
                    <div><dt>Spent on active allocations</dt><dd>{data.team.spent}</dd></div>
                    <div><dt>Board points</dt><dd>{data.team.board}</dd></div>
                    {view === 'dashboard' && <div><dt>Net board points earned</dt><dd>{data.team.boardNet}</dd></div>}
                    {data.team.rank ? <div><dt>Live rank</dt><dd>#{data.team.rank}</dd></div> : null}
                </dl>}
                {data.edition.paused ? <p>Stage paused</p> : data.edition.stageEndsAt && <Countdown key={data.edition.stageEndsAt} endsAt={data.edition.stageEndsAt} now={data.now} />}
            </div>
            {!data.edition.cancelled && <StageTrack stage={data.edition.stage} />}
            {view === 'dashboard' && <div className="hk-card space-y-4">
                {data.actions.domain && <form className="flex flex-wrap items-end gap-3" onSubmit={event => {
                    event.preventDefault(); const selected = new FormData(event.currentTarget).get('domain');
                    void submit('domain', { domainId: selected, teamRevision: data.team.revision });
                }}><label className="grid gap-2">Team domain<select className="hk-input" name="domain" defaultValue={data.team.domainId ?? ''} required><option value="">Choose a domain</option>{data.edition.domains.map(d => <option value={d.id} key={d.id}>{d.name}</option>)}</select></label>
                <button className="hk-button" data-primary disabled={busy || Boolean(retry)}>Save domain</button></form>}
                {data.result?.total !== undefined && <p>Final score: {data.result.total.toFixed(2)} · Idea: {data.result.idea} · Final evaluation: {data.result.final} · Board contribution: {data.result.boardComponent?.toFixed(2)}</p>}
                {data.team.auction && <div className="hk-market"><div><p className="hk-kicker">Current allocation</p><p><strong>{data.team.auction.title}</strong> · {data.team.auction.paid} points paid</p></div>
                    <span className="hk-tag">{data.team.auction.multiplier.toFixed(3)}× multiplier</span></div>}
                <h2 className="text-2xl font-semibold">{data.team.auction ? 'Original payment history' : 'Statement purchases'}</h2>
                {data.purchases.length ? <ul className="list-disc pl-5">{data.purchases.map(row => <li key={row.id}>{row.title}: {row.price} points{row.reversed ? ' (refunded)' : ''}</li>)}</ul> : <p>No purchases yet.</p>}
                <h2 className="text-2xl font-semibold">Recent point activity</h2>
                {data.history.length ? <ul className="space-y-2">{[...new Map([...data.history, ...(older?.rows ?? [])].map(row => [row.id, row])).values()].map(row => <li key={row.id} className="hk-ledger-row py-2">{row.type.replaceAll('_', ' ')} · {row.account} {row.amount > 0 ? '+' : ''}{row.amount} · balance {row.balanceAfter}</li>)}</ul> : <p>No point changes yet.</p>}
                {(older ? older.next : data.nextHistory) && <button className="hk-button" disabled={historyBusy} onClick={() => void loadHistory()}>{historyBusy ? 'Loading history…' : 'Load older activity'}</button>}
            </div>}
            {view === 'statements' && <aside className="hk-market" aria-label="Bidding status">
                <div><p className="hk-kicker">Problem market</p><p className="hk-muted">{data.actions.interest ? 'Mark the statements your team is interested in. Indicative prices may change before purchases open.' : data.actions.purchase ? 'Prices are final. Confirm a purchase to allocate a statement and debit your team wallet.' : 'Browse available statements. Only authorised team members can bid while a window is open.'}</p></div>
                <span className="hk-tag" data-active={data.actions.interest || data.actions.purchase || undefined}>{data.actions.interest ? 'Interest open' : data.actions.purchase ? 'Purchases open' : data.edition.paused ? 'Paused' : 'Read only'}</span>
            </aside>}
            {view === 'statements' && (data.statements.length ? <div className="hk-statements">{data.statements.map(statement => <article key={statement.id} className="hk-card hk-deed space-y-4">
                <div className="hk-actions hk-deed-meta"><span className="hk-kicker">Statement {statement.code}</span>{statement.count !== null && <span className="hk-tag">{statement.count} interested {statement.count === 1 ? 'team' : 'teams'}</span>}</div>
                <p className="hk-price"><strong>{statement.price}</strong><span>{statement.priceVersion ? 'Final price' : 'Indicative price'} · points</span></p>
                <h2>{statement.title}</h2><p className="hk-muted">{statement.summary}</p>
                <details><summary className="cursor-pointer">Read full statement</summary><Markdown className="mt-3">{statement.body}</Markdown></details>
                {statement.held ? <p>Assigned to your team</p> : <div className="flex flex-wrap gap-3">
                    {data.actions.interest && (!statement.interested || data.actions.withdrawal) && <button type="button" className="hk-button" disabled={busy || Boolean(retry)} onClick={() => void submit('interest', { statementId: statement.id, active: !statement.interested })}>{statement.interested ? 'Withdraw interest' : 'Show interest'}</button>}
                    {statement.interested && <p className="self-center">Interest recorded</p>}
                    {data.actions.purchase && statement.priceVersion && <button type="button" className="hk-button" data-primary disabled={busy || Boolean(retry) || statement.soldOut || (data.actions.interestRequired && !statement.interested) || (data.team.wallet ?? 0) < statement.price} onClick={() => void purchase(statement)}>{statement.soldOut ? 'Sold out' : (data.team.wallet ?? 0) < statement.price ? 'Not enough points' : data.actions.interestRequired && !statement.interested ? 'Interest required' : 'Buy statement'}</button>}
                </div>}
            </article>)}</div> : <p className="hk-card hk-muted">No statements are available for your domain yet. Choose a domain during setup and check back once statements are released.</p>)}
            {view === 'leaderboard' && (data.edition.liveAuction ? <LiveStandings editionId={data.editionId} domains={data.edition.domains} /> : data.leaderboard ? <ol className="space-y-2">{data.leaderboard.map(row => <li className="hk-score" key={row.label}><b>#{row.rank}</b><span>{row.name}<small className="hk-muted block">{row.label}</small></span><b>{row.points} pts</b></li>)}</ol> : <div className="hk-card"><h2 className="text-xl font-semibold">Standings are not available right now</h2><p className="hk-muted mt-2">Live rankings appear only while organisers have the board open.</p></div>)}
        </>}
    </section></div>;
}
