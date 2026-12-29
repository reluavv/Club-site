import { notFound } from 'next/navigation';
import EventsClient from '@/app/(public)/events/EventsClient';
import { registrationEvent } from '@/lib/hackopoly/public';
import { editionPath } from '@/lib/hackopoly/logic';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Hackopoly registration', robots: { index: false, follow: false } };
export default async function RegisterPage({ params }: { params: Promise<{ code: string }> }) {
    const { code } = await params;
    const event = await registrationEvent(code);
    if (!event) notFound();
    return <EventsClient events={[event]} registrationPath={`${editionPath(code)}/register`} />;
}
