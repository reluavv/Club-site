'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { asText, registrationConflicts, registrationStatus, rosterIssues, titleCase, type AdminMember } from '@/lib/hackopoly/adminPresentation';
import { useToast } from '@/components/ui/Toast';

export type AdminRow = Record<string, unknown> & { id: string };
export const domainLabel = (domains: { id: string; name: string }[], id: unknown) => !id ? 'Not selected' : domains.find(domain => domain.id === id)?.name ?? 'Domain unavailable';
export const recordText = (value: unknown) => typeof value === 'number' ? String(value) : asText(value) ?? '—';
export function TechnicalDetails({ ids }: { ids: Record<string, unknown> }) {
    const toast = useToast();
    const entries = Object.entries(ids).filter((entry): entry is [string, string] => typeof entry[1] === 'string' && Boolean(entry[1]));
    if (!entries.length) return null;
    return <details className="hk-muted text-sm"><summary className="cursor-pointer">Technical details</summary>
        <div className="hk-actions mt-2">{entries.map(([label, id]) => <button type="button" className="hk-button" key={label} onClick={async () => {
            try { await navigator.clipboard.writeText(id); toast.success(`${label} copied.`); } catch { toast.error('Could not copy the identifier.'); }
        }}>Copy {label.toLowerCase()}</button>)}</div></details>;
}

function presentTeam(row: AdminRow, mode: string, limits: { min: number | null; max: number | null }) {
    const name = asText(mode === 'list' ? row.name : row.teamName);
    const rawMembers = Array.isArray(row.members) ? row.members as AdminMember[] : [];
    const members = rawMembers.map(member => ({ ...member, captain: mode === 'list' ? Boolean(member.uid && member.uid === row.leaderUid) : member.captain }));
    const captain = members.find(member => member.captain);
    const count = typeof row.memberCount === 'number' ? row.memberCount : members.length;
    const min = typeof row.min === 'number' ? row.min : limits.min;
    const max = typeof row.max === 'number' ? row.max : limits.max;
    const issues = Array.isArray(row.issues) ? row.issues as string[] : rosterIssues(count, min, max, Boolean(captain?.uid), false);
    const registration = mode === 'list' ? null : registrationStatus(row.registrationStatus, row.approvalStatus);
    const status = mode === 'list' ? titleCase(asText(row.status) ?? 'status not recorded') : registration;
    return { row, id: row.id, name: name ?? '', members, captain, count, min, max, issues, status: row.registrationStatus ?? row.status, statusLabel: status,
        domainId: asText(row.domainId), created: typeof row.registeredAt === 'number' ? row.registeredAt : typeof row.createdAt === 'number' ? row.createdAt : 0 };
}

