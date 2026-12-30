import type { DocumentReference } from 'firebase-admin/firestore';
import { asText } from './adminPresentation.ts';
import { id, type Member } from './model.ts';
import { db } from './server.ts';

type Row = Record<string, unknown> & { id: string };
export async function recordNames(ref: DocumentReference, rows: Row[], teams: Record<string, string>, statementField?: string) {
    const keys = (fields: string[]) => [...new Set(rows.flatMap(row => fields.map(field => row[field])))].filter((value): value is string => id.safeParse(value).success);
    const teamRefs = keys(Object.values(teams)).map(key => ref.collection('teams').doc(key));
    const statementRefs = statementField ? keys([statementField]).map(key => ref.collection('statements').doc(key)) : [];
    const [teamDocs, statementDocs] = await Promise.all([
        teamRefs.length ? db().getAll(...teamRefs, { fieldMask: ['name', 'label', 'leaderUid', 'members', 'hackopolyTeamId'] }) : [],
        statementRefs.length ? db().getAll(...statementRefs, { fieldMask: ['code', 'title'] }) : [],
    ]);
    const teamLabels = new Map(teamDocs.filter(doc => doc.exists).map(doc => [doc.id, {
        hackopolyTeamId: asText(doc.get('hackopolyTeamId')), name: asText(doc.get('name')) ?? asText(doc.get('label')),
        captain: asText((doc.get('members') as Member[] | undefined)?.find(member => member.uid === doc.get('leaderUid'))?.name),
    }]));
    const statementLabels = new Map(statementDocs.filter(doc => doc.exists).map(doc => [doc.id, [asText(doc.get('code')), asText(doc.get('title'))].filter(Boolean).join(' · ')]));
    return rows.map(row => ({ ...row, teamNames: Object.fromEntries(Object.entries(teams).map(([label, field]) => [label, teamLabels.get(String(row[field])) ?? null])),
        ...(statementField ? { statementName: statementLabels.get(String(row[statementField])) ?? null } : {}) }));
}
