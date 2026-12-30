'use client';

import NumericInput from './NumericInput';

import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import Link, { useAccess } from '@/components/admin/Workspace';
import { canHackopoly } from '@/lib/hackopoly/access';
import { LayoutDashboard } from 'lucide-react';
import AuctionRoom from './AuctionRoom';
import EditionEditor, { type Timing } from './EditionEditor';
import { useActionDialog } from '@/components/ui/ActionDialog';
import { useToast } from '@/components/ui/Toast';
import { getAuthHeaders } from '@/lib/authHeaders';
import { type Edition, type Stage } from '@/lib/hackopoly/model';

const sections = ['', 'teams', 'statements', 'purchases', 'auction', 'battles', 'scores', 'exports'] as const;
type Section = typeof sections[number];
type Row = Record<string, unknown> & { id: string };
type Summary = { id: string; code: string; name: string; rehearsal: boolean; status: string; startsAt: number | null; stage: Stage; outcome?: string | null };
type Detail = { edition: Edition; registration: Timing | null; registrationBlockers: string[]; registrationApproved: boolean; canDeleteDraft: boolean; canUnpublish: boolean };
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
function label(section: Section) { return section ? section[0].toUpperCase() + section.slice(1) : 'Overview'; }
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
const split = (value: string) => value.split(/[\s,]+/).filter(Boolean);