const importLabels: Record<string, string> = { new: 'Ready to import', changed: 'Roster changed', imported: 'Imported', ineligible: 'Not eligible for import', unavailable: 'Linked team unavailable' };
export function TeamRecords({ rows, mode, queue, domains, min, max, hasMore, loading, timeZone, actions }: {
    rows: AdminRow[]; mode: string; queue: string; domains: { id: string; name: string }[]; min: number | null; max: number | null;
    hasMore: boolean; loading: boolean; timeZone: string; actions: (row: AdminRow) => ReactNode;
}) {
    const [query, setQuery] = useState('');
    const [domain, setDomain] = useState('');
    const [status, setStatus] = useState('');
    const [order, setOrder] = useState('newest');
    const [issuesOnly, setIssuesOnly] = useState(false);
    const teams = useMemo(() => {
        const all = rows.map(row => presentTeam(row, mode, { min, max }));
        const conflicts = mode !== 'list' ? registrationConflicts(all) : new Map<string, Set<string>>();
        return all.map(team => ({ ...team, issues: [...team.issues, ...(conflicts.get(team.id) ?? [])] }));
    }, [rows, mode, min, max]);
    const inReview = (team: typeof teams[number]) => team.row.approvalStatus === 'pending' && team.status !== 'cancelled' && team.status !== 'attended';
    const approved = (team: typeof teams[number]) => ['Approved', 'Registered', 'Attended'].includes(team.statusLabel ?? '');
    const queueRows = teams.filter(team => mode !== 'registrations' || queue === 'all' || (queue === 'review' ? inReview(team) : approved(team)));
    const stateFor = (team: typeof teams[number]) => mode === 'preview' ? importLabels[String(team.row.importStatus)] : team.statusLabel;
    const statuses = [...new Set(queueRows.map(stateFor).filter((value): value is string => Boolean(value)))].sort();
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const results = queueRows.filter(team => {
        if ((domain === 'missing' ? team.domainId : domain && team.domainId !== domain) || (status && stateFor(team) !== status) || (issuesOnly && !team.issues.length)) return false;
        const text = [team.name, asText(team.row.hackopolyTeamId), asText(team.row.label), ...team.members.flatMap(member => [member.name, member.email, member.rollNo])].filter(Boolean).join(' ').toLowerCase();
        return terms.every(term => text.includes(term));
    }).sort((a, b) => (order === 'name' ? (a.name || 'Unnamed team').localeCompare(b.name || 'Unnamed team') : order === 'size' ? b.count - a.count : order === 'issues' ? b.issues.length - a.issues.length : b.created - a.created) || a.name.localeCompare(b.name));
    const date = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone });
    return <>
        {mode === 'registrations' && <dl className="hk-ops-metrics" aria-label={hasMore ? 'Loaded registration totals' : 'Registration totals'}>
            <div><dt>{hasMore ? 'Loaded registrations' : 'Registrations'}</dt><dd>{teams.length}</dd></div><div><dt>Awaiting decision</dt><dd>{teams.filter(inReview).length}</dd></div>
            <div><dt>Registered / approved</dt><dd>{teams.filter(approved).length}</dd></div><div><dt>Roster issues</dt><dd>{teams.filter(team => team.issues.length).length}</dd></div>
        </dl>}
        <div className="hk-admin-filters">
            <label>Search team or member<input className="hk-input" type="search" placeholder="Team ID, name, email or roll number" value={query} onChange={event => setQuery(event.target.value)} /></label>
            <label>Domain<select className="hk-input" value={domain} onChange={event => setDomain(event.target.value)}><option value="">All domains</option><option value="missing">No domain selected</option>{domains.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label>Status<select className="hk-input" value={status} onChange={event => setStatus(event.target.value)}><option value="">All statuses</option>{statuses.map(item => <option key={item}>{item}</option>)}</select></label>
            <label>Sort by<select className="hk-input" value={order} onChange={event => setOrder(event.target.value)}><option value="newest">Newest first</option><option value="name">Team name A–Z</option><option value="size">Largest teams</option><option value="issues">Most roster issues</option></select></label>
        </div>
        <label className="flex items-center gap-2"><input type="checkbox" checked={issuesOnly} onChange={event => setIssuesOnly(event.target.checked)} /> Only teams with roster issues</label>
        <p className="hk-muted" role="status">{loading ? 'Loading teams…' : `${results.length} of ${queueRows.length} ${hasMore ? 'loaded ' : ''}teams shown.${hasMore ? ' Load more teams to include them in search and filters.' : ''}`}</p>
        {!loading && !results.length && <p>{queueRows.length ? 'No teams match these filters.' : 'No teams in this view.'}</p>}
        <ul className="hk-admin-roster-list">{results.map(team => <li key={team.id}>
            <details className="hk-disclosure">
                <summary className="hk-admin-team-summary">
                    <span>{asText(team.row.hackopolyTeamId) && <span className="hk-tag mr-2" data-active>{asText(team.row.hackopolyTeamId)}</span>}<strong>{team.name || 'Unnamed team'}</strong><small className="hk-muted block">{team.captain?.name ? `Captain: ${team.captain.name}` : 'Captain name not available'} · {domainLabel(domains, team.domainId)}</small></span>
                    <span className="hk-actions"><span className="hk-tag">{team.statusLabel}</span><span className="hk-tag">{team.count}{team.max != null ? ` / ${team.max}` : ''} {team.count === 1 && team.max == null ? 'member' : 'members'}</span>
                        {mode === 'preview' && <span className="hk-tag">{importLabels[String(team.row.importStatus)]}</span>}{team.issues.length > 0 && <span className="hk-tag hk-admin-warning">{team.issues.length === 1 ? team.issues[0] : `${team.issues.length} roster issues`}</span>}</span>
                </summary>
                <div className="hk-admin-team-detail space-y-3">
                    <p className="hk-muted">{team.min != null && team.max != null ? `Permitted size: ${team.min === team.max ? team.min : `${team.min}–${team.max}`} members` : 'Team size limits not recorded'}{team.created > 0 && ` · ${mode === 'list' ? 'Added' : 'Registered'} ${date.format(team.created)}`}{asText(team.row.label) && ` · ${team.row.label}`}</p>
                    {team.issues.length > 0 && <ul className="hk-admin-warning list-disc pl-5">{team.issues.map(issue => <li key={issue}>{issue}</li>)}</ul>}
                    {team.members.length ? <ul className="hk-admin-members">{team.members.map((member, index) => <li key={member.uid ?? index}>
                        <div className="hk-actions"><strong>{member.name ?? 'Name not recorded'}</strong><span className="hk-tag" data-active={member.captain || undefined}>{member.captain ? 'Captain' : 'Member'}</span></div>
                        <dl className="text-sm"><div><dt>Email</dt><dd>{member.email ?? 'Not available'}</dd></div><div><dt>Roll number</dt><dd>{member.rollNo ?? 'Not available'}</dd></div>
                            {(member.className || member.section || member.institution) && <div><dt>Academic details</dt><dd>{[member.className, member.section, member.institution].filter(Boolean).join(' · ')}</dd></div>}</dl>
                        {member.uid && <TechnicalDetails ids={{ 'Account ID': member.uid }} />}
                    </li>)}</ul> : <p className="hk-muted">No member details were recorded.</p>}
                    {mode === 'list' && <p className="hk-muted">Wallet: {recordText(team.row.wallet)} · Board: {recordText(team.row.board)}{asText((team.row.auction as { title?: string } | undefined)?.title) ? ` · Allocated: ${(team.row.auction as { title: string }).title}` : ''}</p>}
                    <div className="hk-actions">{actions(team.row)}</div>
                    <TechnicalDetails ids={mode === 'list' ? { 'Team ID': team.id, 'Registration ID': team.row.registrationId, 'Domain ID': team.domainId } : { 'Registration ID': team.id, 'Team ID': team.row.teamId, 'Domain ID': team.domainId }} />
                </div>
            </details>
        </li>)}</ul>
    </>;
}
