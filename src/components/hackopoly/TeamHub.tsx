'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { onIdTokenChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { getAuthHeaders } from '@/lib/authHeaders';
import { useActionDialog } from '@/components/ui/ActionDialog';
import Markdown from '@/components/ui/Markdown';
import { editionPath } from '@/lib/hackopoly/logic';
import { ParticipantSkeleton, StageTrack, stageLabels } from './Editorial';
import LiveStandings from './LiveStandings';
import type { Stage } from '@/lib/hackopoly/model';

type Statement = { domainId: string; id: string; code: string; title: string; summary: string; body: string; price: number; priceVersion: number | null; count: number | null; interested: boolean; held: boolean; soldOut: boolean };
type View = 'dashboard' | 'statements' | 'leaderboard';
type Dashboard = {
    editionId: string; now: number; edition: { name: string; stage: Stage; status: string; liveAuction: boolean; openingPoints?: number | null; cancelled: boolean; stageEndsAt: number | null; paused: boolean; domains: { id: string; name: string }[] };
    team: { members: { name: string; captain: boolean }[]; label: string; hackopolyTeamId: string | null; name: string; domainId: string | null; revision: number; wallet: number | null; board: number | null; initialWallet: number | null; rank: number | null; spent: number; boardNet: number | null; auction?: { title: string; paid: number; multiplier: number } | null };
    actions: { domain: boolean; purchase: boolean; interest: boolean; withdrawal: boolean; interestRequired: boolean };
    statements: Statement[];
    history: { id: string; type: string; account: string; amount: number; balanceAfter: number; createdAt: number }[];
    nextHistory: string | null;
    purchases: { id: string; title: string; price: number; reversed: boolean }[];
    leaderboard: { label: string; hackopolyTeamId: string | null; rank: number; name: string; points: number }[] | null;
    finalRanks?: { label: string; hackopolyTeamId: string | null; name: string; domainId: string | null; rank: number; total: number }[] | null;
    leaderboardVisible: boolean; result: { rank?: number; rawBoard?: number; adjustedBoard?: number | null; auction?: { multiplier: number }; total?: number; idea?: number; final?: number; boardComponent?: number } | null;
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
    const [registration, setRegistration] = useState<{ hackopolyTeamId: string; name: string } | null>(null);
    const [message, setMessage] = useState('');
    const [loadError, setLoadError] = useState('');
    const [busy, setBusy] = useState(false);
    const [signedIn, setSignedIn] = useState<boolean | null>(null);
    const [history, setHistory] = useState<{ code: string; name: string }[]>([]);
    const [older, setOlder] = useState<{ rows: Dashboard['history']; next: string | null } | null>(null);
    const [historyBusy, setHistoryBusy] = useState(false);
    const [retry, setRetry] = useState<{ route: string; body: Record<string, unknown> } | null>(null);
    const inFlight = useRef(false);
    const historyUid = useRef<string | null>(null);
    const [loading, setLoading] = useState(true);
    const controller = useRef<AbortController | null>(null);
    const confirm = useActionDialog();
    const router = useRouter();
    const path = editionPath(code);
    const refresh = useCallback(async (background = false) => {
        if (background && controller.current) return;
        const next = new AbortController();
        controller.current?.abort();
        controller.current = next;
        try {
            const headers = await getAuthHeaders();
            if (next.signal.aborted || !headers) return;
            const res = await fetch(`/api/hackopoly/me?code=${encodeURIComponent(code)}&view=${view}`, { cache: 'no-store', headers, signal: next.signal });
            const result = await res.json();
            if (next.signal.aborted) return;
            if (!res.ok) { setData(null); setRegistration(null); setLoadError(result.error ?? 'Unable to load this team.'); return; }
            setLoadError('');
            setRegistration(result.approvedRegistration ?? null);
            setData(result.approvedRegistration ? null : result);
        } catch { if (!next.signal.aborted) setLoadError('Could not connect. Check your connection and try again.'); }
        finally { if (!next.signal.aborted) { controller.current = null; setLoading(false); } }
    }, [code, view]);
    useEffect(() => {
        const unsubscribe = onIdTokenChanged(auth, user => {
            setSignedIn(Boolean(user));
            if (user) {
                void refresh();
                if (view !== 'dashboard' || historyUid.current === user.uid) return;
                historyUid.current = user.uid;
                void getAuthHeaders().then(async headers => {
                    if (!headers) return;
                    const response = await fetch('/api/hackopoly/editions', { headers, cache: 'no-store' });
                    if (response.ok && auth.currentUser?.uid === user.uid) setHistory((await response.json()).rows);
                }).catch(() => {});
            } else { historyUid.current = null; setLoading(false); controller.current?.abort(); controller.current = null; setData(null); setRegistration(null); setRetry(null); setOlder(null); setHistory([]); setLoadError('Sign in with your verified team account.'); setMessage(''); }
        });
        const visible = () => { if (!document.hidden && auth.currentUser) void refresh(true); };
        document.addEventListener('visibilitychange', visible);
        window.addEventListener('online', visible);
        return () => { unsubscribe(); controller.current?.abort(); document.removeEventListener('visibilitychange', visible); window.removeEventListener('online', visible); };
    }, [refresh, view]);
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
    const live = Boolean(registration) || data?.edition.status === 'published' && !data.edition.cancelled && data.edition.stage !== 'completed';
    useEffect(() => {
        if (!live || (view === 'leaderboard' && data?.edition.liveAuction)) return;
        const interval = setInterval(() => { if (!document.hidden) void refresh(true); }, 12000);
        return () => clearInterval(interval);
    }, [data?.edition.liveAuction, live, refresh, view]);
    const awaitingResults = data?.edition.stage === 'completed' && data.edition.status === 'published' && !data.edition.cancelled && !data.result;
    useEffect(() => {
        if (!awaitingResults) return;
        const interval = setInterval(() => { if (!document.hidden) void refresh(true); }, 30000);
        return () => clearInterval(interval);
    }, [awaitingResults, refresh]);
    const deadline = data?.edition.stageEndsAt;
    const serverNow = data?.now;
    useEffect(() => {
        if (!live || !deadline || !serverNow || deadline <= serverNow) return;
        const timer = setTimeout(() => { if (!document.hidden) void refresh(true); }, Math.min(2_147_483_647, deadline - serverNow + 250));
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
    const stage = data?.edition.stage;
    const action = !data ? null : data.edition.cancelled ? ['This edition was cancelled', 'No further action is needed.']
        : data.edition.paused ? ['The event is paused', 'Check back here when the organiser resumes.']
        : data.actions.domain && !data.team.domainId ? ['Choose your domain', 'Pick the area your team wants to build in.']
        : stage === 'setup' ? ['Get your team ready', data.team.domainId ? 'Your domain is set. Check back when problems are released.' : 'Ask your team captain to choose a domain.']
        : stage === 'released' && data.edition.liveAuction ? ['Open the auction room', 'Review the problems and follow the bidding for your domain.', `${path}/auction`]
        : stage === 'interest' ? ['Shortlist problems', 'Tell us which problems your team would like to work on.', `${path}/statements`]
        : stage === 'purchase' ? ['Choose a problem', 'Use your available points to secure a problem.', `${path}/statements`]
        : stage === 'interest_closed' || stage === 'released' ? ['Review the problems', 'You can browse while you wait for the next round to open.', `${path}/statements`]
        : stage === 'development' ? ['Build your solution', 'Work on your assigned problem and follow the organiser’s submission instructions.', `${path}/statements`, 'Read your problem']
        : stage === 'monopoly_night' ? ['Play Monopoly Night', 'Follow the organiser’s prompts and check your team’s standings.', data.leaderboardVisible ? `${path}/leaderboard` : undefined]
        : stage === 'frozen' ? ['Judging is underway', 'Your results will appear here when the organiser publishes them.']
        : ['Check your results', data.result ? 'Your team’s final score is available.' : 'Check back when the organiser publishes results.', data.result ? `${path}/leaderboard` : undefined];
    const score = data?.result;
    return <div className="hk hk-shell hk-participant"><section className="hk-frame hk-flow">
        <header className="hk-page-heading"><Link className="hk-back" href={path}>← {data?.edition.name ?? 'Edition details'}</Link>
            <h1 className="hk-title">{view === 'dashboard' ? 'Team dashboard' : view === 'statements' ? 'Problem statements' : score ? 'Results' : 'Leaderboard'}</h1>
        </header>
        <p className="hk-notice hk-muted" role="status">{loadError || message}</p>
        {!data && loading && <ParticipantSkeleton />}
        {registration && <section className="hk-card space-y-2"><p className="hk-kicker">Approved registration</p><h2 className="text-xl font-semibold">{registration.name}</h2><p className="hk-tag" data-active>Hackopoly Team ID: {registration.hackopolyTeamId}</p><p className="hk-muted">Gameplay controls will appear after organisers import your team.</p></section>}
        {signedIn && !loading && !data && loadError && <Link className="hk-button" href={path}>View edition and registration</Link>}
        {signedIn && !loading && loadError && <button className="hk-button" type="button" onClick={() => void refresh()}>Retry loading team</button>}
        {signedIn === false && <Link href={`/auth/login?redirect=${encodeURIComponent(`${path}/${view}`)}`} className="hk-button" data-primary>Sign in</Link>}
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
                {(data.leaderboardVisible || data.result) && <Link aria-current={view === 'leaderboard' ? 'page' : undefined} className="hk-button" href={`${path}/leaderboard`}>{data.result ? 'Results' : 'Leaderboard'}</Link>}
            </nav>
            {view === 'dashboard' && <div className="hk-dashboard-grid"><section className="hk-entry-panel hk-team-summary">
                <p className="hk-kicker">{data.team.hackopolyTeamId ? `Hackopoly Team ID: ${data.team.hackopolyTeamId}` : data.team.label} · {data.edition.cancelled ? 'Cancelled' : stageLabels[data.edition.stage]}</p>
                <h2 className="my-2 text-2xl font-semibold">{data.team.name}</h2>
                <p><span className="hk-muted">Domain:</span> {data.edition.domains.find(d => d.id === data.team.domainId)?.name ?? 'Not selected'}</p>
                {!!data.team.members?.length && <details className="hk-disclosure"><summary>Team roster · {data.team.members.length} members</summary><ul>{data.team.members.map((member, index) => <li key={index}>{member.name || 'Team member'}{member.captain && <small className="hk-muted"> · Captain</small>}</li>)}</ul></details>}
                {data.team.wallet === null && data.edition.openingPoints != null && <p className="hk-point-total"><strong>{data.edition.openingPoints}</strong> points at release</p>}
                {data.team.wallet !== null && <p className="hk-point-total" aria-label="Points wallet"><strong>{data.team.wallet}</strong> available points</p>}
                {data.team.wallet !== null && <details className="hk-disclosure"><summary>Points breakdown</summary><dl className="hk-wallet">
                    <div><dt>Available points</dt><dd>{data.team.wallet}</dd></div>
                    <div><dt>Starting wallet</dt><dd>{data.team.initialWallet}</dd></div>
                    <div><dt>Spent on active allocations</dt><dd>{data.team.spent}</dd></div>
                    <div><dt>Board points</dt><dd>{data.team.board}</dd></div>
                    {view === 'dashboard' && <div><dt>Net board points earned</dt><dd>{data.team.boardNet}</dd></div>}
                    {data.team.rank ? <div><dt>Live rank</dt><dd>#{data.team.rank}</dd></div> : null}
                </dl></details>}
                {data.edition.paused ? <p>Stage paused</p> : data.edition.stageEndsAt && <Countdown key={data.edition.stageEndsAt} endsAt={data.edition.stageEndsAt} now={data.now} />}
            </section>
            <section className="hk-next" aria-label="What to do next">
                <p className="hk-kicker">Up next</p><h2>{action?.[0]}</h2><p className="hk-muted">{action?.[1]}</p>
                {action?.[2] && <Link className="hk-button" data-primary href={action[2]}>{action[3] ?? action[0]}</Link>}
                {data.actions.domain && !data.edition.cancelled && <form className="flex flex-wrap items-end gap-3" onSubmit={event => {
                    event.preventDefault(); const selected = new FormData(event.currentTarget).get('domain');
                    void submit('domain', { domainId: selected, teamRevision: data.team.revision });
                }}><label className="grid gap-2">Team domain<select className="hk-input" name="domain" defaultValue={data.team.domainId ?? ''} required><option value="">Choose a domain</option>{data.edition.domains.map(d => <option value={d.id} key={d.id}>{d.name}</option>)}</select></label>
                <button className="hk-button" data-primary disabled={busy || Boolean(retry)}>Save domain</button></form>}
            </section></div>}
            {view === 'dashboard' && <>
                {!data.edition.cancelled && <section className="hk-guide"><h2>Event timeline</h2><StageTrack stage={data.edition.stage} /></section>}
                {data.team.auction && <div className="hk-market"><div><p className="hk-kicker">Current allocation</p><p><strong>{data.team.auction.title}</strong> · {data.team.auction.paid} points paid</p></div>
                    <span className="hk-tag">{data.team.auction.multiplier.toFixed(3)}× multiplier</span></div>}
                <details className="hk-disclosure"><summary>Purchases and points activity</summary>
                <h2 className="text-lg font-semibold">{data.team.auction ? 'Original payment history' : 'Statement purchases'}</h2>
                {data.purchases.length ? <ul className="list-disc pl-5">{data.purchases.map(row => <li key={row.id}>{row.title}: {row.price} points{row.reversed ? ' (refunded)' : ''}</li>)}</ul> : <p>No purchases yet.</p>}
                <h2 className="text-2xl font-semibold">Recent point activity</h2>
                {data.history.length ? <ul className="space-y-2">{[...new Map([...data.history, ...(older?.rows ?? [])].map(row => [row.id, row])).values()].map(row => <li key={row.id} className="hk-ledger-row py-2">{row.type.replaceAll('_', ' ')} · {row.account} {row.amount > 0 ? '+' : ''}{row.amount} · balance {row.balanceAfter}</li>)}</ul> : <p>No point changes yet.</p>}
                {(older ? older.next : data.nextHistory) && <button className="hk-button" disabled={historyBusy} onClick={() => void loadHistory()}>{historyBusy ? 'Loading history…' : 'Load older activity'}</button>}
            </details></>}
            {view === 'statements' && <aside className="hk-market" aria-label="Bidding status">
                <div><p className="hk-kicker">{data.edition.liveAuction ? 'Problem briefs' : 'Problem market'}</p><p className="hk-muted">{data.edition.liveAuction ? data.team.auction ? 'Your assigned problem is marked below. Open it for requirements and deliverables.' : 'Review the briefs here. Your captain places bids in the auction room.' : data.actions.interest ? 'Mark the statements your team is interested in. Indicative prices may change before purchases open.' : data.actions.purchase ? 'Prices are final. Buying a problem spends your team’s points.' : 'Browse available statements. Only authorised team members can bid while a window is open.'}</p></div>
                <div className="hk-market-status"><span>{data.actions.interest ? 'Interest open' : data.actions.purchase ? 'Purchases open' : data.edition.paused ? 'Paused' : data.edition.liveAuction ? data.team.auction ? 'Problem assigned' : 'Preview' : 'Read only'}</span>
                    {data.team.wallet !== null && <p aria-label="Points wallet"><strong>{data.team.wallet}</strong> points available</p>}</div>
            </aside>}
            {view === 'statements' && (data.statements.length ? <div className="hk-statements">{data.statements.map(statement => <article key={statement.id} className="hk-card hk-deed space-y-4">
                <div className="hk-actions hk-deed-meta"><span className="hk-kicker">{data.edition.domains.find(d => d.id === statement.domainId)?.name ?? 'Problem'} · {statement.code}</span>{statement.count !== null && <span className="hk-tag">{statement.count} interested {statement.count === 1 ? 'team' : 'teams'}</span>}</div>
                {!data.edition.liveAuction && <p className="hk-price"><strong>{statement.price}</strong><span>{statement.priceVersion ? 'Final price' : 'Indicative price'} · points</span></p>}
                <h2>{statement.title}</h2><p className="hk-muted">{statement.summary}</p>
                <details open={(data.edition.liveAuction && statement.held) || undefined}><summary className="cursor-pointer">Read full statement</summary><Markdown className="mt-3">{statement.body}</Markdown></details>
                {statement.held ? <p>Assigned to your team</p> : <div className="flex flex-wrap gap-3">
                    {data.actions.interest && (!statement.interested || data.actions.withdrawal) && <button type="button" className="hk-button" disabled={busy || Boolean(retry)} onClick={() => void submit('interest', { statementId: statement.id, active: !statement.interested })}>{statement.interested ? 'Withdraw interest' : 'Show interest'}</button>}
                    {statement.interested && <p className="self-center">Interest recorded</p>}
                    {data.actions.purchase && statement.priceVersion && <button type="button" className="hk-button" data-primary disabled={busy || Boolean(retry) || statement.soldOut || (data.actions.interestRequired && !statement.interested) || (data.team.wallet ?? 0) < statement.price} onClick={() => void purchase(statement)}>{statement.soldOut ? 'Sold out' : (data.team.wallet ?? 0) < statement.price ? 'Not enough points' : data.actions.interestRequired && !statement.interested ? 'Interest required' : 'Buy statement'}</button>}
                </div>}
            </article>)}</div> : <p className="hk-card hk-muted">No statements are available for your domain yet. Choose a domain during setup and check back once statements are released.</p>)}
            {view === 'leaderboard' && score && <section className="hk-entry-panel"><p className="hk-kicker">Your team · {data.team.name}</p><h2>Final score</h2><p className="hk-point-total"><strong>{score.total?.toFixed(2) ?? '—'}</strong>{score.rank ? ` Rank #${score.rank}` : ''}</p><dl className="hk-result-breakdown"><div><dt>Idea</dt><dd>{score.idea ?? '—'}</dd></div><div><dt>Project</dt><dd>{score.final ?? '—'}</dd></div><div><dt>Monopoly Night</dt><dd>{score.boardComponent?.toFixed(2) ?? '—'}</dd></div></dl>
                {typeof score.rawBoard === 'number' && <details className="hk-disclosure"><summary>How Monopoly Night was scored</summary><p>Raw points: {score.rawBoard}{score.auction ? ` · Multiplier: ${score.auction.multiplier.toFixed(3)}×` : ''}{score.adjustedBoard != null ? ` · Adjusted points: ${score.adjustedBoard.toFixed(2)}` : ''}.</p></details>}
            </section>}
            {view === 'leaderboard' && !!data.finalRanks?.length && <section className="hk-guide"><h2>Final rankings</h2><ol className="hk-rank-list">{data.finalRanks.map(row => <li className="hk-score" key={row.label}><b>#{row.rank}</b><span><strong>{row.hackopolyTeamId && <span className="hk-tag mr-2">{row.hackopolyTeamId}</span>}{row.name}</strong><small className="hk-muted block">{data.edition.domains.find(domain => domain.id === row.domainId)?.name ?? row.label}</small></span><b>{row.total.toFixed(2)}</b></li>)}</ol></section>}
            {view === 'leaderboard' && !data.finalRanks?.length && (!score || data.leaderboardVisible) && (data.edition.liveAuction ? <LiveStandings editionId={data.editionId} domains={data.edition.domains} /> : data.leaderboard ? <ol className="space-y-2">{data.leaderboard.map(row => <li className="hk-score" key={row.label}><b>#{row.rank}</b><span>{row.hackopolyTeamId && <span className="hk-tag mr-2">{row.hackopolyTeamId}</span>}{row.name}<small className="hk-muted block">{row.hackopolyTeamId ? null : row.label}</small></span><b>{row.points} pts</b></li>)}</ol> : <div className="hk-card"><h2 className="text-xl font-semibold">Standings are not available right now</h2><p className="hk-muted mt-2">Live rankings appear only while organisers have the board open.</p></div>)}
        </>}
    </section></div>;
}