function listFields(section: Section) {
    if (section === 'teams') return ['label', 'name', 'domainId', 'status', 'wallet', 'board'];
    if (section === 'statements') return ['code', 'title', 'domainId', 'basePrice', 'auctionSlots', 'finalPrice', 'published', 'archived'];
    if (section === 'purchases') return ['teamId', 'statementId', 'price', 'status', 'balanceAfter'];
    if (section === 'battles') return ['attackerId', 'defenderId', 'category', 'status', 'winnerId'];
    return ['idea', 'final', 'disqualified'];
}
export default function OrganiserHub({ section = '', initialId = '' }: { section?: Section; initialId?: string }) {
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
    const [mode, setMode] = useState('list');
    const [selected, setSelected] = useState<Row | null>(null);
    const [notice, setNotice] = useState('');
    const [busy, setBusy] = useState(false);
    const [pendingWrite, setPendingWrite] = useState<PendingWrite | null>(null);
    const toast = useToast();
    const [lookup, setLookup] = useState('');
    const [auctionDomain, setAuctionDomain] = useState('');
    const [projector, setProjector] = useState(false);
    const [invites, setInvites] = useState<Row[]>([]);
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
        void read('editions', { action: 'get', editionId: id }).then(data => { if (!ignore) setDetail(data); }).catch(error => { if (!ignore) setNotice(error.message); });
        if (section && section !== 'exports' && section !== 'auction') void read(section, { action: 'list', editionId: id }).then(data => {
            if (!ignore) { setRows(data.rows); setCursor(data.next); }
        }).catch(error => { if (!ignore) setNotice(error.message); });
        return () => { ignore = true; };
    }, [id, section]);
    const edition = detail?.edition;
    const readOnly = !edition || edition.status === 'archived' || edition.outcome === 'cancelled';
    const canBattle = canJudge && !readOnly && edition?.stage === 'monopoly_night' && edition.pausedRemainingMs === null && !edition.operationId;
    const canAssign = canManage && !readOnly && !edition?.rules?.liveAuction && (edition?.stage === 'purchase' || edition?.stage === 'development') && !edition.operationId;
    const canAdjust = canManage && !readOnly && edition?.status === 'published' && !edition.operationId &&
        ['released', 'interest', 'interest_closed', 'purchase', 'development', 'monopoly_night'].includes(edition.stage) && !(edition.rules?.liveAuction && edition.stage === 'released');
    const select = (next: string) => {
        if (next === id) return;
        const url = new URL(window.location.href);
        if (next) url.searchParams.set('edition', next); else url.searchParams.delete('edition');
        window.history.replaceState(null, '', url);
        setId(next); setDetail(null); setRows([]); setCursor(null); setSelected(null); setMode('list'); setNotice('');
        setExportCursor(null); setInvites([]); setLookup(''); setAuctionDomain(''); setProjector(false);
    };
    async function operate(fn: () => Promise<void>) {
        setBusy(true); setNotice('');
        try { await fn(); } catch (error) { const message = error instanceof Error ? error.message : 'Unable to finish this action.'; setNotice(message); toast.error(message); }
        finally { setBusy(false); }
    }
    async function list(action = 'list', after?: string) {
        if (!section || section === 'exports' || section === 'auction') return;
        const page = await read(section, { action, editionId: id, ...(after ? { cursor: after } : {}) });
        setRows(current => after ? [...current, ...page.rows] : page.rows); setCursor(page.next); setMode(action);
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
        if (action === 'create') {
            const result = await response.json() as { editionId: string };
            select(result.editionId); toast.success('Draft created.');
            await refreshEditions();
            setNotice('Draft created. Review registration settings to continue.');
            return;
        }
        if (action === 'deleteRehearsal' || action === 'deleteDraft' || action === 'purgeArchive') { select(''); toast.success('Edition deleted.'); await refreshEditions(); setNotice('Edition deleted.'); return; }
        try {
            setDetail(await read('editions', { action: 'get', editionId: id }));
            if (route === 'editions') await refreshEditions();
            if (section && section === route && section !== 'exports') await list();
        } catch { setNotice('Saved, but the workspace could not refresh. Reload before making another change.'); return; }
        setNotice('Saved.'); toast.success('Saved.');
    }
    async function confirmed(route: string, action: string, title: string, withReason = false, extra: Record<string, unknown> = {}) {
        const answer = await confirm({ title, description: action === 'purgeArchive' ? 'Permanently remove this edition, its results, participant data and linked event. Only a minimal deletion audit entry remains.' : `This affects only edition ${edition?.code ?? ''}.`, action: title,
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
        <header className="hk-masthead"><div><p className="hk-kicker">ReLU / Event operations</p><h1 className="hk-title mt-2">Hackopoly · {label(section)}</h1><p className="hk-intro mt-3">{section ? `Manage ${label(section).toLowerCase()} for the selected edition.` : 'Run the current edition, prepare the next and keep past results separate.'}</p></div><span className="hk-emblem" aria-hidden><LayoutDashboard /></span></header>
        <nav aria-label="Hackopoly workspace" className="hk-nav">{sections.map(tab => <Link key={tab} className={actionClass} aria-current={section === tab ? 'page' : undefined} href={`~/hackopoly${tab ? `/${tab}` : ''}${id ? `?edition=${encodeURIComponent(id)}` : ''}`}>{label(tab)}</Link>)}</nav>
        <Field name="edition" label="Current workspace edition"><select className="input" disabled={busy || Boolean(pendingWrite)} value={id} onChange={e => select(e.target.value)}><option value="">Choose an edition</option>
            {id && !editions.some(item => item.id === id) && <option value={id}>{edition?.name ?? id}</option>}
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
                    <div><dt>Stage</dt><dd>{edition.outcome ?? edition.stage.replaceAll('_', ' ')}</dd></div>
                    <div><dt>Teams</dt><dd>{edition.teamCount}</dd></div>
                    <div><dt>Gameplay approval</dt><dd>{edition.approval?.revision === edition.ruleRevision ? 'Approved' : 'Required'}</dd></div>
                    <div><dt>Results</dt><dd>{edition.publishedResultRevision ? 'Published' : edition.resultRevision ? 'Ready to publish' : 'Not published'}</dd></div>
                </dl>
                {edition.stageEndsAt && <p className="hk-muted">Window ends {new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'medium', timeZone: edition.timezone }).format(edition.stageEndsAt)}</p>}
                {edition.pausedRemainingMs !== null && <p className="hk-tag">Paused · {edition.stage === 'monopoly_night' ? 'battles locked' : `${Math.ceil(edition.pausedRemainingMs / 1000)} seconds remaining`}</p>}
            </div>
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
                    <Field name="team" label="Team record ID" /><Field name="account" label="Account"><select name="account" className="input"><option value="board">Leaderboard</option><option value="wallet">Wallet</option></select></Field>
                    <Field name="amount" label="Signed adjustment" type="number" min={-1000000} max={1000000} /><Field name="reason" label="Audit reason" />
                    <button className={actionClass} disabled={busy}>Review correction</button></form>}
                {isCTO && !edition.operationId && !edition.revisionPending && edition.outcome !== 'cancelled' && ['development', 'monopoly_night', 'frozen', 'completed'].includes(edition.stage) && <details className={classes}>
                    <summary className="cursor-pointer text-xl font-semibold">Audited corrections</summary>
                    <p className="hk-muted">Existing payments and exports are retained. Frozen corrections require regenerating and explicitly publishing results.</p>
                    {edition.rules?.liveAuction && <form className="hk-actions" onSubmit={event => {
                        event.preventDefault(); const form = new FormData(event.currentTarget); const next = value(form, 'multiplier');
                        void confirmed('stage', 'correctAuction', 'Review allocation correction', false, { teamId: value(form, 'team'),
                            ...(value(form, 'statement') ? { statementId: value(form, 'statement') } : {}), ...(next ? { multiplierMilli: Math.round(1000 * Number(next)) } : {}), reason: value(form, 'reason'), confirmed: true });
                    }}><Field name="team" label="Team record ID" /><Field name="statement" label="Replacement statement ID (optional)" required={false} />
                        <Field name="multiplier" label="Multiplier override (optional)"><NumericInput className="hk-input" name="multiplier" min="1" max="1.2" step="0.001" /></Field>
                        <Field name="reason" label="Reason" /><button disabled={busy} className={actionClass}>Review auction correction</button></form>}
                    <form className="hk-actions" onSubmit={event => {
                        event.preventDefault(); const form = new FormData(event.currentTarget);
                        void confirmed('stage', 'correctScore', 'Review judging correction', false, { teamId: value(form, 'team'), scoreKind: value(form, 'kind'), score: requiredNumber(form, 'score'), reason: value(form, 'reason'), confirmed: true });
                    }}><Field name="team" label="Team record ID" /><Field name="kind" label="Score to correct"><select className="hk-input" name="kind"><option value="idea">Idea</option>{edition.frozenRevision && <option value="final">Final project</option>}</select></Field>
                        <Field name="score" label="Corrected score"><NumericInput className="hk-input" name="score" min="0" max="100" step="0.01" required /></Field><Field name="reason" label="Reason" />
                        <button disabled={busy} className={actionClass}>Review score correction</button></form>
                </details>}

            </>}
            {section && section !== 'exports' && section !== 'auction' && <section className={classes}>
                <div className="flex flex-wrap gap-2"><button className={actionClass} disabled={busy} onClick={() => void operate(() => list())}>Refresh {section}</button>
                    {canManage && section === 'teams' && edition.stage === 'setup' && edition.status === 'published' && edition.eventId && <button className={actionClass} disabled={busy || readOnly} onClick={() => void operate(() => list('registrations'))}>Review registrations</button>}
                    {canManage && section === 'teams' && edition.stage === 'setup' && edition.status === 'published' && edition.eventId && <button className={actionClass} disabled={busy || readOnly || detail.registration?.status !== 'closed'} title="Close registration before importing approved teams" onClick={() => void operate(() => list('preview'))}>Preview import</button>}
                    {canManage && section === 'statements' && <button className={actionClass} disabled={readOnly || edition.stage !== 'setup'} onClick={() => setSelected({ id: '' })}>New statement</button>}
                </div>
                {rows.length ? <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th className="p-2">ID</th>{(mode === 'registrations' ? ['teamName', 'memberCount', 'status', 'approvalStatus'] : mode === 'preview' ? ['teamName', 'memberCount', 'status'] : listFields(section)).map(field => <th className="p-2" key={field}>{field}</th>)}<th className="p-2">Action</th></tr></thead>
                    <tbody>{rows.map(row => <tr key={row.id} className="border-t border-[var(--color-border)]"><td className="p-2 font-mono">{row.id}</td>{(mode === 'registrations' ? ['teamName', 'memberCount', 'status', 'approvalStatus'] : mode === 'preview' ? ['teamName', 'memberCount', 'status'] : listFields(section)).map(field => <td className="p-2" key={field}>{show(row[field])}</td>)}<td className="p-2">
                        {canManage && mode === 'registrations' && row.approvalStatus === 'pending' && row.status !== 'cancelled' && row.status !== 'attended' && ['approve', 'waitlist'].map(decision => <button key={decision} type="button" className={actionClass} disabled={busy || (decision === 'approve' && Number(row.memberCount) < (edition.rules?.teamMinSize ?? 2))} onClick={async () => {
                            const title = decision === 'approve' ? 'Approve team registration' : 'Move team to waitlist';
                            if (!await confirm({ title, description: `Decision for ${show(row.teamName)}.`, action: title })) return;
                            await operate(async () => {
                                const headers = await getAuthHeaders();
                                const result = await fetch('/api/registrations', { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ action: 'reviewRegistration', eventId: edition.eventId, registrationId: row.id, decision }) });
                                if (!result.ok) throw new Error((await result.json()).error ?? 'Could not review this registration.');
                                await list('registrations'); toast.success('Registration decision saved.');
                            });
                        }}>{decision === 'approve' ? 'Approve' : 'Waitlist'}</button>)}
                        {section === 'statements' && <button className={actionClass} onClick={() => setSelected(row)}>Open</button>}
                        {canManage && mode === 'preview' && row.status === 'changed' && <button className={actionClass} disabled={busy} onClick={() => void confirmed('teams', 'reconcile', 'Reconcile changed registration', true, { registrationId: row.id, domainId: null })}>Reconcile</button>}
                        {canManage && section === 'teams' && mode === 'list' && !readOnly && edition.stage === 'setup' && row.status === 'active' && <button className={actionClass} disabled={busy} onClick={() => void confirmed('teams', 'withdraw', 'Withdraw team', true, { teamId: row.id })}>Withdraw</button>}
                        {canManage && mode === 'preview' && row.status === 'new' && <button className={actionClass} disabled={busy} onClick={() => void confirmed('teams', 'sync', 'Import team', false, { registrationId: row.id, domainId: null })}>Import</button>}
                        {section === 'purchases' && row.status === 'active' && canAdjust && !edition.rules?.liveAuction && <button className={actionClass} disabled={busy} onClick={() => void confirmed('purchases', 'refund', 'Refund purchase', true, { purchaseId: row.id })}>Refund</button>}
                        {section === 'battles' && row.status === 'pending' && canBattle && <div className="hk-actions">
                            {(['attackerId', 'defenderId'] as const).map((key, index) => <button key={key} className={actionClass} disabled={busy} onClick={() => void confirmed('battles', 'result', `Record ${index ? 'defender' : 'attacker'} win`, false, { battleId: row.id, winnerId: row[key] })}>{index ? 'Defender' : 'Attacker'} wins</button>)}
                        </div>}
                        {section === 'battles' && row.status !== 'void' && canBattle && <button className={actionClass} disabled={busy} onClick={() => void confirmed('battles', 'void', 'Void battle', true, { battleId: row.id })}>Void</button>}
                    </td></tr>)}</tbody></table></div> : <p>No rows to display.</p>}
                {cursor && <button className={actionClass} disabled={busy} onClick={() => void operate(() => list(mode, cursor))}>Load more</button>}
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
            {canManage && section === 'teams' && !readOnly && edition.stage === 'setup' && <>
                <form className={classes} onSubmit={e => runForm(e, fields => mutate('teams', 'edit', { teamId: value(fields, 'team'), name: value(fields, 'name'), memberIds: split(value(fields, 'members')), leaderUid: value(fields, 'leader'), domainId: value(fields, 'domain') || null, reason: value(fields, 'reason') }))}>
                    <h2 className="text-xl font-semibold">Edit a manual team</h2>
                    <Field name="team" label="Manual team record ID" /><Field name="name" label="Team name" /><Field name="members" label="Member UIDs (comma separated)" /><Field name="leader" label="Leader UID" />
                    <Field name="domain" label="Domain"><select name="domain" className="input"><option value="">Let leader select later</option>{edition.rules?.domains.map(domain => <option key={domain.id} value={domain.id}>{domain.name}</option>)}</select></Field><Field name="reason" label="Reason" />
                    <button className={actionClass} disabled={busy}>Update manual team</button>
                </form>
                <form className={classes} onSubmit={e => runForm(e, async fields => { const result = await read('teams', { editionId: id, action: 'lookup', email: value(fields, 'email') }); setLookup(result.member ? `${result.member.name} · ${result.member.uid}` : 'No eligible verified account found.'); })}>
                    <h2 className="text-xl font-semibold">Find eligible member</h2><Field label="Verified account email" name="email" type="email" /><button className={actionClass} disabled={busy}>Search</button><p role="status">{lookup}</p>
                </form>
                <form className={classes} onSubmit={e => runForm(e, fields => mutate('teams', 'create', { name: value(fields, 'name'), memberIds: split(value(fields, 'members')), leaderUid: value(fields, 'leader'), domainId: value(fields, 'domain') || null }))}>
                    <h2 className="text-xl font-semibold">Add a verified team</h2><Field name="name" label="Team name" /><Field name="members" label="Member UIDs (comma separated)" /><Field name="leader" label="Leader UID" />
                    <Field name="domain" label="Domain"><select name="domain" className="input"><option value="">Let leader select later</option>{edition.rules?.domains.map(domain => <option key={domain.id} value={domain.id}>{domain.name}</option>)}</select></Field><button className={actionClass} disabled={busy}>Create team</button>
                </form>
            </>}
            {canManage && section === 'teams' && !readOnly && edition.stage === 'setup' && <section className={classes}>
                <h2 className="text-xl font-semibold">External invitations</h2>
                {!edition.rules?.allowExternal || !edition.rules.invitesEnabled ? <p>Invitations are disabled. Approve external participation and enable invitations in edition rules after email delivery has been tested.</p> : <form className="space-y-3" onSubmit={e => runForm(e, async fields => {
                    const result = await read('invites', { action: 'create', editionId: id, revision: edition.revision, requestId: crypto.randomUUID(), teamId: value(fields, 'team'), email: value(fields, 'email'), hours: requiredNumber(fields, 'hours') });
                    setNotice(result.message ?? `Invitation delivery: ${result.delivery ?? result.status}.`);
                    setInvites((await read('invites', { action: 'list', editionId: id })).rows);
                })}><Field name="team" label="Team record ID" /><Field name="email" label="Recipient email" type="email" /><Field name="hours" label="Expires in (hours)" type="number" min={1} max={168} defaultValue={24} /><button className={actionClass} disabled={busy}>Send invitation</button></form>}
                <button className={actionClass} disabled={busy} onClick={() => void operate(async () => setInvites((await read('invites', { action: 'list', editionId: id })).rows))}>Load invitation status</button>
                {invites.map(invite => <div key={invite.id} className="flex flex-wrap gap-2 border-t border-[var(--color-border)] pt-2">
                    <span>{show(invite.teamId)} · {show(invite.status)} · {show(invite.delivery)}</span>
                    {invite.status === 'pending' && ['resend', 'revoke'].map(action => <button key={action} className={actionClass} disabled={busy} onClick={() => void operate(async () => {
                        const result = await read('invites', { action, editionId: id, revision: edition.revision, requestId: crypto.randomUUID(), inviteId: invite.id, ...(action === 'resend' ? { hours: 24 } : {}) });
                        setNotice(result.message ?? `Invitation ${result.status}.`); setInvites((await read('invites', { action: 'list', editionId: id })).rows);
                    })}>{action}</button>)}
                </div>)}
            </section>}
            {section === 'purchases' && canAssign && <form className={classes} onSubmit={e => runForm(e, fields => mutate('purchases', 'assign', { teamId: value(fields, 'team'), statementId: value(fields, 'statement'), charge: requiredNumber(fields, 'charge'), reason: value(fields, 'reason') }))}>
                <h2 className="text-xl font-semibold">Assign a statement</h2><Field name="team" label="Team record ID" /><Field name="statement" label="Statement record ID" /><Field name="charge" label="Charge" type="number" min={0} max={1000000} /><Field name="reason" label="Reason" /><button className={actionClass} disabled={busy}>Assign</button></form>}
            {section === 'purchases' && canAdjust && <form className={classes} onSubmit={e => runForm(e, fields => mutate('purchases', 'adjust', { teamId: value(fields, 'team'), account: value(fields, 'account'), amount: requiredNumber(fields, 'amount'), reason: value(fields, 'reason') }))}>
                <h2 className="text-xl font-semibold">Correct points</h2><Field name="team" label="Team record ID" /><Field name="account" label="Account"><select name="account" className="input"><option value="wallet">Wallet</option><option value="board">Leaderboard</option></select></Field><Field name="amount" label="Signed adjustment" type="number" min={-1000000} max={1000000} /><Field name="reason" label="Reason" /><button className={actionClass} disabled={busy}>Apply adjustment</button></form>}
            {section === 'battles' && canBattle && <>
                <form className={classes} onSubmit={e => runForm(e, fields => mutate('battles', 'draw', { attackerId: value(fields, 'attacker'), defenderId: value(fields, 'defender') }))}>
                    <h2 className="text-xl font-semibold">Draw category</h2><Field name="attacker" label="Attacker team record ID" /><Field name="defender" label="Defender team record ID" /><button className={actionClass} disabled={busy}>Draw</button></form>

                <form className={classes} onSubmit={e => runForm(e, fields => mutate('battles', 'surrender', { teamId: value(fields, 'team'), reason: value(fields, 'reason') }))}>
                    <h2 className="text-xl font-semibold">Record surrender</h2><Field name="team" label="Team record ID" /><Field name="reason" label="Reason" /><button className={actionClass} disabled={busy}>Record surrender</button></form>
            </>}
            {canJudge && section === 'scores' && !readOnly && !edition.operationId && ['development', 'monopoly_night', 'frozen'].includes(edition.stage) && <form className={classes} onSubmit={e => runForm(e, fields => {
                const field = value(fields, 'field'); const why = value(fields, 'reason'); const teamId = value(fields, 'team');
                if (field !== 'disqualify' && !value(fields, 'value')) throw new Error('Enter an explicit score, including 0 if appropriate.');
                return field === 'disqualify' ? mutate('scores', 'disqualify', { teamId, reason: why }) : mutate('scores', 'save', { teamId, field, value: requiredNumber(fields, 'value'), ...(why ? { reason: why } : {}) });
            })}><h2 className="text-xl font-semibold">Judging</h2><Field name="team" label="Team record ID" /><Field name="field" label="Judging step"><select name="field" className="input"><option value="idea">Idea</option><option value="final">Final</option><option value="disqualify">Disqualify</option></select></Field>
                <Field name="value" label="Score (0 to 100)"><NumericInput className="input" name="value" min="0" max="100" step="0.01" /></Field><Field name="reason" label="Reason (required for corrections or disqualification)" required={false} /><button className={actionClass} disabled={busy}>Record judging decision</button></form>}
            {canManage && section === 'auction' && <section className={classes}>
                {!edition.rules?.liveAuction ? <p className="hk-muted">Enable the live auction in edition settings before approving and releasing gameplay.</p> : edition.stage !== 'released' || edition.status !== 'published' || edition.outcome || edition.operationId ? <p className="hk-muted">{edition.stage === 'setup' ? 'Complete release from Overview to open the auction workspace.' : 'The auction workspace is not open. Use Exports for historical auction records.'}</p> : <>
                    <Field name="auctionDomain" label="Auction domain"><select className="hk-input" value={auctionDomain} onChange={event => setAuctionDomain(event.target.value)}><option value="">Select a domain</option>{edition.rules.domains.map(domain => <option key={domain.id} value={domain.id}>{domain.name}</option>)}</select></Field>
                    <label className="flex gap-2"><input type="checkbox" checked={projector} onChange={event => setProjector(event.target.checked)} /> Show presentation view</label>
                    {edition.rules.domains.some(domain => domain.id === auctionDomain) && <AuctionRoom key={`${id}:${auctionDomain}`} code={edition.code} admin={{ editionId: id, domainId: auctionDomain }} presentation={projector} />}
                </>}
            </section>}
            {section === 'exports' && <form className={classes} onSubmit={e => runForm(e, async fields => {
                const report = value(fields, 'report'); const format = value(fields, 'format'); const key = `${report}:${format}`;
                const result = await request('export', { editionId: id, report, format, ...(fields.get('next') && exportCursor?.key === key ? { cursor: exportCursor.cursor } : {}) });
                const url = URL.createObjectURL(await result.blob());
                const a = document.createElement('a'); a.href = url; a.download = `hackopoly-${edition.code}-${report}.${format}`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
                const next = result.headers.get('X-Hackopoly-Next-Cursor'); setExportCursor(next ? { key, cursor: next } : null); setNotice(next ? 'Page downloaded. Another page is available.' : 'Report downloaded.');
            })}><h2 className="text-xl font-semibold">Download an edition report</h2><Field name="report" label="Report"><select className="input" name="report">{['teams', 'interest', 'prices', 'purchases', 'balances', 'ledger', 'battles', 'auction', 'leaderboard', 'scores', 'corrections'].map(report => <option key={report}>{report}</option>)}</select></Field>
                <Field name="format" label="File format"><select className="input" name="format"><option value="csv">CSV</option><option value="xlsx">Excel</option></select></Field>
                {exportCursor && <label className="flex gap-2"><input type="checkbox" name="next" /> Continue the previous report</label>}
                <button className={actionClass} disabled={busy}>Download</button></form>}
        </>}
    </div>;
}
