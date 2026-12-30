import { ArrowUpRight, Coins, Flag, Gauge, Layers3, Swords, Users, CalendarDays, ArrowRight } from 'lucide-react';
import Link from 'next/link';
import type { Stage } from '@/lib/hackopoly/model';
import './hackopoly.css';

const tiles = [Flag, Layers3, Coins, Swords, Gauge, Flag, Coins, Layers3, Swords, Gauge, Coins, Flag];
export function BoardArt() {
    return <div className="hk-board" aria-hidden="true">
        {tiles.map((Icon, i) => <span className="hk-square" key={i}><Icon size={20} strokeWidth={1.5} /></span>)}
        <div className="hk-board-center"><span className="hk-kicker">RELU / EVENT SYSTEM</span><strong>GO.</strong><span className="hk-kicker">Build to win</span></div>
    </div>;
}
const steps: { label: string; stages: Stage[]; verb: string }[] = [
    { label: 'Get ready', stages: ['setup'], verb: 'Register and choose a domain' },
    { label: 'Choose a problem', stages: ['released', 'interest', 'interest_closed', 'purchase'], verb: 'Secure a challenge for your team' },
    { label: 'Development', stages: ['development'], verb: 'Build your solution' },
    { label: 'Monopoly Night', stages: ['monopoly_night'], verb: 'Battle for points' },
    { label: 'Results', stages: ['frozen', 'completed'], verb: 'Final evaluation' },
];
export function StageTrack({ stage }: { stage?: Stage | null }) {
    return <ol className="hk-track" aria-label="Hackopoly event stages">
        {steps.map(({ label, stages, verb }, i) => <li key={label} aria-current={stage && stages.includes(stage) ? 'step' : undefined}>
            <span className="hk-kicker">0{i + 1}</span><strong>{label}</strong><span className="hk-meta">{verb}</span>
        </li>)}
    </ol>;
}
export function HackLink({ href, children, primary = false }: { href: string; children: React.ReactNode; primary?: boolean }) {
    return <Link className="hk-button" data-primary={primary || undefined} href={href}>{children}<ArrowUpRight aria-hidden="true" size={16} /></Link>;
}

export function EditionDate({ value, zone = 'Asia/Kolkata' }: { value: number | null; zone?: string }) {
    return value ? <time dateTime={new Date(value).toISOString()}>{new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: zone, hour12: true }).format(value)}{zone === 'Asia/Kolkata' ? ' IST' : ` (${zone})`}</time> : <>Date to be announced</>;
}

export function ParticipantSkeleton({ label = 'Loading your team' }: { label?: string }) {
    return <div className="hk-loading" role="status"><span className="sr-only">{label}</span><i /><i /><i /></div>;
}

export const stageLabels: Record<Stage, string> = {
    setup: 'Getting started', released: 'Choosing a problem', interest: 'Shortlisting problems', interest_closed: 'Shortlist closed', purchase: 'Choosing a problem', development: 'Building', monopoly_night: 'Monopoly Night', frozen: 'Judging', completed: 'Finished',
};

export function EditionFacts({ startsAt, endsAt, timezone, format }: { startsAt: number | null; endsAt: number | null; timezone: string; format: { min: number; max: number; maxTeams: number | null; externalInvites: boolean } | null }) {
    return <dl className="hk-facts hk-edition-facts">
        <div><dt><CalendarDays aria-hidden size={16} /> Event schedule</dt><dd><EditionDate value={startsAt} zone={timezone} />{endsAt && <small>Ends <EditionDate value={endsAt} zone={timezone} /></small>}</dd></div>
        {format && <><div><dt><Users aria-hidden size={16} /> Team size</dt><dd>{format.min === format.max ? format.min : `${format.min}–${format.max}`} members{format.maxTeams && <small>Up to {format.maxTeams} teams</small>}</dd></div>
        <div><dt><Flag aria-hidden size={16} /> Who can join</dt><dd>Students with a verified eligible ReLU account{format.externalInvites && <small>External guests can join by organiser invitation.</small>}</dd></div></>}
    </dl>;
}

export function CompetitionGuide({ liveAuction = true }: { liveAuction?: boolean }) {
    return <section className="hk-guide" aria-labelledby="hackopoly-format"><header><p className="hk-kicker">The format</p><h2 id="hackopoly-format">Pick a challenge. Build to win.</h2></header>
        <ol className="hk-guide-steps"><li><Coins aria-hidden /><strong>{liveAuction ? 'Bid for a problem' : 'Choose a problem'}</strong><p>Pick a domain. Your team uses its points to secure a challenge.</p></li>
            <li><Layers3 aria-hidden /><strong>Build and present</strong><p>Turn the brief into a working solution and show the judges what you made.</p></li>
            <li><Swords aria-hidden /><strong>Play Monopoly Night</strong><p>Earn points in team challenges. Your project and game scores count toward your result.</p></li></ol>
        <details className="hk-disclosure"><summary>{liveAuction ? 'Auction rules and event timeline' : 'Competition timeline'}</summary>
            {liveAuction && <p>Every team starts with 100 points. Claim an open slot at 10 before bidding rises, then raise the highest bid by +1 to +5. Only accepted bids restart the 10-second clock. After two passes, teams without a problem are matched to remaining slots.</p>}
            <StageTrack />
        </details>
    </section>;
}

export function EditionArchive({ items, unavailable }: { items: { code: string; name: string; startsAt: number | null; timezone: string; cancelled: boolean; hasResults: boolean }[]; unavailable: boolean }) {
    return <section className="hk-guide" aria-labelledby="hackopoly-archive"><header><p className="hk-kicker">Event history</p><h2 id="hackopoly-archive">Previous editions</h2></header>
        {items.length ? <ul className="hk-archive-list hk-archive-grid">{items.map(item => <li key={item.code}><Link href={`/hackopoly/editions/${item.code}`}><span><strong>{item.name}</strong><small>{item.startsAt ? <EditionDate value={item.startsAt} zone={item.timezone} /> : item.code}</small></span><span className="hk-archive-type">{item.cancelled ? 'Cancelled' : item.hasResults ? 'Results' : 'Recap'} <ArrowRight aria-hidden size={16} /></span></Link></li>)}</ul> : <p className="hk-muted">{unavailable ? 'Previous editions are temporarily unavailable.' : 'Past events will appear here once they’re complete.'}</p>}
    </section>;
}
