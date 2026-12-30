"use client";
import { useEffect, useState } from 'react';
import { collection, doc, limit, onSnapshot, query } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { ParticipantSkeleton } from './Editorial';
import { rank } from '@/lib/hackopoly/logic';

type Row = { label: string; hackopolyTeamId?: string | null; name: string; domainId: string | null; status: string; starting: number | null; remaining: number; rawBoard: number; statement: string | null; expenditure: number | null; multiplier: number | null };
export default function LiveStandings({ editionId, domains }: { editionId: string; domains: { id: string; name: string }[] }) {
    const [formula, setFormula] = useState('legacy');
    const [sharedWallet, setSharedWallet] = useState(false);
    const [visible, setVisible] = useState(false);
    const [rows, setRows] = useState<Row[]>([]);
    const [loaded, setLoaded] = useState(false);
    const [search, setSearch] = useState('');
    const [domain, setDomain] = useState('');
    const [sort, setSort] = useState('rank');
    useEffect(() => onSnapshot(doc(db, 'hackopoly', editionId, 'public', 'live'), { includeMetadataChanges: true }, snap => {
        if (snap.metadata.fromCache) { setVisible(false); setRows([]); return; }
        setFormula(snap.get('auctionBoardFormula') ?? 'legacy');
        setSharedWallet(snap.get('sharedWallet') === true);
        const next = snap.get('leaderboardVisible') === true;
        setVisible(next); if (!next) { setRows([]); setLoaded(true); }
    }, () => { setVisible(false); setRows([]); setLoaded(true); }), [editionId]);
    useEffect(() => {
        if (!visible) return;
        return onSnapshot(query(collection(db, 'hackopoly', editionId, 'liveStandings'), limit(500)), { includeMetadataChanges: true }, snap => {
            setRows(snap.metadata.fromCache ? [] : snap.docs.map(row => row.data() as Row));
            setLoaded(!snap.metadata.fromCache);
        }, () => { setRows([]); setVisible(false); setLoaded(true); });
    }, [editionId, visible]);
    if (!loaded) return <ParticipantSkeleton label="Connecting to live standings" />;
    if (!visible) return <div className="hk-card">Live rankings aren’t available right now.</div>;
    const adjusted = (row: Row) => formula === 'nonnegative-times-multiplier' ? Math.max(0, row.rawBoard) * (row.multiplier ?? 1) : null;
    const filtered = rank(rows.filter(row => row.status === 'active').map(row => ({ ...row, points: adjusted(row) ?? (sharedWallet ? row.remaining : row.rawBoard) }))).filter(row =>
        (!domain || row.domainId === domain) && `${row.name} ${row.hackopolyTeamId ?? row.label}`.toLowerCase().includes(search.toLowerCase().trim()));
    if (sort === 'name') filtered.sort((a, b) => a.name.localeCompare(b.name));
    if (sort === 'wallet') filtered.sort((a, b) => b.remaining - a.remaining);
    return <section className="hk-card space-y-4"><h2 className="text-2xl font-semibold">Live standings</h2>
        <div className="hk-actions"><label className="grid gap-1">Find a team<input className="hk-input" value={search} onChange={event => setSearch(event.target.value)} /></label>
            <label className="grid gap-1">Domain<select className="hk-input" value={domain} onChange={event => setDomain(event.target.value)}><option value="">All domains</option>{domains.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
            <label className="grid gap-1">Sort<select className="hk-input" value={sort} onChange={event => setSort(event.target.value)}><option value="rank">Overall rank</option><option value="name">Team name</option><option value="wallet">Remaining points</option></select></label></div>
        {filtered.length ? <ol className="hk-rank-list">{filtered.map(row => <li key={row.label}><details><summary className="hk-score"><b>#{row.rank}</b><span><strong>{row.hackopolyTeamId && <span className="hk-tag mr-2">{row.hackopolyTeamId}</span>}{row.name}</strong><small className="hk-muted block">{domains.find(d => d.id === row.domainId)?.name ?? row.label}</small></span><b>{Number(row.points.toFixed(3))} pts</b></summary>
            <div className="hk-rank-detail"><p className="hk-muted">{row.hackopolyTeamId ?? row.label} · {row.statement ?? 'No problem assigned'}</p>
            <dl className="hk-ops-metrics">{[['Starting', row.starting], ['Auction expenditure', row.expenditure], ['Remaining', row.remaining], ['Monopoly raw', row.rawBoard], ['Multiplier', row.multiplier == null ? null : `${row.multiplier.toFixed(3)}×`], ['Monopoly adjusted', adjusted(row)?.toFixed(3) ?? 'Not approved']].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? 'Pending'}</dd></div>)}</dl>
        </div></details></li>)}</ol> : <p>No teams match these filters.</p>}
    </section>;
}
