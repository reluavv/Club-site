import Link from 'next/link';
import { notFound } from 'next/navigation';
import { TriangleAlert } from 'lucide-react';
import Markdown from '@/components/ui/Markdown';
import { BoardArt, HackLink, StageTrack } from '@/components/hackopoly/Editorial';
import { editionPath } from '@/lib/hackopoly/logic';
import { homepageBanner, publicEdition } from '@/lib/hackopoly/public';

export const dynamic = 'force-dynamic';
type Props = { params: Promise<{ code: string }> };
export async function generateMetadata({ params }: Props) {
    const edition = await publicEdition((await params).code).catch(() => null);
    return { title: edition?.name ?? 'Hackopoly', description: 'Edition information for ReLU’s Hackopoly hackathon.' };
}
export default async function HackopolyEditionPage({ params }: Props) {
    const edition = await publicEdition((await params).code).catch(() => undefined);
    if (edition === undefined) return <section className="hk hk-shell"><div className="hk-frame"><div className="hk-card space-y-4">
        <TriangleAlert aria-hidden /><h1 className="text-2xl font-semibold">Edition information is temporarily unavailable</h1>
        <p className="hk-muted">Try again shortly, or return to the Hackopoly overview.</p><HackLink href="/hackopoly">Hackopoly overview</HackLink>
    </div></div></section>;
    if (!edition) notFound();
    const path = editionPath(edition.code);
    const banner = edition.historical ? null : await homepageBanner().catch(() => null);
    const register = banner?.learn === path && (banner.state === 'open' || banner.state === 'check') ? banner.action : null;
    return <div className="hk hk-shell"><section className="hk-frame space-y-7">
        <Link href="/hackopoly" className="underline underline-offset-4">← All Hackopoly editions</Link>
        <div className="hk-hero"><header className="space-y-5">
            <p className="hk-kicker">Edition {edition.code} / {edition.cancelled ? 'Cancelled' : edition.historical ? 'Archive' : edition.stage?.replaceAll('_', ' ')}</p>
            <h1 className="hk-title">{edition.name}</h1>
            <p className="hk-intro">{edition.startsAt && <time dateTime={new Date(edition.startsAt).toISOString()}>{new Intl.DateTimeFormat('en-IN', { dateStyle: 'long', timeStyle: 'short', timeZone: edition.timezone }).format(edition.startsAt)}</time>}{edition.venue && ` · ${edition.venue}`}</p>
            {banner?.learn === path && banner.state === 'open' && banner.deadline && <p className="hk-tag" data-active>Register by {new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: banner.timezone }).format(banner.deadline)}</p>}
            <div className="hk-actions">
                {register && <HackLink primary href={register}>{banner?.state === 'open' ? 'Register your team' : 'Check registration status'}</HackLink>}
                <HackLink href={`${path}/dashboard`}>Team dashboard</HackLink>
            </div>
        </header><BoardArt /></div>
        {!edition.historical && <StageTrack stage={edition.stage} />}
        <article className="hk-card space-y-3"><h2 className="text-2xl font-semibold">{edition.historical ? 'Edition recap' : 'Event information'}</h2>
            {edition.about ? <Markdown>{edition.about}</Markdown> : <p className="hk-muted">{edition.historical ? 'No public archive summary has been published.' : 'The organiser has not posted event details yet.'}</p>}
        </article>
    </section></div>;
}
