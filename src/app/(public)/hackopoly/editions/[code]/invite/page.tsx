import { notFound } from 'next/navigation';
import InviteClaim from '@/components/hackopoly/InviteClaim';
import { code } from '@/lib/hackopoly/model';
import { codes, editions } from '@/lib/hackopoly/server';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Hackopoly invitation', robots: { index: false, follow: false } };
export default async function Page({ params }: { params: Promise<{ code: string }> }) {
    const selected = code.safeParse((await params).code);
    if (!selected.success) notFound();
    const id = (await codes().doc(selected.data).get()).get('editionId');
    if (typeof id !== 'string') notFound();
    const edition = await editions().doc(id).get();
    if (edition.get('rehearsal') || edition.get('status') !== 'published' || edition.get('outcome')) notFound();
    return <InviteClaim editionId={id} code={selected.data} />;
}
