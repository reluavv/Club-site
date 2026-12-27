import { publishDueEvents } from '@/services/eventPublication';
import { publicMetadata } from '@/lib/seo';
import EventsClient from './EventsClient';
import { getEvents } from '@/services/events';
import { publicRead } from '@/lib/publicRead';

const readEvents = publicRead(getEvents);

export const metadata = publicMetadata('/events');

export const revalidate = 0;

export default async function EventsPage() {
    await publishDueEvents().catch(() => console.warn("Scheduled events unavailable."));
    const events = await readEvents();
    return <EventsClient events={events} />;
}