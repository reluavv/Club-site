import { notFound } from 'next/navigation';
import AuctionRoom from '@/components/hackopoly/AuctionRoom';
import { code } from '@/lib/hackopoly/model';

export const metadata = { title: 'Hackopoly live auction', robots: { index: false, follow: false } };
export default async function Page({ params }: { params: Promise<{ code: string }> }) {
    const selected = code.safeParse((await params).code);
    if (!selected.success) notFound();
    return <AuctionRoom code={selected.data} />;
}
