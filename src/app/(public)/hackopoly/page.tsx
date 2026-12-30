import Link from 'next/link';
import { connection } from 'next/server';
import { publicMetadata } from '@/lib/seo';
import { editionPath } from '@/lib/hackopoly/logic';
import { publicDiscovery } from '@/lib/hackopoly/public';
import { CompetitionGuide, EditionArchive, EditionDate, EditionFacts, HackLink } from '@/components/hackopoly/Editorial';

export const metadata = publicMetadata('/hackopoly');
export default async function HackopolyPage() {
    await connection();
    const data = await publicDiscovery().catch(() => null);
    const active = data?.active;
    const banner = active?.banner;
    const registration = banner?.action && (banner.state === 'open' || banner.state === 'check') ? banner.action : null;
    return <div className="hk hk-shell hk-participant"><section className="hk-frame hk-flow" aria-labelledby="hackopoly-title">
        <header className="hk-entry">
            <div className="hk-entry-copy">
                <p className="hk-kicker">ReLU’s team hackathon</p>
                <h1 className="hk-display" id="hackopoly-title">Hackopoly<span aria-hidden="true">.</span></h1>
                <p className="hk-intro">A team hackathon where choosing the problem is part of the game. Bring your team, bid for a challenge, and build something worth showing. Then take on other teams on Monopoly Night.</p>
            </div>
            <section className="hk-entry-panel" aria-label="Current edition">
                <p className="hk-kicker">{active ? 'Current edition' : 'Next edition'}</p>
                <h2>{active?.name ?? (data ? 'Dates to be announced' : 'Edition details unavailable')}</h2>
                {active ? <><p><EditionDate value={active.startsAt} zone={active.timezone} />{active.venue && <><br />{active.venue}</>}</p>
                    <p className="hk-muted">{banner?.state === 'open' && banner.deadline ? <>Register by <EditionDate value={banner.deadline} zone={banner.timezone} />.</> : banner?.state === 'upcoming' ? <>Registration opens <EditionDate value={active.opensAt} zone={active.timezone} />.</> : banner?.state === 'check' ? 'Check the registration page for availability.' : 'Registration is closed.'}</p>
                    <div className="hk-actions">{registration ? <HackLink primary href={registration}>{banner?.state === 'open' ? 'Register your team' : 'Check registration'}</HackLink> : <HackLink primary href={editionPath(active.code)}>View edition</HackLink>}{registration && <Link href={editionPath(active.code)}>Edition details</Link>}</div>
                </> : <p className="hk-muted">{data ? 'Check here for the next registration announcement.' : 'Please try again shortly.'}</p>}
            </section>
        </header>
        {active && <EditionFacts {...active} />}
        {active && <div className="hk-inline-line"><span>Already on a team?</span><Link href={`${editionPath(active.code)}/dashboard`}>Open team dashboard →</Link></div>}
        <CompetitionGuide liveAuction={active?.format?.liveAuction} />
        <EditionArchive items={data?.archive ?? []} unavailable={!data} />
    </section></div>;
}
