import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import JsonLd from '@/components/public/JsonLd';
import { appPages, bannerImage, breadcrumbs, bundledSeoImage, pageMetadata, privateRobots, publicEventPath } from '@/lib/seo';
import { publicEvent } from './publicEvent';

type EventRoute = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: EventRoute): Promise<Metadata> {
    const { id } = await params;
    const path = publicEventPath(id);
    const event = path ? await publicEvent(id) : null;
    if (!path || !event) return { title: 'Event Not Found', robots: privateRobots };
    const cover = bundledSeoImage(event.image);
    const description = event.description?.replace(/\s+/g, ' ').trim() ||
        `Find the date, venue and details for ${event.title}, a ReLU event at Amrita Amaravati.`;
    return pageMetadata(path, { title: event.title, description }, cover ? { url: cover, alt: `${event.title} event cover` } : bannerImage(appPages['/events/[id]'].banner, `${event.title} — ReLU event metadata banner`));
}

export default async function Layout({ children, params }: EventRoute & { children: React.ReactNode }) {
    const { id } = await params;
    const path = publicEventPath(id);
    const event = path ? await publicEvent(id) : null;
    if (!path || !event) notFound();
    return <>
        <JsonLd nodes={[breadcrumbs({ name: 'Events', path: '/events' }, { name: event.title, path })]} />
        {children}
    </>;
}
