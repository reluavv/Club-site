import Link from "next/link";
import { ArrowRight } from "lucide-react";
import Image from "@/components/ui/DeliveryImage";
import PrefetchImages from "@/components/ui/PrefetchImages";
import RobotAvatar from "@/components/ui/RobotAvatar";

export type HomeTeamMember = {
    name: string;
    role: string;
    image: string;
};

export default function HomeTeam({ members }: { members: HomeTeamMember[] }) {
    return (
        <section className="home-team" aria-labelledby="home-team-heading">
            <PrefetchImages
                images={members.map(member => ({
                    src: member.image,
                    sizes: "(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 20vw",
                }))}
            />
            <div className="home-team-inner">
                <div className="home-team-head">
                    <p className="eyebrow !text-left">Team / 02</p>
                    <div className="home-team-head-row">
                        <div>
                            <h2 id="home-team-heading" className="home-team-title">Core team</h2>
                            <p className="home-team-lead">The people running ReLU&apos;s workshops, sessions, and club operations.</p>
                        </div>
                        <Link href="/about" className="home-team-link">
                            <span>Check the entire team</span>
                            <ArrowRight size={16} aria-hidden="true" />
                        </Link>
                    </div>
                </div>

                {members.length > 0 ? (
                    <ul className="home-team-grid">
                        {members.map((member, index) => (
                            <li key={`${member.name}-${index}`} className="home-team-card">
                                <div className="home-team-photo">
                                    {member.image ? (
                                        <Image
                                            src={member.image}
                                            alt={member.name}
                                            fill
                                            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 20vw"
                                            className="object-cover"
                                        />
                                    ) : (
                                        <div className="home-team-photo-fallback" aria-hidden="true">
                                            <RobotAvatar seed={member.name} />
                                        </div>
                                    )}
                                    <span className="home-team-index" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                                </div>
                                <div className="home-team-meta">
                                    <p className="home-team-name">{member.name}</p>
                                    <p className="home-team-role">{member.role}</p>
                                </div>
                            </li>
                        ))}
                    </ul>
                ) : (
                    <p className="home-team-empty">Team details are being updated.</p>
                )}
            </div>
        </section>
    );
}
