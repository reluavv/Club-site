import Link from 'next/link';
import { notFound } from 'next/navigation';
import { TriangleAlert } from 'lucide-react';
import Markdown from '@/components/ui/Markdown';
import { CompetitionGuide, EditionDate, EditionFacts, HackLink, stageLabels } from '@/components/hackopoly/Editorial';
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
    return <div className="hk hk-shell hk-participant"><section className="hk-frame hk-flow">
        <Link className="hk-back" href="/hackopoly">← Hackopoly</Link>
        <header className="hk-entry">
            <div className="hk-entry-copy"><p className="hk-kicker">{edition.cancelled ? 'Cancelled edition' : edition.historical ? 'Previous edition' : edition.stage ? stageLabels[edition.stage] : 'Hackopoly edition'}</p><h1 className="hk-title">{edition.name}</h1>
                <p className="hk-intro"><EditionDate value={edition.startsAt} zone={edition.timezone} />{edition.venue && <> · {edition.venue}</>}</p>
            </div>
            <div className="hk-entry-panel"><h2>{register ? 'Join this edition' : edition.historical ? 'Team results' : 'Your next step'}</h2>
                <p className="hk-muted">{register && banner?.deadline ? <>Registration deadline: <EditionDate value={banner.deadline} zone={banner.timezone} />.</> : edition.cancelled ? 'This edition won’t take place.' : edition.historical ? 'Sign in with your team account to see available results.' : 'Already registered? Open your dashboard to see what to do next.'}</p>
                <div className="hk-actions">{register && <HackLink primary href={register}>{banner?.state === 'open' ? 'Register your team' : 'Check registration'}</HackLink>}
                    <HackLink primary={!register} href={`${path}/${edition.historical && !edition.cancelled ? 'leaderboard' : 'dashboard'}`}>{edition.historical && !edition.cancelled ? 'View results' : 'Team dashboard'}</HackLink>
                </div>
            </div>
        </header>
        {!edition.historical && <EditionFacts {...edition} />}
        <details className="hk-disclosure" open={Boolean(edition.about) || undefined}><summary>{edition.historical ? 'Edition recap' : 'Event details'}</summary>
            {edition.about ? <Markdown>{edition.about}</Markdown> : <p className="hk-muted">{edition.historical ? 'No recap has been published.' : 'More details will be posted here.'}</p>}
        </details>
        {!edition.historical && <>
            {edition.format?.domains.length ? <section className="hk-guide"><h2>Choose your domain</h2><ul className="hk-domain-list">{edition.format.domains.map(domain => <li key={domain.name}><strong>{domain.name}</strong>{domain.description && <p>{domain.description}</p>}</li>)}</ul></section> : null}
            <CompetitionGuide liveAuction={edition.format?.liveAuction} />
        </>}
    </section></div>;
}
