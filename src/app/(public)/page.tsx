import JsonLd from '@/components/public/JsonLd';
import { absolute, organization, publicMetadata } from '@/lib/seo';
import Activation from "@/components/public/Activation";
import Image from "@/components/ui/DeliveryImage";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import HomeEvents, { type HomeEventItem } from "@/components/public/HomeEvents";
import { getEvents, effectiveEvent } from '@/services/events';
import { publicRead } from '@/lib/publicRead';
import { projectTeamCard } from '@/services/teamProjection';
import { getAdminFirestore } from '@/lib/firebaseAdmin';
import { AdminProfile } from '@/types';
import { ClubRole, withBuiltIns, roleLabel, sortMembersByRole, DEFAULT_ROLE_ID } from '@/lib/roles';
import { currentDirectoryPhotoKey } from "@/lib/directoryPhoto";
import { mediaUrl } from "@/lib/mediaVariants";
import HomeTeam, { type HomeTeamMember } from "@/components/public/HomeTeam";
import SaturnShader from "@/components/public/SaturnShader";

export const metadata = publicMetadata('/');
const readEvents = publicRead(getEvents);
const readRoles = publicRead(() => getAdminFirestore().collection('club_roles').select('label', 'rank', 'limit').get());
const readTeam = publicRead(async () => {
    const snapshot = await getAdminFirestore().collection('admins').where('status', '==', 'active')
        .select('role', 'status', 'createdAt', 'approvedAt', 'exCoreAt', 'photoURL', 'displayName', 'socials', 'directoryPhoto', 'autoDirectoryPhotos').get();
    return snapshot.docs.flatMap((doc, index) => {
        const data = doc.data();
        const member = projectTeamCard(data, index);
        if (!member) return [];
        const key = member.photoURL && currentDirectoryPhotoKey(data);
        return [{ ...member, photoURL: key ? mediaUrl(key) : member.photoURL }];
    });
});

function eventTimestamp(event: { startsAt?: number | null; endsAt?: number | null; date?: string }) {
    if (typeof event.startsAt === 'number') return event.startsAt;
    if (typeof event.endsAt === 'number') return event.endsAt;
    const parsed = Date.parse(event.date || '');
    return Number.isNaN(parsed) ? 0 : parsed;
}

function formatEventDate(date?: string) {
    if (!date) return 'Date TBA';
    const parsed = new Date(date.includes('T') ? date : `${date}T00:00:00`);
    if (Number.isNaN(parsed.getTime())) return date;
    return parsed.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export default async function Home() {
    const events = await readEvents().catch(() => []);
    const pastEvents: HomeEventItem[] = events
        .map(effectiveEvent)
        .filter((event) => event.status === 'past' || event.status === 'ongoing')
        .sort((a, b) => eventTimestamp(b) - eventTimestamp(a))
        .slice(0, 2)
        .map((event, index) => ({
            index: String(index + 1).padStart(2, '0'),
            kind: event.status === 'ongoing' ? 'Live now' : 'Past event',
            title: event.title,
            date: formatEventDate(event.date),
            status: event.status === 'ongoing' ? 'running' : 'completed',
            image: event.image || '/images/event-placeholder.jpg',
            href: `/events/${event.id}`,
        }));

    let team: AdminProfile[] = [];
    let roles: ClubRole[] = withBuiltIns([]);
    try {
        const [rolesResult, teamResult] = await Promise.allSettled([readRoles(), readTeam()]);
        if (rolesResult.status === 'fulfilled') roles = withBuiltIns(rolesResult.value.docs.map(d => ({ ...d.data(), id: d.id } as ClubRole)));
        if (teamResult.status === 'fulfilled') team = teamResult.value;
    } catch {
        console.error('Team directory unavailable');
    }
    const coreTeam: HomeTeamMember[] = sortMembersByRole(team, roles)
        .filter((u) => u.role !== DEFAULT_ROLE_ID && u.role !== 'pending')
        .slice(0, 10)
        .map((u) => ({
            name: u.displayName || 'Member',
            role: roleLabel(roles, u.role),
            image: u.photoURL || '',
        }));
    return (
        <>
            <section className="masthead" aria-label="ReLU Club">
                <div className="hero-saturn" aria-hidden="true">
                    <SaturnShader />
                </div>
                <div className="hero-saturn-scrim" aria-hidden="true" />
                <div className="intro">
                    <div className="intro-lead">
                        <h1 className="intro-brand relative aspect-[3.65/1]">
                            <Image src="/images/light_text_logo.png" alt="ReLU" fill priority
                                sizes="(max-width: 960px) 200px, 220px" className="object-cover object-[center_56%]" />
                        </h1>
                        <p className="motto motto-mobile" aria-label="Refining Logic and Unleashing AI">
                            <span aria-hidden="true">
                                <span className="motto-initial">RE</span><span className="motto-rest">FINING</span>{" "}
                                <span className="motto-initial">L</span><span className="motto-rest">OGIC</span>{" "}
                                <span className="motto-rest">&amp;</span>
                            </span>
                            <br aria-hidden="true" />
                            <span aria-hidden="true">
                                <span className="motto-initial">U</span><span className="motto-rest">NLEASHING</span>{" "}
                                <span className="motto-rest">AI</span>
                            </span>
                        </p>
                        <Activation />
                    </div>
                    <div className="intro-copy">
                        <p className="motto motto-desktop" aria-label="Refining Logic and Unleashing AI">
                            <span aria-hidden="true">
                                <span className="motto-initial">RE</span><span className="motto-rest">FINING</span>{" "}
                                <span className="motto-initial">L</span><span className="motto-rest">OGIC</span>{" "}
                                <span className="motto-rest">&amp;</span>
                            </span>
                            <br aria-hidden="true" />
                            <span aria-hidden="true">
                                <span className="motto-initial">U</span><span className="motto-rest">NLEASHING</span>{" "}
                                <span className="motto-rest">AI</span>
                            </span>
                        </p>
                        <p className="blurb">Amrita Amaravati’s AI/ML and DSA club. Learn together through student-led workshops, hackathons and talks.</p>
                        <div className="actions flex flex-wrap gap-3">
                            <Link href="/events" className="btn btn-md btn-primary">Explore Events <ArrowRight size={16} aria-hidden="true" /></Link>
                            <Link href="/about" className="btn btn-md btn-secondary">Meet the Team</Link>
                        </div>
                        <div className="intro-diagram-desktop">
                            <Activation />
                        </div>
                    </div>
                </div>
            </section>
            <div className="landing">
                <JsonLd nodes={[organization, {
                    '@type': 'WebSite', '@id': absolute('/#website'), url: absolute('/'),
                    name: 'ReLU', alternateName: 'ReLU Club', inLanguage: 'en-IN',
                    publisher: { '@id': organization['@id'] },
                }]} />
                <HomeEvents pastEvents={pastEvents} />
                <HomeTeam members={coreTeam} />
            </div>
        </>
    );
}
