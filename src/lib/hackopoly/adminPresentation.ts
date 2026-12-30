export type AdminMember = {
    uid: string | null; name: string | null; email: string | null; rollNo: string | null;
    captain: boolean; className?: string | null; section?: string | null; institution?: string | null;
};
export type TeamOption = { id: string; name: string; label: string; captain: string | null; domainId: string | null; hackopolyTeamId: string | null };
export type StatementOption = { id: string; code: string; title: string; domainId: string | null; published: boolean; archived: boolean; priced: boolean };
export type Directory = { teams: TeamOption[]; statements: StatementOption[] };
export const asText = (value: unknown) => typeof value === 'string' && value.trim() ? value.trim() : null;
export const titleCase = (value: string) => value.replaceAll('_', ' ').replace(/^./, char => char.toUpperCase());
export const teamLabel = (team: TeamOption) => [team.hackopolyTeamId, team.name, team.captain ? `Captain: ${team.captain}` : null, team.label].filter(Boolean).join(' · ');
export const statementLabel = (statement: StatementOption) => [statement.code, statement.title].filter(Boolean).join(' · ');

export function registrationStatus(status: unknown, approval: unknown) {
    if (approval === 'rejected') return 'Rejected';
    if (status === 'cancelled') return 'Cancelled';
    if (status === 'attended') return 'Attended';
    if (status === 'waitlisted') return 'Waitlisted';
    if (approval === 'pending') return 'Pending review';
    if (approval === 'approved') return 'Approved';
    return status === 'registered' ? 'Registered' : 'Status not recorded';
}

function object(value: unknown): Record<string, unknown> {
    return value && typeof value === 'object' ? value as Record<string, unknown> : {};
}

export function registrationRoster(data: Record<string, unknown>, profiles: ReadonlyMap<string, Record<string, unknown>> = new Map()) {
    const captain = asText(data.userId);
    const ids = Array.isArray(data.participantIds) ? data.participantIds.map(asText).filter((id): id is string => Boolean(id)) : [];
    const snapshots = Array.isArray(data.teamMembers) ? data.teamMembers.map(object) : [];
    const unique = new Set<string>();
    if (captain) unique.add(captain);
    for (const uid of ids) unique.add(uid);
    const byId = new Map<string, Record<string, unknown>>();
    for (const snap of snapshots) {
        const uid = asText(snap.userId);
        if (uid) { unique.add(uid); byId.set(uid, snap); }
    }
    const member = (uid: string | null, snap: Record<string, unknown>, isCaptain: boolean): AdminMember => {
        const profile = uid ? profiles.get(uid) : undefined;
        return { uid, captain: isCaptain, name: asText(snap.name) ?? asText(profile?.displayName), email: asText(snap.email) ?? asText(profile?.email),
            rollNo: asText(snap.rollNo) ?? asText(profile?.rollNo), className: asText(snap.class) ?? asText(profile?.class), section: asText(snap.section) ?? asText(profile?.section) };
    };
    const captainSnapshot = object(data.userDetails);
    const members = [...unique].map(uid => member(uid, uid === captain ? captainSnapshot : byId.get(uid) ?? {}, uid === captain));
    if (!captain && Object.keys(captainSnapshot).length) members.unshift(member(null, captainSnapshot, true));
    for (const snap of snapshots) if (!asText(snap.userId)) members.push(member(null, snap, false));
    const inconsistent = Array.isArray(data.participantIds) && (ids.length !== data.participantIds.length || new Set(ids).size !== ids.length ||
        !captain || !ids.includes(captain) || members.length !== ids.length);
    return { members, memberCount: ids.length || members.length, inconsistent };
}

export function rosterIssues(count: number, min: number | null, max: number | null, captainKnown: boolean, inconsistent: boolean) {
    return [min != null && count < min ? `Incomplete roster: needs ${min - count} more ${min - count === 1 ? 'member' : 'members'}` : null,
        max != null && count > max ? `Roster exceeds the ${max}-member limit` : null,
        !captainKnown ? 'Captain not linked to an account' : null,
        inconsistent ? 'Registration and member records disagree' : null].filter((issue): issue is string => issue !== null);
}

export function registrationConflicts(rows: readonly { id: string; name: string; status: unknown; members: AdminMember[] }[]) {
    const owners = new Map<string, Set<string>>();
    for (const row of rows) {
        if (row.status === 'cancelled' || row.status === 'withdrawn') continue;
        const name = row.name.normalize('NFKC').trim().toLowerCase();
        const keys = [...(name ? [`name:${name}`] : []), ...row.members.flatMap(member => member.uid ? [`member:${member.uid}`] : [])];
        for (const key of keys) {
            const ids = owners.get(key) ?? new Set<string>();
            ids.add(row.id); owners.set(key, ids);
        }
    }
    const conflicts = new Map<string, Set<string>>();
    for (const [key, ids] of owners) if (ids.size > 1) for (const id of ids) {
        const issues = conflicts.get(id) ?? new Set<string>();
        issues.add(key.startsWith('name:') ? 'Team name is shared by another loaded registration' : 'Member is listed on another loaded registration');
        conflicts.set(id, issues);
    }
    return conflicts;
}
