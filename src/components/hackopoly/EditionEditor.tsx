'use client';

import { useState, type FormEvent } from 'react';
import { rulesSchema, type Details, type Rules } from '@/lib/hackopoly/model';
import { IDLE_MS } from '@/lib/hackopoly/auctionLogic';
import NumericInput from './NumericInput';

export type Timing = { opensAt: number | null; closesAt: number | null; requireApproval: boolean; status?: string; manuallyClosed?: boolean };
const defaults: Rules = {
    domains: [{ id: 'ai', name: 'AI and data', description: '' }, { id: 'web', name: 'Web and apps', description: '' }, { id: 'systems', name: 'Systems', description: '' }, { id: 'design', name: 'Design', description: '' }],
    liveAuction: true, startingPoints: 100, maxPurchases: 1, priceCap: 100, priceStep: 10, priceFreeTeams: 1, interestMinutes: 15, purchaseMinutes: 10, maxInterests: 3,
    allowInterestWithdrawal: false, requireInterestToBuy: true, statementCapacity: null, actors: 'leader', sharedWallet: false, boardStart: 0,
    battle: { attackerWins: [15, -5], challengedWins: [-10, 15], attacksPerTeam: 1, maxTimesChallenged: 2, categories: ['Technical Rapid Fire', 'Mind Games', 'Mystery Challenge'], restoreUnplayedVoid: false },
    weights: { idea: 20, final: 65, board: 15 }, allowExternal: false, invitesEnabled: false, collegeDomains: ['av.students.amrita.edu'],
    teamMinSize: 2, teamMaxSize: 4, maxTeams: 48, pricingRuleId: 'linear-interest', pricingRuleVersion: 1, showCounts: true, leaderboardVisible: true, tiePolicy: 'shared-rank', equalBoardPolicy: 'full-credit',
};
const ist = (value: number | null | undefined) => value ? new Date(value + 330 * 60_000).toISOString().slice(0, 16) : '';
const timestamp = (value: string) => value ? Date.parse(`${value}:00+05:30`) : null;
const dateLabel = (value: string) => timestamp(value) ? `${new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(timestamp(value)!)} IST` : 'Not set';
const fields = 'grid gap-4 sm:grid-cols-2';
type Submission = { code: string; rehearsal: boolean; sourceId: string; details: Details; schedule?: { opensAt: number; closesAt: number; requireApproval: boolean } };

