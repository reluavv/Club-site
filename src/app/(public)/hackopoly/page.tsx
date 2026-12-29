import { connection } from 'next/server';
import { publicMetadata } from '@/lib/seo';
import { editionPath } from '@/lib/hackopoly/logic';
import { publicDiscovery } from '@/lib/hackopoly/public';
import { BoardArt, HackLink, StageTrack } from '@/components/hackopoly/Editorial';

export const metadata = publicMetadata('/hackopoly');
export default async function HackopolyPage() {
    await connection();
    const data = await publicDiscovery().catch(() => null);
    return <div className="hk hk-shell"><section className="hk-frame space-y-10">
        <div className="hk-hero"><header className="space-y-5">
            <p className="hk-kicker">RELU / TEAM HACKATHON</p><h1 className="hk-title">Hackopoly</h1>
            <p className="text-2xl font-semibold tracking-tight">Your points. Your problem. Your move.</p>
            <p className="hk-intro">Choose a domain, spend points to secure a challenge, then build and compete through Monopoly Night.</p>
            <div className="hk-actions">{data?.active?.banner?.state === 'open' && data.active.banner.action && <HackLink primary href={data.active.banner.action}>Register your team</HackLink>}{data?.active && <HackLink href={editionPath(data.active.code)}>{data.active.name} · Edition details</HackLink>}
                <HackLink href="/hackopoly/dashboard">Team dashboard</HackLink></div>
            {data?.active && <p className="hk-muted">{data.active.venue}{data.active.startsAt && ` · ${new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }).format(data.active.startsAt)} IST`}</p>}
            {!data?.active && <p className="hk-muted" role="status">{data ? 'No edition is running right now.' : 'Edition information is temporarily unavailable. Please try again shortly.'}</p>}
        </header><BoardArt /></div>
        <section aria-labelledby="how-to-play" className="space-y-4"><h2 id="how-to-play" className="text-2xl font-semibold">How to play</h2><StageTrack /></section>
        <section className="hk-card space-y-3"><h2 className="text-2xl font-semibold">Previous editions</h2>
            {data?.archive.length ? <ul className="flex flex-wrap gap-3">{data.archive.map(item => <li key={item.code}><HackLink href={editionPath(item.code)}>{item.name}</HackLink></li>)}</ul> : <p className="hk-muted">{data ? 'Completed editions and their public highlights appear here.' : 'Archives are temporarily unavailable.'}</p>}
        </section>
    </section></div>;
}
