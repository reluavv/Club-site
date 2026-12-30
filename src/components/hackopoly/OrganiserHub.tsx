'use client';

import NumericInput from './NumericInput';

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import Link, { useAccess } from '@/components/admin/Workspace';
import { canHackopoly } from '@/lib/hackopoly/access';
import { LayoutDashboard } from 'lucide-react';
import AuctionRoom from './AuctionRoom';
import { hackopolyIdPattern } from '@/lib/hackopoly/teamIds';
import ManualTeamEditor from './ManualTeamEditor';
import { domainLabel, recordText, TeamRecords, TechnicalDetails, type AdminRow as Row } from './AdminRecords';
import { asText, statementLabel, teamLabel, titleCase, type Directory, type TeamOption } from '@/lib/hackopoly/adminPresentation';
import EditionEditor, { type Timing } from './EditionEditor';
import { useActionDialog } from '@/components/ui/ActionDialog';
import { useToast } from '@/components/ui/Toast';
import { getAuthHeaders } from '@/lib/authHeaders';
import { type Edition, type Stage } from '@/lib/hackopoly/model';

const sections = ['', 'teams', 'statements', 'purchases', 'auction', 'battles', 'scores', 'exports'] as const;
type Section = typeof sections[number];
type Summary = { id: string; code: string; name: string; rehearsal: boolean; status: string; startsAt: number | null; stage: Stage; outcome?: string | null };
type Detail = { edition: Edition; counts: { total: number; pending: number } | null; auction: { id: string; name: string; pass: number | null; status: string }[]; registration: Timing | null; registrationBlockers: string[]; registrationApproved: boolean; canDeleteDraft: boolean; canUnpublish: boolean };
function editionStatus(edition: Pick<Edition, 'startsAt' | 'stage'> & { status: string; outcome?: string | null }) {
    if (edition.status === 'archived') return 'Archived';
    if (edition.outcome === 'cancelled') return 'Cancelled';
    if (edition.status === 'draft') return 'Draft';
    if (edition.stage === 'completed') return 'Completed';
    return edition.stage === 'setup' && edition.startsAt && edition.startsAt > Date.now() ? 'Upcoming' : 'Active';
}
function EditionWorkflow({ edition, id, registrationApproved }: { edition: Edition; id: string; registrationApproved: boolean }) {
    const released = edition.stage !== 'setup';
    const developed = ['development', 'monopoly_night', 'frozen', 'completed'].includes(edition.stage);
    const steps = [
        { label: 'Create edition', done: true },
        { label: 'Configure event and registration', done: edition.rehearsal || (registrationApproved && edition.status !== 'draft') },
        { label: 'Manage teams', done: released || edition.teamCount > 0, page: 'teams' },
        { label: 'Approve domains and statements', done: released || edition.approval?.revision === edition.ruleRevision, page: 'statements' },
        { label: edition.rules?.liveAuction ? 'Run domain auctions' : 'Run interest and purchases', done: developed, page: edition.rules?.liveAuction ? 'auction' : 'purchases' },
        { label: 'Development and Monopoly Night', done: ['frozen', 'completed'].includes(edition.stage), page: 'battles' },
        { label: 'Evaluate projects', done: edition.stage === 'completed', page: 'scores' },
        { label: 'Publish results', done: Boolean(edition.publishedResultRevision) },
        { label: 'Archive edition', done: edition.status === 'archived' },
    ];
    const next = edition.outcome === 'cancelled' ? -1 : !released && steps.slice(0, 4).every(step => step.done) ? 4 : steps.findIndex(step => !step.done);
    return <section className={classes}><h2 className="text-xl font-semibold">Edition workflow</h2><p className="hk-muted">{next < 0 ? 'No remaining workflow steps.' : `Next: ${steps[next].label}`}</p>
        <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{steps.map((step, index) => <li key={step.label} aria-current={index === next ? 'step' : undefined} className="hk-market gap-2"><span>{index + 1}. {step.page ? <Link className="underline underline-offset-4" href={`~/hackopoly/${step.page}?edition=${encodeURIComponent(id)}`}>{step.label}</Link> : step.label}</span><span className="hk-tag" data-active={index === next || undefined}>{step.done ? 'Done' : index === next ? 'Next' : 'Pending'}</span></li>)}</ol>
    </section>;
}
function PublicRecap({ summary, busy, save }: { summary: string; busy: boolean; save: (value: string) => Promise<void> }) {
    return <form className={classes} onSubmit={event => { event.preventDefault(); const fields = new FormData(event.currentTarget); void save(value(fields, 'summary')); }}>
        <h2 className="text-xl font-semibold">Public results and highlights</h2><p className="hk-muted">Publish only approved public material. Individual team scores stay private.</p>
        <Field name="summary" label="Public recap"><textarea className="input" rows={4} name="summary" defaultValue={summary} /></Field><button className={actionClass} disabled={busy}>Publish public recap</button>
    </form>;
}
type PendingWrite = { route: string; body: Record<string, unknown> };
class UncertainWrite extends Error {}
const stageActions: Record<Stage, [string, string][]> = {
    setup: [['release', 'Release statements and opening balances']], released: [['openInterest', 'Open interest']],
    interest: [['closeInterest', 'Close interest'], ['pause', 'Pause'], ['resume', 'Resume'], ['extend', 'Extend']],
    interest_closed: [['finalise', 'Finalise prices'], ['openPurchase', 'Open purchases'], ['reopenInterest', 'Reopen interest']],
    purchase: [['closePurchase', 'Close purchases'], ['development', 'Start development'], ['pause', 'Pause'], ['resume', 'Resume'], ['extend', 'Extend']],
    development: [['monopolyNight', 'Start Monopoly Night']], monopoly_night: [['pause', 'Pause battles'], ['resume', 'Resume battles'], ['freeze', 'Freeze leaderboard']], frozen: [['complete', 'Complete edition']],
    completed: [['publishResults', 'Publish team results']],
};
const show = (value: unknown) => value === null || value === undefined ? '—' : typeof value === 'object' ? JSON.stringify(value) : String(value);
const classes = 'hk-admin-panel space-y-4';
const actionClass = 'hk-button';
function Field({ name, label, defaultValue, type = 'text', required = true, min, max, children }: { name: string; label: string; defaultValue?: string | number; type?: string; required?: boolean; min?: number; max?: number; children?: ReactNode }) {
    return <label className="grid gap-1 text-sm">{label}{children ?? (type === 'number' ? <NumericInput name={name} className="input w-full" min={min} max={max} required={required} defaultValue={typeof defaultValue === 'number' ? defaultValue : undefined} /> : <input name={name} type={type} className="input w-full" required={required} defaultValue={defaultValue} />)}</label>;
}
function requiredNumber(fields: FormData, name: string) {
    const raw = fields.get(name);
    if (typeof raw !== 'string' || !raw.trim() || !Number.isFinite(Number(raw))) throw new Error(`Enter a valid ${name === 'value' ? 'score' : name}.`);
    return Number(raw);
}
function availableStageActions(edition: Edition) {
    if (edition.rules?.liveAuction && edition.stage === 'released') return [['development', 'Start development after all auctions']];
    return stageActions[edition.stage].filter(([action]) => {
        if (action === 'resume') return edition.pausedRemainingMs !== null;
        if (action === 'pause' || action === 'extend') return edition.pausedRemainingMs === null && (edition.stage === 'monopoly_night' || Boolean(edition.stageEndsAt));
        if (action === 'finalise') return !edition.pricesFinalisedAt;
        if (action === 'openPurchase') return Boolean(edition.pricesFinalisedAt);
        if (action === 'closePurchase') return !edition.purchasesClosed;
        if (action === 'development') return edition.purchasesClosed;
        if (action === 'publishResults') return Boolean(edition.resultRevision && edition.resultRevision !== edition.publishedResultRevision);
        return true;
    });
}
const sectionTitles: Record<Section, string> = { '': 'Overview', teams: 'Teams', statements: 'Problem statements', purchases: 'Allocations', auction: 'Auction', battles: 'Battles', scores: 'Judging & results', exports: 'Reports' };
const sectionHelp: Record<Section, string> = { '': 'Run the current edition, prepare the next and keep past results separate.', teams: 'Review registrations, check full rosters and prepare teams for gameplay.',
    statements: 'Prepare the problem catalogue by domain and review release readiness.', purchases: 'See which problems teams received and review their point balances.',
    auction: 'Track domain progress, open bidding rounds and finalise allocations.', battles: 'Review Monopoly Night matchups and record decisions.', scores: 'Record judging decisions and review frozen standings and results.', exports: 'Download edition records for reporting or reconciliation.' };