export default function EditionEditor({ edition, timing, editions = [], busy, save }: { edition?: Details; timing?: Timing | null; editions?: { id: string; name: string; code: string }[]; busy: boolean; save: (data: Submission) => Promise<void> }) {
    const [step, setStep] = useState(0);
    const [name, setName] = useState(edition?.name ?? 'Hackopoly');
    const [code, setCode] = useState('');
    const [rehearsal, setRehearsal] = useState(false);
    const [sourceId, setSourceId] = useState('');
    const [venue, setVenue] = useState(edition?.venue ?? '');
    const [about, setAbout] = useState(edition?.about ?? '');
    const [highlights, setHighlights] = useState(edition?.archiveSummary ?? '');
    const [start, setStart] = useState(ist(edition?.startsAt));
    const [end, setEnd] = useState(ist(edition?.endsAt));
    const [opens, setOpens] = useState(ist(timing?.opensAt));
    const [closes, setCloses] = useState(ist(timing?.closesAt));
    const [requireApproval, setApproval] = useState(timing?.requireApproval ?? false);
    const [rules, setRules] = useState(edition?.rules ?? defaults);
    const [notice, setNotice] = useState('');
    const update = (changes: Partial<Rules>) => setRules(old => ({ ...old, ...changes }));
    const input = (label: string, v: string, set: (v: string) => void, type = 'text', required = false) => <label className="grid gap-1 text-sm">{label}<input className="input min-w-0 w-full" type={type} value={v} onChange={e => set(e.target.value)} required={required} /></label>;
    const number = (label: string, v: number | null, set: (v: number) => void, min = 0, max = 500, locked = false) => <label className="grid gap-1 text-sm">{label}<NumericInput className="input" min={min} max={max} value={v ?? 0} disabled={locked} onNumber={set} required /></label>;
    const toggle = (label: string, checked: boolean, set: (v: boolean) => void) => <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={checked} onChange={e => set(e.target.checked)} />{label}</label>;
    const setStartDate = (v: string) => {
        setStart(v);
        const time = timestamp(v);
        if (!time) return;
        if (!end) setEnd(ist(time + 24 * 3600_000));
        if (!opens) setOpens(ist(time - 14 * 86400_000));
        if (!closes) setCloses(ist(time - 86400_000));
    };
    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault(); setNotice('');
        if (!edition && step < 2) { setStep(step + 1); return; }
        const startsAt = timestamp(start), endsAt = timestamp(end), opensAt = timestamp(opens), closesAt = timestamp(closes);
        if ((startsAt && endsAt && endsAt <= startsAt) || ((opens || closes) && !(opensAt && closesAt && opensAt < closesAt && (!startsAt || closesAt <= startsAt)))) {
            setNotice('Choose an end after the start and a registration deadline after opening but no later than the start.'); if (!edition) setStep(1); return;
        }
        const parsed = rulesSchema.safeParse(rules);
        if (!parsed.success) { setNotice(parsed.error.issues[0].message); return; }
        await save({ code, rehearsal, sourceId, details: { name, timezone: 'Asia/Kolkata', venue, startsAt, endsAt, about, archiveSummary: highlights, rules: parsed.data },
            ...(opensAt && closesAt && !rehearsal ? { schedule: { opensAt, closesAt, requireApproval } } : {}) });
    }
    return <form className="space-y-5" onSubmit={event => void submit(event)}>
        {!edition && <p className="hk-kicker">Step {step + 1} of 3 · {['Edition basics', 'Schedule (IST)', 'Registration preview'][step]}</p>}
        {(edition || step === 0) && <section className="space-y-3">
            <div className={fields}>{input('Edition title', name, setName, 'text', true)}{!edition && <label className="grid gap-1 text-sm">Edition code (e.g. 2027-A)<input className="input" pattern="[A-Z0-9][A-Z0-9\-]{0,23}" value={code} onChange={e => setCode(e.target.value.toUpperCase())} required /></label>}{input('Venue', venue, setVenue)}</div>
            <label className="grid gap-1 text-sm">Public description and schedule<textarea className="input" rows={3} value={about} onChange={e => setAbout(e.target.value)} /></label>
            {!edition && <>{toggle('Private rehearsal — not listed publicly', rehearsal, setRehearsal)}<label className="grid gap-1 text-sm">Start from<select className="input" value={sourceId} onChange={e => setSourceId(e.target.value)}><option value="">Suggested defaults</option>{editions.map(source => <option key={source.id} value={source.id}>{source.code} · {source.name}</option>)}</select></label><p className="hk-muted text-sm">Copying keeps rules and statement drafts only. Teams, results and transactions never carry over.</p></>}
        </section>}
        {(edition || step === 1) && <section className="space-y-2"><h3 className="text-lg font-semibold">Schedule · India Standard Time</h3><p className="hk-muted text-sm">Selecting a start suggests a 24-hour event and a registration window. You can change any date or time.</p><div className={fields}>
            {input('Event starts (IST)', start, setStartDate, 'datetime-local')}{input('Event ends (IST)', end, setEnd, 'datetime-local')}
            {!rehearsal && <>{input('Registration opens (IST)', opens, setOpens, 'datetime-local')}{input('Registration closes (IST)', closes, setCloses, 'datetime-local')}</>}
        </div></section>}
        {(edition || step === 2) && <section className="space-y-3"><h3 className="text-lg font-semibold">Registration settings</h3>
            {sourceId && !edition ? <p className="hk-muted">Team limits come from the source. You can review them in the draft.</p> : <div className={fields}>
                {number('Minimum team members', rules.teamMinSize, v => update({ teamMinSize: v, teamMaxSize: Math.max(v, rules.teamMaxSize) }), 2, 20)}
                {number('Maximum team members', rules.teamMaxSize, v => update({ teamMaxSize: v }), rules.teamMinSize, 20)}
                {number('Maximum teams (0 = no cap)', rules.maxTeams, v => update({ maxTeams: v || null }))}
            </div>}{toggle('Review registrations before approval', requireApproval, setApproval)}
            {timing && <p className="hk-muted text-sm">Registration is {timing.status}. {timing.manuallyClosed ? 'Editing the dates won’t reopen it. Use Reopen team registration after saving.' : 'The opening and closing times control when teams can register.'}</p>}
            {!edition && <p className="hk-muted text-sm">{name} · {dateLabel(start)} · {venue || 'Venue not set'}<br />{rehearsal ? 'Private rehearsal' : `Registration: ${dateLabel(opens)} → ${dateLabel(closes)}`}. Nothing goes live until you publish.</p>}
        </section>}
        {edition && <><section className="space-y-3"><h3 className="text-lg font-semibold">Domains and gameplay</h3>{toggle(`Live auction (four domains, ${IDLE_MS / 1000}-second inactivity timer)`, Boolean(rules.liveAuction), v => update({ liveAuction: v, ...(v ? { domains: rules.domains.length === 4 ? rules.domains : defaults.domains, startingPoints: 100, priceCap: Math.min(rules.priceCap, 100), maxPurchases: 1 } : {}) }))}
            <div className={fields}>{rules.domains.map((domain, index) => <div key={domain.id} className="space-y-1">{input(`Domain ${index + 1}`, domain.name, name => update({ domains: rules.domains.map(d => d.id === domain.id ? { ...d, name } : d) }), 'text', true)}{input('Description', domain.description, description => update({ domains: rules.domains.map(d => d.id === domain.id ? { ...d, description } : d) }))}{!rules.liveAuction && rules.domains.length > 1 && <button className="hk-button" type="button" onClick={() => update({ domains: rules.domains.filter(d => d.id !== domain.id) })}>Remove {domain.name}</button>}</div>)}</div>
            {!rules.liveAuction && rules.domains.length < 16 && <button className="hk-button" type="button" onClick={() => update({ domains: [...rules.domains, { id: crypto.randomUUID(), name: 'New domain', description: '' }] })}>Add domain</button>}
        </section><details className="space-y-3"><summary className="cursor-pointer font-semibold">Advanced settings</summary>
            <div className={fields}>{rules.liveAuction && number('Slots per statement (0 = balance by roster)', rules.auctionStatementCapacity ?? null, v => update({ auctionStatementCapacity: v || null }), 0, 64)}{number('Starting points', rules.startingPoints, v => update({ startingPoints: v, priceCap: Math.min(v, rules.priceCap) }), 1, 1000000, Boolean(rules.liveAuction))}{!rules.liveAuction && <>{number('Price cap', rules.priceCap, v => update({ priceCap: v }), 0, rules.startingPoints)}{number('Price step', rules.priceStep, v => update({ priceStep: v }), 0, 1000000)}{number('Interest window (minutes)', rules.interestMinutes, v => update({ interestMinutes: v }), 1, 120)}{number('Purchase window (minutes)', rules.purchaseMinutes, v => update({ purchaseMinutes: v }), 1, 120)}</>}{number('Idea weight (%)', rules.weights.idea, v => update({ weights: { ...rules.weights, idea: v } }), 0, 100)}{number('Final weight (%)', rules.weights.final, v => update({ weights: { ...rules.weights, final: v } }), 0, 100)}{number('Board weight (%)', rules.weights.board, v => update({ weights: { ...rules.weights, board: v } }), 0, 100)}</div>
            {toggle('Allow verified external participants', rules.allowExternal, v => update({ allowExternal: v, ...(v ? {} : { invitesEnabled: false }) }))}{rules.allowExternal && toggle('Enable external invitations (requires tested delivery)', rules.invitesEnabled, v => update({ invitesEnabled: v }))}{toggle('Show live leaderboard', rules.leaderboardVisible, v => update({ leaderboardVisible: v }))}
            {!rules.liveAuction && <fieldset className={fields}><legend className="font-semibold">Interest and purchases</legend>
                {number('Free interested teams', rules.priceFreeTeams, v => update({ priceFreeTeams: v }))}{number('Interest choices per team', rules.maxInterests, v => update({ maxInterests: v }), 1, 30)}
                {number('Purchases per team', rules.maxPurchases, v => update({ maxPurchases: v }), 1, 20)}{number('Teams per statement (0 = unlimited)', rules.statementCapacity, v => update({ statementCapacity: v || null }))}
                {toggle('Allow interest withdrawal', rules.allowInterestWithdrawal, v => update({ allowInterestWithdrawal: v }))}{toggle('Require interest before purchase', rules.requireInterestToBuy, v => update({ requireInterestToBuy: v }))}{toggle('Show interest counts', rules.showCounts, v => update({ showCounts: v }))}
                <label className="grid gap-1 text-sm">Who may act<select className="input" value={rules.actors} onChange={e => update({ actors: e.target.value === 'leader' ? 'leader' : 'member' })}><option value="leader">Captain only</option><option value="member">Any team member</option></select></label>
            </fieldset>}
            <fieldset className={fields}><legend className="font-semibold">Monopoly Night</legend>
                {number('Opening leaderboard points', rules.boardStart, v => update({ boardStart: v }), -10000, 10000)}
                {number('Attacks per team', rules.battle.attacksPerTeam, v => update({ battle: { ...rules.battle, attacksPerTeam: v } }), 1, 20)}
                {number('Maximum times challenged', rules.battle.maxTimesChallenged, v => update({ battle: { ...rules.battle, maxTimesChallenged: v } }), 1, 20)}
                {([['attackerWins', 'Attacker wins'], ['challengedWins', 'Defender wins']] as const).map(([outcome, label]) => <div className="grid gap-2" key={outcome}><span>{label}</span>{number('Attacker point change', rules.battle[outcome][0], v => update({ battle: { ...rules.battle, [outcome]: [v, rules.battle[outcome][1]] } }), -10000, 10000)}{number('Defender point change', rules.battle[outcome][1], v => update({ battle: { ...rules.battle, [outcome]: [rules.battle[outcome][0], v] } }), -10000, 10000)}</div>)}
                <label className="grid gap-1 text-sm">Battle categories, one per line<textarea className="input" defaultValue={rules.battle.categories.join('\n')} onBlur={e => update({ battle: { ...rules.battle, categories: e.target.value.split('\n').map(value => value.trim()).filter(Boolean) } })} /></label>
                {toggle('Restore limits when an unplayed battle is voided', rules.battle.restoreUnplayedVoid, v => update({ battle: { ...rules.battle, restoreUnplayedVoid: v } }))}
                {toggle('Use wallet balance for battles and standings', rules.sharedWallet, v => update({ sharedWallet: v }))}
            </fieldset>
            <label className="grid gap-1 text-sm">Eligible college email domains, one per line<textarea className="input" defaultValue={rules.collegeDomains.join('\n')} onBlur={e => update({ collegeDomains: e.target.value.split('\n').map(value => value.trim().toLowerCase()).filter(Boolean) })} /></label>
            <label className="grid gap-1 text-sm">Monopoly scoring<select className="input" value={rules.auctionBoardFormula ?? 'legacy'} onChange={e => update({ auctionBoardFormula: e.target.value === 'legacy' ? 'legacy' : 'nonnegative-times-multiplier' })}><option value="legacy">Raw Monopoly points</option><option value="nonnegative-times-multiplier">Nonnegative points × multiplier</option></select></label>
            <label className="grid gap-1 text-sm">Public recap and approved results highlights<textarea className="input" rows={3} value={highlights} onChange={e => setHighlights(e.target.value)} /></label>
        </details></>}
        {notice && <p role="alert">{notice}</p>}
        <div className="hk-actions">{!edition && step > 0 && <button type="button" className="hk-button" onClick={() => setStep(step - 1)}>Back</button>}<button disabled={busy} className="btn btn-md btn-primary">{edition ? 'Save edition settings' : step < 2 ? 'Continue' : 'Create draft'}</button></div>
    </form>;
}
