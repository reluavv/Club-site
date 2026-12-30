'use client';

import { useState, type FormEvent } from 'react';
import type { Edition, Member } from '@/lib/hackopoly/model';
import type { AdminRow } from './AdminRecords';

type Account = Pick<Member, 'uid' | 'name'> & { email?: string | null };
export default function ManualTeamEditor({ team, edition, busy, lookup, save, cancel }: {
    team?: AdminRow; edition: Edition; busy: boolean; lookup: (email: string) => Promise<Account | null>;
    save: (data: { name: string; memberIds: string[]; leaderUid: string; domainId: string | null; reason?: string }) => void; cancel?: () => void;
}) {
    const [members, setMembers] = useState<Account[]>(Array.isArray(team?.members) ? team.members as Account[] : []);
    const [captain, setCaptain] = useState(typeof team?.leaderUid === 'string' ? team.leaderUid : '');
    const [email, setEmail] = useState('');
    const [message, setMessage] = useState('');
    const [loading, setLoading] = useState(false);
    const min = edition.rules?.teamMinSize ?? 1;
    const max = edition.rules?.teamMaxSize ?? 20;
    async function add(event: FormEvent<HTMLFormElement>) {
        event.preventDefault(); setLoading(true); setMessage('');
        try {
            const account = await lookup(email.trim());
            if (!account) return setMessage('No eligible verified account found for that email.');
            if (members.some(member => member.uid === account.uid)) return setMessage('That account is already on the roster.');
            setMembers([...members, account]);
            if (!members.length) setCaptain(account.uid);
            setEmail(''); setMessage(`Added ${account.name}.`);
        } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not look up that account. Try again.'); }
        finally { setLoading(false); }
    }
    return <div className="space-y-3">
        <p className="hk-muted">Add verified accounts by email, then select a captain. Permitted roster: {min}–{max} members.</p>
        <form className="hk-actions" onSubmit={add}>
            <label className="grid gap-1">Verified account email<input className="hk-input" type="email" required value={email} onChange={event => setEmail(event.target.value)} /></label>
            <button className="hk-button" disabled={busy || loading || members.length >= max}>{loading ? 'Looking up…' : 'Add member by email'}</button>
        </form>
        <p className="hk-muted" role="status">{message}</p>
        <form className="space-y-3" onSubmit={event => {
            event.preventDefault(); const data = new FormData(event.currentTarget);
            save({ name: String(data.get('name') ?? '').trim(), memberIds: members.map(member => member.uid), leaderUid: captain, domainId: String(data.get('domain') ?? '') || null,
                ...(team ? { reason: String(data.get('reason') ?? '').trim() } : {}) });
        }}>
            <label className="grid gap-1">Team name<input className="hk-input" name="name" maxLength={100} defaultValue={typeof team?.name === 'string' ? team.name : ''} required /></label>
            <fieldset className="space-y-2"><legend className="font-semibold">Roster · {members.length} / {max}</legend>
                {!members.length && <p className="hk-muted">No members added yet.</p>}
                {members.map(member => <div className="hk-market gap-2" key={member.uid}><label className="flex flex-wrap items-center gap-2"><input type="radio" name="captain" checked={captain === member.uid} onChange={() => setCaptain(member.uid)} />
                    <span>{member.name}{member.email ? ` · ${member.email}` : ''} {captain === member.uid && <span className="hk-tag" data-active>Captain</span>}</span></label>
                    <button type="button" className="hk-button" aria-label={`Remove ${member.name}`} disabled={busy || loading} onClick={() => { setMembers(members.filter(person => person.uid !== member.uid)); if (captain === member.uid) setCaptain(''); }}>Remove</button></div>)}
            </fieldset>
            <label className="grid gap-1">Domain<select className="hk-input" name="domain" defaultValue={typeof team?.domainId === 'string' ? team.domainId : ''}><option value="">Let the captain select later</option>{edition.rules?.domains.map(domain => <option key={domain.id} value={domain.id}>{domain.name}</option>)}</select></label>
            {team && <label className="grid gap-1">Reason for roster change<input className="hk-input" name="reason" required maxLength={500} /></label>}
            <div className="hk-actions"><button className="hk-button" disabled={busy || loading || !captain || members.length < min || members.length > max}>{team ? 'Update manual team' : 'Create team'}</button>{cancel && <button type="button" className="hk-button" onClick={cancel}>Cancel editing</button>}</div>
        </form>
    </div>;
}
