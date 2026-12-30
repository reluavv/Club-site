import { notFound } from 'next/navigation';
import TeamHub from '@/components/hackopoly/TeamHub';
import { code } from '@/lib/hackopoly/model';

export const metadata = { title: 'Hackopoly leaderboard', robots: { index: false, follow: false } };
export default async function TeamPage({ params }: { params: Promise<{ code: string }> }) {
    const edition = (await params).code;
    if (!code.safeParse(edition).success) notFound();
    return <TeamHub key={edition} code={edition} view="leaderboard" />;
}