const getDetail = (editionId: string, section: Section): Promise<Detail> => read('editions', { action: 'get', editionId, registrationStats: section === '', auctionProgress: section === '' || section === 'auction' });
const emptyDirectory: Directory = { teams: [], statements: [] };
const stageLabels: Record<Stage, string> = { setup: 'Setup & registration', released: 'Problems released', interest: 'Interest open', interest_closed: 'Interest closed', purchase: 'Problem purchases', development: 'Development', monopoly_night: 'Monopoly Night', frozen: 'Standings frozen', completed: 'Completed' };
const reportLabels: Record<string, string> = { registrations: 'Registration directory', teams: 'Gameplay team directory', interest: 'Statement interest', prices: 'Statement prices', purchases: 'Purchases & allocations', balances: 'Team balances', ledger: 'Points ledger', battles: 'Battle results', auction: 'Auction allocations', leaderboard: 'Frozen leaderboard', scores: 'Final judging results', corrections: 'Audit corrections' };
function TeamChoice({ teams, name = 'team', label = 'Team' }: { teams: TeamOption[]; name?: string; label?: string }) {
    return <Field name={name} label={label}><select className="hk-input" name={name} required defaultValue=""><option value="">{teams.length ? 'Choose a team' : 'No eligible teams available'}</option>{teams.map(team => <option key={team.id} value={team.id}>{teamLabel(team)}</option>)}</select></Field>;
}
async function request(route: string, body: Record<string, unknown>) {
    const headers = await getAuthHeaders();
    if (!headers) throw new Error('Sign in to the admin workspace.');
    let response: Response;
    try {
        response = await fetch(`/api/admin/hackopoly/${route}`, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(45_000) });
    } catch { throw new UncertainWrite('The server could not be reached.'); }
    if (response.status >= 500) throw new UncertainWrite('The server could not confirm the action.');
    if (!response.ok) { const err = await response.json().catch(() => null); throw new Error(err?.error ?? 'Action failed.'); }
    return response;
}
const read = async (route: string, body: Record<string, unknown>) => (await request(route, body)).json();
const value = (form: FormData, name: string) => String(form.get(name) ?? '').trim();
type TeamNames = Record<string, { name: string | null; captain: string | null; hackopolyTeamId: string | null } | null>;
function teamName(row: Row, field: string, fallback = 'Team unavailable') { return (row.teamNames as TeamNames | undefined)?.[field]?.name ?? fallback; }
function namedTeam(row: Row, field: string, fallback?: string) {
    const captain = (row.teamNames as TeamNames | undefined)?.[field]?.captain;
    const shortId = asText(row.hackopolyTeamId) ?? (row.teamNames as TeamNames | undefined)?.[field]?.hackopolyTeamId;
    return <>{shortId && <span className="hk-tag mr-2">{shortId}</span>}{teamName(row, field, fallback)}{captain && <small className="hk-muted block">Captain: {captain}</small>}</>;
}
function columns(section: Section, mode: string, domains: { id: string; name: string }[]): [string, (row: Row) => ReactNode][] {
    const field = (label: string, key: string): [string, (row: Row) => ReactNode] => [label, row => recordText(row[key])];
    const state = (row: Row) => <span className="hk-tag">{titleCase(asText(row.status) ?? 'Not recorded')}</span>;
    if (section === 'statements') return [field('Code', 'code'), field('Problem statement', 'title'), ['Domain', row => domainLabel(domains, row.domainId)], field('Base price', 'basePrice'), field('Auction slots', 'auctionSlots'), field('Final price', 'finalPrice'), ['Status', row => <span className="hk-tag">{row.archived ? 'Archived' : row.published ? 'Ready for release' : 'Draft'}</span>]];
    if (section === 'purchases') return [['Team', row => namedTeam(row, 'team')], ['Problem statement', row => asText(row.statementName) ?? 'Statement unavailable'], field('Points paid', 'price'), field('Remaining points', 'balanceAfter'), ['Status', row => <span className="hk-tag">{row.status === 'reversed' ? 'Refunded' : 'Allocated'}</span>]];
    if (section === 'battles') return [['Attacking team', row => namedTeam(row, 'attacker')], ['Challenged team', row => namedTeam(row, 'defender')], field('Category', 'category'), ['Status', state], ['Winner', row => row.winnerId ? namedTeam(row, 'winner') : '—']];
    if (mode === 'standings') return [field('Rank', 'rank'), ['Team', row => <>{(asText(row.hackopolyTeamId) ?? (row.teamNames as TeamNames | undefined)?.team?.hackopolyTeamId) && <span className="hk-tag mr-2">{asText(row.hackopolyTeamId) ?? (row.teamNames as TeamNames | undefined)?.team?.hackopolyTeamId}</span>}{asText(row.name) ?? teamName(row, 'team')}{(row.teamNames as TeamNames | undefined)?.team?.captain && <small className="hk-muted block">Captain: {(row.teamNames as TeamNames).team?.captain}</small>}</>], ['Domain', row => domainLabel(domains, row.domainId)], field('Board points', 'points'), field('Final total', 'total')];
    return [['Team', row => namedTeam(row, 'team')], field('Idea score', 'idea'), field('Final score', 'final'), ['Status', row => <span className="hk-tag">{row.disqualified ? 'Disqualified' : row.final == null ? 'Awaiting final score' : 'Final score recorded'}</span>]];
}
export default function OrganiserHub({ section = '', initialId = '', initialView = '' }: { section?: Section; initialId?: string; initialView?: 'review' | 'standings' | '' }) {
    const confirm = useActionDialog();
    const [editions, setEditions] = useState<Summary[]>([]);
    const [nextEdition, setNextEdition] = useState<string | null>(null);
    const access = useAccess();
    const { isCTO } = access;
    const canManage = canHackopoly(access, 'manage');
    const canJudge = canHackopoly(access, 'judge');
    const [id, setId] = useState(initialId);
    const [detail, setDetail] = useState<Detail | null>(null);
    const [rows, setRows] = useState<Row[]>([]);
    const [cursor, setCursor] = useState<string | null>(null);
    const [mode, setMode] = useState(initialView === 'standings' ? 'standings' : 'list');
    const [selected, setSelected] = useState<Row | null>(null);
    const [notice, setNotice] = useState('');
    const [busy, setBusy] = useState(false);
    const [pendingWrite, setPendingWrite] = useState<PendingWrite | null>(null);
    const toast = useToast();
    const [directory, setDirectory] = useState<Directory>(emptyDirectory);
    const [queue, setQueue] = useState(initialView === 'review' ? 'review' : 'all');
    const [selection, setSelection] = useState<string[]>([]);
    const [shortSearch, setShortSearch] = useState('');
    const [foundId, setFoundId] = useState('');
    const [backfill, setBackfill] = useState<{ assigned: number; next: string | null } | null>(null);
    const [rowsReady, setRowsReady] = useState(false);
    const [manualTeam, setManualTeam] = useState<Row | null>(null);
    const [manualKey, setManualKey] = useState(0);
    const [auctionDomain, setAuctionDomain] = useState('');
    const [projector, setProjector] = useState(false);
    const [invites, setInvites] = useState<Row[]>([]);
    const updateAuctionProgress = useCallback((domain: string, status: string) => {
        setDetail(current => !current || !current.auction?.some(room => room.id === domain && room.status !== status) ? current : { ...current, auction: current.auction.map(room => room.id === domain ? { ...room, status } : room) });
    }, []);
    const [exportCursor, setExportCursor] = useState<{ key: string; cursor: string } | null>(null);
    const refreshEditions = async (after?: string) => {
        const data = await read('editions', { action: 'list', ...(after ? { cursor: after } : {}) });
        setEditions(current => after ? [...current, ...data.rows] : data.rows);
        setNextEdition(data.next);
    };
    useEffect(() => {
        let ignore = false;
        void read('editions', { action: 'list' }).then(data => {
            if (!ignore) { setEditions(data.rows); setNextEdition(data.next); }
        }).catch(error => { if (!ignore) setNotice(error.message); });
        return () => { ignore = true; };
    }, []);
    useEffect(() => {
        if (!id) return;
        let ignore = false;
        void getDetail(id, section).then(data => {
            if (ignore) return;
            setDetail(data);
            if (section !== 'teams') return;
            const action = canManage && data.edition.eventId ? 'registrations' : 'list';
            setMode(action);
            return read('teams', { action, editionId: id, limit: 100, ...(action === 'list' && canManage ? { contacts: true } : {}) }).then(page => {
                if (!ignore) { setMode(action); setRows(page.rows); setCursor(page.next); setRowsReady(true); }
            });
        }).catch(error => { if (!ignore) { setNotice(error.message); setRowsReady(true); } });
        if (section && section !== 'teams' && section !== 'exports' && section !== 'auction') {
            const action = section === 'scores' && initialView === 'standings' && id === initialId ? 'standings' : 'list';
            void read(section, { action, editionId: id }).then(data => {
                if (!ignore) { setMode(action); setRows(data.rows); setCursor(data.next); setRowsReady(true); }
            }).catch(error => { if (!ignore) { setNotice(error.message); setRowsReady(true); } });
        }
        return () => { ignore = true; };
    }, [id, section, canManage, initialId, initialView]);
    const edition = detail?.edition;
    const domains = edition?.rules?.domains ?? [];
    const readOnly = !edition || edition.status === 'archived' || edition.outcome === 'cancelled';
    const canBattle = canJudge && !readOnly && edition?.stage === 'monopoly_night' && edition.pausedRemainingMs === null && !edition.operationId;
    const canAssign = canManage && !readOnly && !edition?.rules?.liveAuction && (edition?.stage === 'purchase' || edition?.stage === 'development') && !edition.operationId;
    const canAdjust = canManage && !readOnly && edition?.status === 'published' && !edition.operationId &&
        ['released', 'interest', 'interest_closed', 'purchase', 'development', 'monopoly_night'].includes(edition.stage) && !(edition.rules?.liveAuction && edition.stage === 'released');
    const canScore = canJudge && !readOnly && !edition?.operationId && Boolean(edition && ['development', 'monopoly_night', 'frozen'].includes(edition.stage));
    const setup = Boolean(edition?.stage === 'setup' && !readOnly && !edition.operationId);
    const review = setup && edition?.status === 'published' && Boolean(edition.eventId);
    const useDirectory = Boolean(edition && (section === 'auction' && canManage && edition.rules?.liveAuction && edition.status === 'published' && edition.stage === 'released' && !readOnly && !edition.operationId ||
        section === 'teams' && setup && canManage && edition.rules?.invitesEnabled || section === 'purchases' && (canAssign || canAdjust) || section === 'battles' && canBattle || section === 'scores' && canScore ||
        section === '' && isCTO && !edition.operationId && !edition.revisionPending && edition.outcome !== 'cancelled' && (edition.frozenRevision || ['development', 'monopoly_night', 'frozen', 'completed'].includes(edition.stage))));
    const needStatements = section === 'purchases' && canAssign || section === '' && Boolean(edition?.rules?.liveAuction);
    useEffect(() => {
        if (!id || !useDirectory) return;
        let ignore = false;
        void read('teams', { action: 'directory', editionId: id, statements: needStatements }).then((data: Directory) => {
            if (!ignore) setDirectory(data);
        }).catch(() => { if (!ignore) setNotice('Could not load the team or statement choices. Reload the workspace to try again.'); });
        return () => { ignore = true; };
    }, [id, useDirectory, needStatements]);
    const teamOptions = [...directory.teams].sort((a, b) => teamLabel(a).localeCompare(teamLabel(b)));
    const statementOptions = [...directory.statements].sort((a, b) => statementLabel(a).localeCompare(statementLabel(b)));
    const statementChoice = (required = true) => <Field name="statement" label={required ? 'Problem statement' : 'Replacement statement (optional)'}><select className="hk-input" name="statement" required={required} defaultValue=""><option value="">{required ? 'Choose a released, priced statement' : 'Keep current statement'}</option>{statementOptions.filter(statement => statement.published && !statement.archived && (!required || statement.priced)).map(statement => <option key={statement.id} value={statement.id}>{statementLabel(statement)}</option>)}</select></Field>;
    const select = (next: string) => {
        if (next === id) return;
        const url = new URL(window.location.href);
        if (next) url.searchParams.set('edition', next); else url.searchParams.delete('edition');
        url.searchParams.delete('view');
        window.history.replaceState(null, '', url);
        setId(next); setDetail(null); setRows([]); setCursor(null); setSelected(null); setMode('list'); setNotice('');
        setExportCursor(null); setInvites([]); setDirectory(emptyDirectory); setQueue('all'); setRowsReady(false); setSelection([]); setShortSearch(''); setFoundId(''); setBackfill(null); setManualTeam(null); setAuctionDomain(''); setProjector(false);
    };
    async function operate(fn: () => Promise<void>) {
        setBusy(true); setNotice('');
        try { await fn(); } catch (error) { const message = error instanceof Error ? error.message : 'Unable to finish this action.'; setNotice(message); toast.error(message); }
        finally { setBusy(false); }
    }
    async function list(action = 'list', after?: string, shortId?: string) {
        if (!section || section === 'exports' || section === 'auction') return;
        const page = await read(section, { action, editionId: id, ...(section === 'teams' ? { limit: 100, ...(action === 'list' && canManage ? { contacts: true } : {}) } : {}), ...(after ? { cursor: after } : {}), ...(shortId ? { shortId } : {}) });
        if (!after) { setFoundId(shortId ?? ''); setSelection([]); }
        setRows(current => after ? [...current, ...page.rows] : page.rows); setCursor(page.next); setMode(action); setRowsReady(true);
    }
    async function registrationDecision(body: Record<string, unknown>) {
        const headers = await getAuthHeaders();
        if (!headers) throw new Error('Sign in again before reviewing teams.');
        const response = await fetch('/api/registrations', { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ eventId: edition?.eventId, ...body }) });
        const result = await response.json().catch(() => null);
        if (!response.ok || !result) throw new Error(result?.error ?? 'Could not save the decision. Refresh the registrations and try again.');
        return result;
    }
    function applyApprovals(approvals: { registrationId: string; hackopolyTeamId: string | null }[]) {
        const approved = new Map(approvals.map(entry => [entry.registrationId, entry.hackopolyTeamId]));
        setRows(current => current.map(row => approved.has(row.id) ? { ...row, status: 'registered', registrationStatus: 'registered', approvalStatus: 'approved', hackopolyTeamId: approved.get(row.id) } : row));
        setSelection(current => current.filter(key => !approved.has(key)));
    }
    async function mutate(route: string, action: string, extra: Record<string, unknown> = {}) {
        if (!edition || !id) return;
        if (pendingWrite) throw new Error('Resolve the unconfirmed action before making another change.');
        return submitWrite({ route, body: { action, editionId: id, requestId: crypto.randomUUID(), revision: edition.revision, ...extra } });
    }
    async function submitWrite(write: PendingWrite) {
        const { route, body } = write;
        const action = body.action;
        let response: Response;
        try {
            response = await request(route, body);
        } catch (error) {
            if (error instanceof UncertainWrite) {
                setPendingWrite(write);
                throw new Error('The outcome is unknown. Retry the same request to check it without applying it twice.');
            }
            setPendingWrite(null);
            throw error;
        }
        setPendingWrite(null);
        if (route === 'editions' && action === 'create') {
            const result = await response.json() as { editionId: string };
            select(result.editionId); toast.success('Draft created.');
            await refreshEditions();
            setNotice('Draft created. Review registration settings to continue.');
            return;
        }
        if (action === 'deleteRehearsal' || action === 'deleteDraft' || action === 'purgeArchive') { select(''); toast.success('Edition deleted.'); await refreshEditions(); setNotice('Edition deleted.'); return; }
        try {
            setDetail(await getDetail(id, section));
            if (route === 'editions') await refreshEditions();
            if (section && section === route && section !== 'exports') await list(mode);
            if (route === 'teams' && useDirectory) setDirectory(await read('teams', { action: 'directory', editionId: id, statements: needStatements }));
            if (route === 'teams' && action === 'edit') setManualTeam(null);
            if (route === 'teams' && action === 'create') setManualKey(key => key + 1);
        } catch { setNotice('Saved, but the workspace could not refresh. Reload before making another change.'); return; }
        const message = route === 'teams' ? ({ create: 'Team added.', edit: 'Team roster updated.', sync: 'Approved team imported.', reconcile: 'Imported roster reconciled.', withdraw: 'Team withdrawn.' } as Record<string, string>)[String(action)] ?? 'Saved.' : 'Saved.';
        setNotice(message); toast.success(message);
    }
    async function confirmed(route: string, action: string, title: string, withReason = false, extra: Record<string, unknown> = {}) {
        const answer = await confirm({ title, description: action === 'purgeArchive' ? 'Permanently remove this edition, its results, participant data and linked event. Only a minimal deletion audit entry remains.' : `This affects only ${edition?.name ?? 'the selected edition'}.`, action: title,
            destructive: ['cancel', 'archive', 'refund', 'void', 'deleteRehearsal', 'deleteDraft', 'purgeArchive', 'correctPoints'].includes(action), ...(withReason ? { field: { label: action === 'extend' ? 'Minutes and reason (for example: 5 Network outage)' : 'Reason', maxLength: 500 } } : {}) });
        if (answer === null) return;
        await operate(async () => {
            const [minutes, ...why] = answer.trim().split(/\s+/);
            if (action === 'extend' && (!/^\d+$/.test(minutes) || Number(minutes) < 1 || Number(minutes) > 120)) throw new Error('Enter a whole number of minutes from 1 to 120.');
            await mutate(route, action, { ...extra, ...(route === 'editions' || (route === 'stage' && action === 'publishResults') ? { confirmed: true } : {}),
                ...(withReason ? action === 'extend' ? { minutes: Number(minutes), reason: why.join(' ') } : { reason: answer } : {}) });
        });
    }
    function runForm(event: FormEvent<HTMLFormElement>, fn: (fields: FormData) => Promise<void>) {
        event.preventDefault(); const fields = new FormData(event.currentTarget);
        void operate(() => fn(fields));
    }
    return <div className="hk hk-admin hk-shell space-y-6 p-4 sm:p-6">
        <header className="hk-masthead"><div><p className="hk-kicker">ReLU / Event operations</p><h1 className="hk-title mt-2">Hackopoly · {sectionTitles[section]}</h1><p className="hk-intro mt-3">{sectionHelp[section]}</p></div><span className="hk-emblem" aria-hidden><LayoutDashboard /></span></header>
        <nav aria-label="Hackopoly workspace" className="hk-nav">{sections.map(tab => <Link key={tab} className={actionClass} aria-current={section === tab ? 'page' : undefined} href={`~/hackopoly${tab ? `/${tab}` : ''}${id ? `?edition=${encodeURIComponent(id)}` : ''}`}>{sectionTitles[tab]}</Link>)}</nav>
        <Field name="edition" label="Current workspace edition"><select className="input" disabled={busy || Boolean(pendingWrite)} value={id} onChange={e => select(e.target.value)}><option value="">Choose an edition</option>
            {id && !editions.some(item => item.id === id) && <option value={id}>{edition?.name ?? 'Selected edition'}</option>}
            {editions.map(item => <option key={item.id} value={item.id}>{item.code} · {item.name} ({item.rehearsal ? 'Rehearsal' : editionStatus(item)})</option>)}</select></Field>
        {nextEdition && <button type="button" className={actionClass} disabled={busy} onClick={() => void operate(() => refreshEditions(nextEdition))}>Load more editions</button>}
        <p className="hk-notice hk-muted" role="status">{notice}</p>
        {pendingWrite && <button type="button" className={actionClass} disabled={busy} onClick={() => void operate(() => submitWrite(pendingWrite))}>Retry the same request</button>}
        {!id && !notice && <p className="hk-admin-panel hk-muted">Choose an edition to open its controls, reports and history.</p>}
        {id && !edition && !notice && <p className="hk-admin-panel" role="status">Loading edition workspace…</p>}
        {canManage && section === '' && <details className={classes} open={!id || undefined}>
            <summary className="cursor-pointer text-xl font-semibold">New or duplicate edition</summary>
            <EditionEditor key={id || 'new'} busy={busy || Boolean(pendingWrite)} editions={editions} save={data => operate(() => submitWrite({ route: 'editions', body: {
                action: 'create', requestId: crypto.randomUUID(), code: data.code, name: data.details.name, rehearsal: data.rehearsal,
                details: data.details, ...(data.sourceId ? { sourceId: data.sourceId } : {}), ...(data.schedule ? { schedule: data.schedule } : {}),
            } }))} />
        </details>}
        {edition && <>
            <div className={classes}>
                <div className="hk-actions"><span className="hk-tag" data-active={edition.status === 'published' && !edition.outcome || undefined}>{edition.rehearsal ? 'Private rehearsal' : editionStatus(edition)}</span>{edition.operationId && <span className="hk-tag">Operation in progress</span>}</div>
                <h2 className="text-2xl font-semibold">{edition.name} · {edition.code}</h2>
                <dl className="hk-ops-metrics">
                    <div><dt>Stage</dt><dd>{edition.outcome === 'cancelled' ? 'Cancelled' : stageLabels[edition.stage] ?? 'Stage not recorded'}</dd></div>
                    <div><dt>Gameplay teams</dt><dd>{edition.teamCount}</dd></div>
                    <div><dt>Registration</dt><dd>{detail.registration?.status ? titleCase(detail.registration.status) : 'Not linked'}</dd></div>
                    <div><dt>Gameplay approval</dt><dd>{edition.approval?.revision === edition.ruleRevision ? 'Approved' : 'Required'}</dd></div>
                    <div><dt>Results</dt><dd>{edition.revisionPending || edition.publishedResultRevision && edition.resultRevision && edition.publishedResultRevision !== edition.resultRevision ? 'Revision pending' : edition.publishedResultRevision ? 'Published' : edition.resultRevision ? 'Ready to publish' : edition.frozenRevision ? 'Standings frozen' : 'Not published'}</dd></div>
                </dl>
                {edition.stageEndsAt && <p className="hk-muted">Window ends {new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'medium', timeZone: edition.timezone }).format(edition.stageEndsAt)}</p>}
                {edition.pausedRemainingMs != null && <p className="hk-tag">Paused · {edition.stage === 'monopoly_night' ? 'battles locked' : `${Math.ceil(edition.pausedRemainingMs / 1000)} seconds remaining`}</p>}
                <TechnicalDetails ids={{ 'Edition ID': id, 'Event ID': edition.eventId }} />
            </div>
            {section === '' && detail.counts && <section className={classes}>
                <div className="hk-market gap-2"><div><h2 className="text-xl font-semibold">Registration activity</h2><p className="hk-muted">{detail.counts.total} submitted · {detail.counts.pending} awaiting decision</p></div><Link className={actionClass} href={`~/hackopoly/teams?edition=${encodeURIComponent(id)}${canManage && detail.counts.pending > 0 ? '&view=review' : ''}`}>{canManage && detail.counts.pending > 0 ? 'Review pending teams' : 'Open team workspace'}</Link></div>
            </section>}
            {section === '' && detail.auction?.length > 0 && <div className={classes}>
                <div className="hk-market gap-2"><h2 className="text-xl font-semibold">Auction progress · {detail.auction.filter(room => room.status === 'Complete').length} / {detail.auction.length} domains complete</h2><Link className={actionClass} href={`~/hackopoly/auction?edition=${encodeURIComponent(id)}`}>Open auction workspace</Link></div>
                <ul className="hk-actions">{detail.auction.map(room => <li className="hk-tag" key={room.id}>{room.name}: {room.status}</li>)}</ul>
            </div>}
            {section === '' && (edition.resultRevision || edition.frozenRevision) && <div className={`${classes} hk-market gap-2`}><span>Edition standings and judging results</span><Link className={actionClass} href={`~/hackopoly/scores?edition=${encodeURIComponent(id)}&view=standings`}>View results</Link></div>}
            {section === '' && <>
                <EditionWorkflow edition={edition} id={id} registrationApproved={detail.registrationApproved} />
                {canManage && !readOnly && edition.stage === 'setup' && !edition.operationId && <details className={classes}>
                    <summary className="cursor-pointer text-xl font-semibold">Configure event, registration and domains</summary>
                    <p className="hk-muted">Changes here also update the linked registration event. Saving dates does not close or reopen registration; use the controls below to change its status.</p>
                    <EditionEditor key={id} edition={edition} timing={detail.registration} busy={busy || Boolean(edition.operationId) || Boolean(pendingWrite)} save={data => operate(() => mutate('editions', 'update', { details: data.details, ...(data.schedule ? { schedule: data.schedule } : {}) }))} />
                </details>}
                {canManage && !edition.rehearsal && edition.stage === 'completed' && edition.publishedResultRevision && !edition.operationId && !edition.outcome && <PublicRecap summary={edition.archiveSummary} busy={busy} save={archiveSummary => confirmed('editions', 'publishRecap', 'Publish public recap', false, { archiveSummary })} />}
                <section className={classes}><h2 className="text-2xl font-semibold">Readiness and controls</h2>
                    {detail.registrationBlockers.length ? <ul className="list-disc pl-5">{detail.registrationBlockers.map(blocker => <li key={blocker}>{blocker}</li>)}</ul> : <p>Registration settings: {detail.registrationApproved || edition.rehearsal ? 'approved or not needed' : 'approval needed'}</p>}
                    <p>Gameplay approval: {edition.approval?.revision === edition.ruleRevision ? 'approved' : 'approval needed'}</p>
                    <div className="flex flex-wrap gap-2">
                    {canManage && !readOnly && edition.stage === 'setup' && !edition.operationId && [['approveRegistration', 'Approve registration'], ['approveRules', 'Approve gameplay rules'], edition.status === 'draft' ? ['publish', 'Publish edition'] : ['unpublish', 'Return to draft']].filter(([action]) => action === 'approveRegistration' ? !edition.rehearsal && !detail.registrationApproved : action !== 'unpublish' || detail.canUnpublish).map(([action, text]) => <button type="button" disabled={busy || (action === 'approveRegistration' && detail.registrationBlockers.length > 0) || (action === 'publish' && !edition.rehearsal && !detail.registrationApproved)} className={actionClass} key={action} onClick={() => void confirmed('editions', action, text)}>{text}</button>)}
                    {((canManage && !readOnly && edition.status === 'published') || (isCTO && edition.revisionPending)) && (edition.operationId ? [['continue', 'Process next operation batch']] : edition.revisionPending ? [['complete', 'Regenerate revised results'], ['publishResults', 'Publish revised results']] : availableStageActions(edition)).map(([action, text]) => <button type="button" disabled={busy} className={actionClass} key={action} onClick={() => void confirmed('stage', action, text, ['pause', 'resume', 'extend', 'closeInterest', 'closePurchase', 'reopenInterest'].includes(action))}>{text}</button>)}
                    {canManage && edition.eventId?.startsWith('hackopoly-') && edition.status === 'published' && edition.stage === 'setup' && !edition.operationId && !edition.outcome && detail.registration && (detail.registration.status !== 'closed' || detail.registration.manuallyClosed) && <button className={actionClass} disabled={busy} onClick={() => { const reopen = detail.registration?.manuallyClosed === true; void confirmed('editions', reopen ? 'reopenRegistration' : 'closeRegistration', reopen ? 'Reopen team registration' : 'Close team registration'); }}>{detail.registration.manuallyClosed ? 'Reopen team registration' : 'Close team registration'}</button>}
                    {canManage && !edition.operationId && !edition.revisionPending && edition.status === 'published' && (edition.stage === 'completed' && (edition.rehearsal || edition.publishedResultRevision) || edition.outcome === 'cancelled') && <button className={actionClass} disabled={busy} onClick={() => void confirmed('editions', 'archive', 'Archive edition')}>Archive edition</button>}
                    {canManage && edition.rehearsal && (!edition.operationId || edition.operationId === 'rehearsal-delete') && <button className={actionClass} disabled={busy} onClick={() => void confirmed('editions', 'deleteRehearsal', 'Delete private rehearsal')}>Delete private rehearsal</button>}
                    {isCTO && (edition.status === 'archived' && !edition.operationId || edition.operationId === 'archive-purge') && <button className={actionClass} disabled={busy} onClick={() => void confirmed('editions', 'purgeArchive', 'Permanently delete archived edition')}>{edition.operationId === 'archive-purge' ? 'Resume permanent deletion' : 'Permanently delete archived edition'}</button>}
                    {canManage && !edition.rehearsal && edition.status === 'draft' && detail.canDeleteDraft && <button className={actionClass} disabled={busy} onClick={() => void confirmed('editions', 'deleteDraft', 'Delete unused draft and registration event')}>Delete unused draft</button>}
                    {isCTO && !readOnly && edition.status === 'published' && edition.stage !== 'completed' && !edition.operationId && <button className={actionClass} disabled={busy} onClick={() => void confirmed('editions', 'cancel', 'Cancel edition', true)}>Cancel edition</button>}
                    </div>
                </section>
                {isCTO && edition.frozenRevision && !edition.operationId && !edition.revisionPending && edition.outcome !== 'cancelled' && <form className={classes} onSubmit={event => {
                    event.preventDefault(); const fields = new FormData(event.currentTarget);
                    void confirmed('stage', 'correctPoints', 'Start an exceptional correction', false, {
                        teamId: value(fields, 'team'), account: value(fields, 'account'), amount: requiredNumber(fields, 'amount'), reason: value(fields, 'reason'), confirmed: true,
                    });
                }}><h2 className="text-xl font-semibold">CTO-only frozen points correction</h2>
                    <p>Appends a compensating entry and generates a new frozen snapshot. Existing result exports are retained.</p>
                    <TeamChoice teams={teamOptions} /><Field name="account" label="Account"><select name="account" className="input"><option value="board">Leaderboard</option><option value="wallet">Wallet</option></select></Field>
                    <Field name="amount" label="Signed adjustment" type="number" min={-1000000} max={1000000} /><Field name="reason" label="Audit reason" />
                    <button className={actionClass} disabled={busy}>Review correction</button></form>}
                {isCTO && !edition.operationId && !edition.revisionPending && edition.outcome !== 'cancelled' && ['development', 'monopoly_night', 'frozen', 'completed'].includes(edition.stage) && <details className={classes}>
                    <summary className="cursor-pointer text-xl font-semibold">Audited corrections</summary>
                    <p className="hk-muted">Existing payments and exports are retained. Frozen corrections require regenerating and explicitly publishing results.</p>
                    {edition.rules?.liveAuction && <form className="hk-actions" onSubmit={event => {
                        event.preventDefault(); const form = new FormData(event.currentTarget); const next = value(form, 'multiplier');
                        void confirmed('stage', 'correctAuction', 'Review allocation correction', false, { teamId: value(form, 'team'),
                            ...(value(form, 'statement') ? { statementId: value(form, 'statement') } : {}), ...(next ? { multiplierMilli: Math.round(1000 * Number(next)) } : {}), reason: value(form, 'reason'), confirmed: true });
                    }}><TeamChoice teams={teamOptions} />{statementChoice(false)}
                        <Field name="multiplier" label="Multiplier override (optional)"><NumericInput className="hk-input" name="multiplier" min="1" max="1.2" step="0.001" /></Field>
                        <Field name="reason" label="Reason" /><button disabled={busy} className={actionClass}>Review auction correction</button></form>}
                    <form className="hk-actions" onSubmit={event => {
                        event.preventDefault(); const form = new FormData(event.currentTarget);
                        void confirmed('stage', 'correctScore', 'Review judging correction', false, { teamId: value(form, 'team'), scoreKind: value(form, 'kind'), score: requiredNumber(form, 'score'), reason: value(form, 'reason'), confirmed: true });
                    }}><TeamChoice teams={teamOptions} /><Field name="kind" label="Score to correct"><select className="hk-input" name="kind"><option value="idea">Idea</option>{edition.frozenRevision && <option value="final">Final project</option>}</select></Field>
                        <Field name="score" label="Corrected score"><NumericInput className="hk-input" name="score" min="0" max="100" step="0.01" required /></Field><Field name="reason" label="Reason" />
                        <button disabled={busy} className={actionClass}>Review score correction</button></form>
                </details>}

            </>}
            {section === 'teams' && <section className={classes}>
                <h2 className="text-xl font-semibold">Team records</h2>
                <div className="hk-actions" role="group" aria-label="Team record views">
                    {canManage && edition.eventId && [['all', 'All registrations'], ['review', 'Review teams'], ['approved', 'Registered / approved teams']].map(([key, name]) => <button type="button" key={key} className={actionClass} aria-pressed={mode === 'registrations' && queue === key} disabled={busy || !rowsReady} onClick={() => {
                        setQueue(key); setSelection([]); if (mode !== 'registrations' || foundId) void operate(() => list('registrations'));
                    }}>{name}</button>)}
                    <button className={actionClass} aria-pressed={mode === 'list'} disabled={busy || !rowsReady} onClick={() => void operate(() => list())}>Gameplay teams</button>
                    {canManage && review && <button className={actionClass} aria-pressed={mode === 'preview'} disabled={busy || !rowsReady || detail.registration?.status !== 'closed'} onClick={() => void operate(() => list('preview'))}>Preview approved imports</button>}
                    <button className={actionClass} disabled={busy || !rowsReady} onClick={() => void operate(() => list(mode, undefined, foundId || undefined))}>Refresh current view</button>
                </div>
                {canManage && edition.eventId && <details className="hk-disclosure">
                    <summary>Find a Hackopoly Team ID or assign missing IDs</summary>
                    <form className="hk-actions" onSubmit={event => {
                        event.preventDefault(); const shortId = shortSearch.trim().toUpperCase();
                        if (!hackopolyIdPattern.test(shortId)) { toast.error('Enter a Hackopoly Team ID, such as HP001.'); return; }
                        setQueue('all'); void operate(() => list('registrations', undefined, shortId));
                    }}><Field name="shortId" label="Hackopoly Team ID"><input className="hk-input" name="shortId" placeholder="HP001" value={shortSearch} onChange={event => setShortSearch(event.target.value)} required maxLength={18} /></Field>
                        <button className={actionClass} disabled={busy}>Find team in this edition</button></form>
                    <button className={actionClass} type="button" disabled={busy || Boolean(edition.operationId)} onClick={async () => {
                        if (!backfill?.next && await confirm({ title: 'Assign missing Hackopoly Team IDs', description: 'Only approved registrations without an ID will receive one. Existing IDs and results will not change.', action: 'Assign missing IDs' }) === null) return;
                        await operate(async () => {
                            const page = await read('teams', { action: 'backfillIds', editionId: id, ...(backfill?.next ? { cursor: backfill.next } : {}) });
                            const assigned = (backfill?.next ? backfill.assigned : 0) + page.assigned;
                            setBackfill({ assigned, next: page.next });
                            if (page.assigned) await list(mode, undefined, foundId || undefined);
                            toast.success(page.next ? `${assigned} assigned so far. Continue to check the next batch.` : `${assigned} missing team IDs assigned.`);
                        });
                    }}>{backfill?.next ? `Continue backfill (${backfill.assigned} assigned)` : 'Backfill IDs for approved registrations'}</button>
                </details>}
                {foundId && <p role="status">Showing the edition-wide match for <strong>{foundId}</strong>. <button className={actionClass} disabled={busy} onClick={() => void operate(() => list('registrations'))}>Clear ID lookup</button></p>}
                {canManage && review && queue === 'review' && selection.length > 0 && <button className={actionClass} disabled={busy} onClick={async () => {
                    if (await confirm({ title: `Approve ${selection.length} teams`, description: 'All selected teams must meet the registration rules. If any team is ineligible, none of the selected teams will be approved.', action: 'Approve selected teams' }) === null) return;
                    await operate(async () => {
                        const { approvals } = await registrationDecision({ action: 'bulkApproveRegistrations', registrationIds: selection });
                        applyApprovals(approvals); toast.success(`${approvals.length} registrations approved.`);
                    });
                }}>Approve {selection.length} selected {selection.length === 1 ? 'team' : 'teams'}</button>}
                {canManage && review && detail.registration?.status !== 'closed' && <p className="hk-muted">Once registration closes, preview and import approved teams for gameplay.</p>}
                {mode === 'registrations' && <p className="hk-muted">Expand a registration to view its roster and available decisions. Approval does not import it into gameplay.</p>}
                {mode === 'preview' && <p className="hk-muted">Import eligible teams or reconcile a registration whose roster changed. Registration and gameplay records remain separate.</p>}
                <TeamRecords key={`${id}:${mode}:${queue}`} rows={rows} mode={mode} queue={queue} domains={domains} min={edition.rules?.teamMinSize ?? null} max={edition.rules?.teamMaxSize ?? null}
                    hasMore={Boolean(cursor)} loading={!rowsReady} timeZone={edition.timezone || 'Asia/Kolkata'} actions={row => <>
                    {canManage && review && mode === 'registrations' && (row.approvalStatus === 'pending' && row.status !== 'cancelled' && row.status !== 'attended' || row.approvalStatus === 'rejected') && (() => {
                        const size = Number(row.memberCount);
                        const eligible = size >= Number(row.min ?? edition.rules?.teamMinSize ?? 1) && (row.max == null || size <= Number(row.max));
                        return <>
                            {queue === 'review' && eligible && <label className="flex items-center gap-2"><input type="checkbox" checked={selection.includes(row.id)} disabled={busy || selection.length >= 50 && !selection.includes(row.id)} onChange={event => {
                                setSelection(current => event.target.checked ? [...current, row.id] : current.filter(key => key !== row.id));
                            }} /> Select {asText(row.teamName) ?? 'team'} for bulk approval</label>}
                            {(row.approvalStatus === 'rejected' ? ['approve'] : ['approve', 'waitlist', 'reject']).map(decision => {
                                const titles: Record<string, string> = { approve: row.approvalStatus === 'rejected' ? 'Reapprove registration' : 'Approve registration', waitlist: 'Move team to waitlist', reject: 'Reject registration' };
                                const title = titles[decision];
                                return <button key={decision} type="button" className={actionClass} disabled={busy || decision === 'approve' && !eligible} onClick={async () => {
                                    if (await confirm({ title, description: `Decision for ${asText(row.teamName) ?? 'this unnamed team'}.`, action: title, destructive: decision === 'reject' }) === null) return;
                                    await operate(async () => {
                                        const result = await registrationDecision({ action: 'reviewRegistration', registrationId: row.id, decision });
                                        if (decision === 'approve') applyApprovals([{ registrationId: row.id, hackopolyTeamId: result.hackopolyTeamId }]);
                                        else await list('registrations', undefined, foundId || undefined);
                                        toast.success(decision === 'approve' ? 'Registration approved.' : decision === 'reject' ? 'Registration rejected.' : 'Team moved to the waitlist.');
                                    });
                                }}>{title}</button>;
                            })}
                        </>;
                    })()}
                    {canManage && review && mode === 'preview' && ['new', 'changed'].includes(String(row.status)) && <button className={actionClass} disabled={busy} onClick={() => {
                        const changed = row.status === 'changed';
                        void confirmed('teams', changed ? 'reconcile' : 'sync', changed ? 'Reconcile changed registration' : 'Import approved team', changed, { registrationId: row.id, domainId: domains.some(domain => domain.id === row.domainId) ? row.domainId : null });
                    }}>{row.status === 'changed' ? 'Reconcile roster' : 'Import approved team'}</button>}
                    {canManage && setup && mode === 'list' && row.status === 'active' && <>
                        {!row.registrationId && <button className={actionClass} disabled={busy} onClick={() => setManualTeam(row)}>Edit manual roster</button>}
                        <button className={actionClass} disabled={busy} onClick={() => void confirmed('teams', 'withdraw', `Withdraw ${asText(row.name) ?? 'team'}`, true, { teamId: row.id })}>Withdraw team</button>
                    </>}
                </>} />
                {cursor && <button className={actionClass} disabled={busy} onClick={() => void operate(() => list(mode, cursor))}>Load more teams</button>}
            </section>}
            {section && section !== 'teams' && section !== 'exports' && section !== 'auction' && <section className={classes}>
                <h2 className="text-xl font-semibold">{section === 'scores' ? mode === 'standings' ? edition.resultRevision ? 'Final results' : 'Frozen standings' : 'Recorded scores' : sectionTitles[section]}</h2>
                <div className="hk-actions"><button className={actionClass} disabled={busy || !rowsReady} onClick={() => void operate(() => list(mode))}>Refresh records</button>
                    {section === 'scores' && (edition.frozenRevision || edition.resultRevision) && <button className={actionClass} disabled={busy || !rowsReady} onClick={() => void operate(() => list(mode === 'standings' ? 'list' : 'standings'))}>{mode === 'standings' ? 'View judging records' : 'View standings & results'}</button>}
                    {canManage && section === 'statements' && <button className={actionClass} disabled={readOnly || edition.stage !== 'setup'} onClick={() => setSelected({ id: '' })}>New statement</button>}
                </div>
                {rows.length ? <div className="overflow-x-auto"><table className="hk-admin-table"><thead><tr>{columns(section, mode, domains).map(([title]) => <th scope="col" key={title}>{title}</th>)}<th scope="col">Actions & details</th></tr></thead>
                    <tbody>{rows.map(row => <tr key={row.id}>{columns(section, mode, domains).map(([title, render]) => <td key={title}>{render(row)}</td>)}<td className="space-y-2">
                        {section === 'statements' && <button className={actionClass} onClick={() => setSelected(row)}>View statement</button>}
                        {section === 'purchases' && row.status === 'active' && canAdjust && !edition.rules?.liveAuction && <button className={actionClass} disabled={busy} onClick={() => void confirmed('purchases', 'refund', 'Refund team purchase', true, { purchaseId: row.id })}>Refund purchase</button>}
                        {section === 'battles' && row.status === 'pending' && canBattle && <div className="hk-actions">
                            {(['attacker', 'defender'] as const).map(key => <button key={key} className={actionClass} disabled={busy} onClick={() => void confirmed('battles', 'result', `Record win for ${teamName(row, key, key)}`, false, { battleId: row.id, winnerId: row[`${key}Id`] })}>{teamName(row, key, titleCase(key))} wins</button>)}
                        </div>}
                        {section === 'battles' && row.status !== 'void' && canBattle && <button className={actionClass} disabled={busy} onClick={() => void confirmed('battles', 'void', 'Void battle', true, { battleId: row.id })}>Void battle</button>}
                        <TechnicalDetails ids={{ [section === 'statements' ? 'Statement ID' : section === 'battles' ? 'Battle ID' : section === 'purchases' ? 'Purchase ID' : 'Team ID']: row.id, 'Domain ID': row.domainId,
                            ...(section === 'purchases' ? { 'Team ID': row.teamId, 'Statement ID': row.statementId } : section === 'battles' ? { 'Attacking team ID': row.attackerId, 'Challenged team ID': row.defenderId } : {}) }} />
                    </td></tr>)}</tbody></table></div> : <p className="hk-muted" role="status">{rowsReady ? `No ${section === 'scores' ? 'judging records' : sectionTitles[section].toLowerCase()} to display yet.` : 'Loading records…'}</p>}
                {cursor && <button className={actionClass} disabled={busy} onClick={() => void operate(() => list(mode, cursor))}>Load more records</button>}
            </section>}
            {canManage && section === 'statements' && !readOnly && !edition.operationId && edition.stage === 'interest_closed' && edition.pricesFinalisedAt && <form className={classes} onSubmit={e => runForm(e, async fields => {
                await mutate('stage', 'overridePrice', { statementId: value(fields, 'statement'), finalPrice: requiredNumber(fields, 'price'), reason: value(fields, 'reason') });
                await list();
            })}>
                <h2 className="text-xl font-semibold">Override a final price</h2>
                <p className="hk-muted">This changes the announced price before purchases open. The reason is recorded in the edition audit.</p>
                <Field name="statement" label="Statement"><select className="hk-input" name="statement" required defaultValue=""><option value="">Choose a statement</option>{rows.filter(row => row.published && !row.archived && row.finalPrice != null).map(row => <option value={row.id} key={row.id}>{show(row.code)} · {show(row.title)}</option>)}</select></Field>
                <Field name="price" label="New final price"><NumericInput className="hk-input" name="price" min={0} max={edition.rules?.priceCap} step={1} required /></Field>
                <Field name="reason" label="Reason for change" /><button className={actionClass} disabled={busy}>Save final price</button>
            </form>}
            {section === 'statements' && selected && <form key={selected.id} className={classes} onSubmit={e => runForm(e, fields => mutate('statements', 'save', {
                ...(selected.id ? { statementId: selected.id } : {}), statement: { code: value(fields, 'code'), domainId: value(fields, 'domain'), title: value(fields, 'title'),
                    summary: value(fields, 'summary'), body: value(fields, 'body'), basePrice: edition.rules?.liveAuction ? 10 : requiredNumber(fields, 'price'), ...(edition.rules?.liveAuction ? { auctionSlots: requiredNumber(fields, 'slots') || null } : {}), published: fields.has('published'), archived: fields.has('archived') },
                ...(value(fields, 'reason') ? { reason: value(fields, 'reason') } : {}),
            }))}><h2 className="text-xl font-semibold">Statement editor</h2>
                <Field name="code" label="Statement code" defaultValue={String(selected.code ?? '')} /><Field name="domain" label="Domain"><select className="input" name="domain" defaultValue={String(selected.domainId ?? '')} required><option value="">Choose domain</option>{edition.rules?.domains.map(domain => <option key={domain.id} value={domain.id}>{domain.name}</option>)}</select></Field>
                <Field name="title" label="Title" defaultValue={String(selected.title ?? '')} /><Field name="summary" label="Summary" defaultValue={String(selected.summary ?? '')} />
                <Field name="body" label="Confidential statement (Markdown)"><textarea className="input" name="body" rows={8} required defaultValue={String(selected.body ?? '')} /></Field>
                {edition.rules?.liveAuction ? <><p className="hk-muted">Opening price: 10 points</p><Field name="slots" label="Auction slots (0 = use edition default)" type="number" min={0} max={64} defaultValue={Number(selected.auctionSlots ?? 0)} /></> : <Field name="price" label="Base price" type="number" min={0} max={1000000} defaultValue={Number(selected.basePrice ?? 0)} />}
                <label className="mr-4 inline-flex gap-2"><input name="published" type="checkbox" defaultChecked={Boolean(selected.published)} /> Ready for release</label>
                <label className="inline-flex gap-2"><input name="archived" type="checkbox" defaultChecked={Boolean(selected.archived)} /> Archived</label>
                <Field name="reason" label="Reason for correction (required after release)" required={false} />
                {canManage && !readOnly && !edition.operationId && edition.stage === 'setup' && <button className={actionClass} disabled={busy}>Save statement</button>}
            </form>}
            {canManage && section === 'teams' && setup && <details className={classes} open={manualTeam ? true : undefined}>
                <summary className="cursor-pointer text-xl font-semibold">{manualTeam ? `Edit ${asText(manualTeam.name) ?? 'manual team'}` : 'Create a team from verified accounts'}</summary>
                <ManualTeamEditor key={manualTeam?.id ?? `${id}:${manualKey}`} team={manualTeam ?? undefined} edition={edition} busy={busy || Boolean(pendingWrite)}
                    lookup={async email => (await read('teams', { editionId: id, action: 'lookup', email })).member}
                    save={data => void operate(() => mutate('teams', manualTeam ? 'edit' : 'create', { ...data, ...(manualTeam ? { teamId: manualTeam.id } : {}) }))}
                    cancel={manualTeam ? () => setManualTeam(null) : undefined} />
            </details>}
            {canManage && section === 'teams' && !readOnly && edition.stage === 'setup' && <section className={classes}>
                <h2 className="text-xl font-semibold">External invitations</h2>
                {!edition.rules?.allowExternal || !edition.rules.invitesEnabled ? <p>Invitations are disabled. Approve external participation and enable invitations in edition rules after email delivery has been tested.</p> : <form className="space-y-3" onSubmit={e => runForm(e, async fields => {
                    const result = await read('invites', { action: 'create', editionId: id, revision: edition.revision, requestId: crypto.randomUUID(), teamId: value(fields, 'team'), email: value(fields, 'email'), hours: requiredNumber(fields, 'hours') });
                    setNotice(result.message ?? `Invitation delivery: ${result.delivery ?? result.status}.`);
                    setInvites((await read('invites', { action: 'list', editionId: id })).rows);
                })}><TeamChoice teams={teamOptions} /><Field name="email" label="Recipient email" type="email" /><Field name="hours" label="Expires in (hours)" type="number" min={1} max={168} defaultValue={24} /><button className={actionClass} disabled={busy}>Send invitation</button></form>}
                <button className={actionClass} disabled={busy} onClick={() => void operate(async () => setInvites((await read('invites', { action: 'list', editionId: id })).rows))}>Load invitation status</button>
                {invites.map(invite => <div key={invite.id} className="flex flex-wrap gap-2 border-t border-[var(--color-border)] pt-2">
                    <span>{teamOptions.find(team => team.id === invite.teamId)?.name ?? 'Team unavailable'} · {titleCase(asText(invite.status) ?? 'Unknown status')} · {titleCase(asText(invite.delivery) ?? 'Delivery not recorded')}</span>
                    {invite.status === 'pending' && ['resend', 'revoke'].map(action => <button key={action} className={actionClass} disabled={busy} onClick={() => void operate(async () => {
                        const result = await read('invites', { action, editionId: id, revision: edition.revision, requestId: crypto.randomUUID(), inviteId: invite.id, ...(action === 'resend' ? { hours: 24 } : {}) });
                        setNotice(result.message ?? `Invitation ${result.status}.`); setInvites((await read('invites', { action: 'list', editionId: id })).rows);
                    })}>{action === 'resend' ? 'Resend invitation' : 'Revoke invitation'}</button>)}
                </div>)}
            </section>}
            {section === 'purchases' && canAssign && <form className={classes} onSubmit={e => runForm(e, fields => mutate('purchases', 'assign', { teamId: value(fields, 'team'), statementId: value(fields, 'statement'), charge: requiredNumber(fields, 'charge'), reason: value(fields, 'reason') }))}>
                <h2 className="text-xl font-semibold">Assign a statement</h2><TeamChoice teams={teamOptions} />{statementChoice()}<Field name="charge" label="Charge" type="number" min={0} max={1000000} /><Field name="reason" label="Reason" /><button className={actionClass} disabled={busy}>Assign</button></form>}
            {section === 'purchases' && canAdjust && <form className={classes} onSubmit={e => runForm(e, fields => mutate('purchases', 'adjust', { teamId: value(fields, 'team'), account: value(fields, 'account'), amount: requiredNumber(fields, 'amount'), reason: value(fields, 'reason') }))}>
                <h2 className="text-xl font-semibold">Correct points</h2><TeamChoice teams={teamOptions} /><Field name="account" label="Account"><select name="account" className="input"><option value="wallet">Wallet</option><option value="board">Leaderboard</option></select></Field><Field name="amount" label="Signed adjustment" type="number" min={-1000000} max={1000000} /><Field name="reason" label="Reason" /><button className={actionClass} disabled={busy}>Apply adjustment</button></form>}
            {section === 'battles' && canBattle && <>
                <form className={classes} onSubmit={e => runForm(e, fields => mutate('battles', 'draw', { attackerId: value(fields, 'attacker'), defenderId: value(fields, 'defender') }))}>
                    <h2 className="text-xl font-semibold">Draw category</h2><TeamChoice teams={teamOptions} name="attacker" label="Attacking team" /><TeamChoice teams={teamOptions} name="defender" label="Challenged team" /><button className={actionClass} disabled={busy}>Draw</button></form>

                <form className={classes} onSubmit={e => runForm(e, fields => mutate('battles', 'surrender', { teamId: value(fields, 'team'), reason: value(fields, 'reason') }))}>
                    <h2 className="text-xl font-semibold">Record surrender</h2><TeamChoice teams={teamOptions} /><Field name="reason" label="Reason" /><button className={actionClass} disabled={busy}>Record surrender</button></form>
            </>}
            {section === 'scores' && canScore && <form className={classes} onSubmit={e => runForm(e, fields => {
                const field = value(fields, 'field'); const why = value(fields, 'reason'); const teamId = value(fields, 'team');
                if (field !== 'disqualify' && !value(fields, 'value')) throw new Error('Enter an explicit score, including 0 if appropriate.');
                return field === 'disqualify' ? mutate('scores', 'disqualify', { teamId, reason: why }) : mutate('scores', 'save', { teamId, field, value: requiredNumber(fields, 'value'), ...(why ? { reason: why } : {}) });
            })}><h2 className="text-xl font-semibold">Judging</h2><TeamChoice teams={teamOptions} /><Field name="field" label="Judging step"><select name="field" className="input"><option value="idea">Idea</option><option value="final">Final</option><option value="disqualify">Disqualify</option></select></Field>
                <Field name="value" label="Score (0 to 100)"><NumericInput className="input" name="value" min="0" max="100" step="0.01" /></Field><Field name="reason" label="Reason (required for corrections or disqualification)" required={false} /><button className={actionClass} disabled={busy}>Record judging decision</button></form>}
            {canManage && section === 'auction' && <section className={classes}>
                <h2 className="text-xl font-semibold">Domain auctions</h2>
                {detail.auction?.length > 0 && <ul className="hk-actions" aria-label="Domain auction progress">{detail.auction.map(room => <li key={room.id}><button className={actionClass} type="button" disabled={edition.stage !== 'released' || readOnly} aria-pressed={auctionDomain === room.id} onClick={() => setAuctionDomain(room.id)}>{room.name} · {room.status}</button></li>)}</ul>}
                {!edition.rules?.liveAuction ? <p className="hk-muted">Enable the live auction in edition settings before approving and releasing gameplay.</p> : edition.stage !== 'released' || edition.status !== 'published' || edition.outcome || edition.operationId ? <p className="hk-muted">{edition.stage === 'setup' ? 'Complete release from Overview to open the auction workspace.' : 'Live auction controls are closed for this edition.'}{edition.stage !== 'setup' && <> <Link className="underline underline-offset-4" href={`~/hackopoly/purchases?edition=${encodeURIComponent(id)}`}>View team allocations</Link> or <Link className="underline underline-offset-4" href={`~/hackopoly/exports?edition=${encodeURIComponent(id)}`}>download auction records</Link>.</>}</p> : <>
                    <Field name="auctionDomain" label="Auction domain"><select className="hk-input" value={auctionDomain} onChange={event => setAuctionDomain(event.target.value)}><option value="">Select a domain</option>{edition.rules.domains.map(domain => <option key={domain.id} value={domain.id}>{domain.name}</option>)}</select></Field>
                    <label className="flex gap-2"><input type="checkbox" checked={projector} onChange={event => setProjector(event.target.checked)} /> Show presentation view</label>
                    {edition.rules.domains.some(domain => domain.id === auctionDomain) && <AuctionRoom key={`${id}:${auctionDomain}`} code={edition.code} admin={{ editionId: id, domainId: auctionDomain }} presentation={projector} onProgress={updateAuctionProgress} teams={teamOptions.filter(team => team.domainId === auctionDomain)} />}
                </>}
            </section>}
            {section === 'exports' && <form className={classes} onSubmit={e => runForm(e, async fields => {
                const report = value(fields, 'report'); const format = value(fields, 'format'); const key = `${report}:${format}`;
                const result = await request('export', { editionId: id, report, format, ...(fields.get('next') && exportCursor?.key === key ? { cursor: exportCursor.cursor } : {}) });
                const url = URL.createObjectURL(await result.blob());
                const a = document.createElement('a'); a.href = url; a.download = `hackopoly-${edition.code}-${report}.${format}`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
                const next = result.headers.get('X-Hackopoly-Next-Cursor'); setExportCursor(next ? { key, cursor: next } : null); setNotice(next ? 'Page downloaded. Another page is available.' : 'Report downloaded.');
            })}><h2 className="text-xl font-semibold">Download an edition report</h2><p className="hk-muted">Reports use the selected edition. Frozen standings and final scores become available after their snapshots are prepared.</p><Field name="report" label="Report"><select className="input" name="report">{Object.entries(reportLabels).map(([report, title]) => <option key={report} value={report} disabled={report === 'registrations' && !edition.eventId || report === 'leaderboard' && !edition.frozenRevision || report === 'scores' && !edition.resultRevision}>{title}</option>)}</select></Field>
                <Field name="format" label="File format"><select className="input" name="format"><option value="csv">CSV</option><option value="xlsx">Excel</option></select></Field>
                {exportCursor && <label className="flex gap-2"><input type="checkbox" name="next" /> Continue the previous report</label>}
                <button className={actionClass} disabled={busy}>Download</button></form>}
        </>}
    </div>;
}
