import { z } from 'zod';
import { memberships } from '@/lib/hackopoly/membershipIndex';
import { decodeEdition, id } from '@/lib/hackopoly/model';
import { actor, db, editions, response } from '@/lib/hackopoly/server';

export async function GET(request: Request) {
    return response(async () => {
        const identity = await actor(request, 'edition-history');
        const cursor = id.optional().parse(new URL(request.url).searchParams.get('cursor') ?? undefined);
        const base = memberships(identity.uid).orderBy('__name__');
        const index = (await (cursor ? base.startAfter(cursor) : base).limit(31).get()).docs;
        const refs = index.slice(0, 30).map(row => editions().doc(row.id));
        if (!refs.length) return { rows: [], next: null };
        const snapshots = await db().getAll(...refs);
        return { rows: snapshots.flatMap(row => {
            const edition = decodeEdition(row.data());
            return edition && edition.status !== 'draft' ? [{ code: edition.code, name: edition.name }] : [];
        }), next: index.length > 30 ? index[29].id : null };
    });
}
