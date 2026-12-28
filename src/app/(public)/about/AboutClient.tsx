"use client";

import { useMemo, useState } from "react";
import { AdminProfile } from "@/types";
import Image from "@/components/ui/DeliveryImage";
import PrefetchImages from "@/components/ui/PrefetchImages";
import { prefetchImage } from "@/lib/imagePrefetch";
import { ArrowUpRight } from "lucide-react";
import TeamMemberCard, { TEAM_CARD_SIZES } from "@/components/public/TeamCards";
import { ClubRole, DEFAULT_ROLE_ID, roleLabel, sortMembersByRole } from "@/lib/roles";
import MemberModal, { RoleIcon, MEMBER_MODAL_SIZES } from "@/components/public/MemberModal";

interface AboutClientProps {
    team: AdminProfile[];
    roles: ClubRole[];
}

const founders = [
    { name: "Janke Yashwanth Reddy", img: "janke-yashwanth-reddy.jpg" },
    { name: "Jerripothula Rakesh Naidu", img: "jerripothula-rakesh-naidu.jpg" },
    { name: "Sricharan Vangoori", img: "sricharan-vangoori.jpg" },
    { name: "Talasu Sai Nithin", img: "talasu-sai-nithin.png" },
    { name: "Vadde Venkatasai", img: "vadde-venkatasai.jpg" },
    { name: "Vivek Vignesh Baggam", img: "vivek-vignesh-baggam.jpg" }
];

export default function AboutClient({ team, roles }: AboutClientProps) {
    const { coreTeam, activators } = useMemo(() => {
        const sorted = sortMembersByRole(team, roles);
        const core = sorted.filter(u => u.role !== DEFAULT_ROLE_ID && u.role !== "pending");
        const acts = sorted.filter(u => u.role === DEFAULT_ROLE_ID);
        return { coreTeam: core, activators: acts };
    }, [team, roles]);

    const [selectedMember, setSelectedMember] = useState<AdminProfile | null>(null);

    const photoSizes = (u: AdminProfile) => ({
        src: u.photoURL,
        sizes: u.role !== DEFAULT_ROLE_ID && u.role !== "pending" ? TEAM_CARD_SIZES : MEMBER_MODAL_SIZES,
    });

    return (
        <div className="about-page">
            <PrefetchImages
                images={[
                    ...team.map(photoSizes),
                    ...founders.map(founder => ({ src: `/images/founders/${founder.img}`, sizes: TEAM_CARD_SIZES })),
                ]}
            />
            <div className="about-shell">
                <header className="about-header">
                    <p className="eyebrow !text-left">About / 01</p>
                    <div className="about-header-grid">
                        <h1 className="about-title">Inside ReLU</h1>
                        <p className="about-lead">
                            Students at Amrita Amaravati learning machine learning and algorithms together.
                            The people behind our workshops, hackathons, and talks.
                        </p>
                    </div>
                </header>

                {coreTeam.length > 0 && (
                    <section className="about-section-block" aria-labelledby="core-team-heading">
                        <div className="about-section-head">
                            <div>
                                <p className="about-section-index">01 / Core team</p>
                                <h2 id="core-team-heading" className="about-section-title">Core team</h2>
                            </div>
                            <p className="about-section-count">{coreTeam.length} members</p>
                        </div>
                        <div className="about-team-grid">
                            {coreTeam.map((u, index) => (
                                <TeamMemberCard
                                    key={u.uid}
                                    eagerPhoto={index === 0}
                                    member={{ name: u.displayName || "Member", role: roleLabel(roles, u.role), image: u.photoURL || "" }}
                                    icon={<RoleIcon role={u.role} />}
                                    onOpen={() => setSelectedMember(u)}
                                />
                            ))}
                        </div>
                    </section>
                )}

                {activators.length > 0 && (
                    <section className="about-section-block" aria-labelledby="activators-heading">
                        <div className="about-section-head">
                            <div>
                                <p className="about-section-index">02 / Activators</p>
                                <h2 id="activators-heading" className="about-section-title">Activators</h2>
                            </div>
                            <p className="about-section-count">{activators.length} members</p>
                        </div>
                        <div className="about-activators-grid">
                            {activators.map(u => (
                                <button
                                    key={u.uid}
                                    type="button"
                                    onClick={() => setSelectedMember(u)}
                                    onPointerEnter={() => prefetchImage({ src: u.photoURL, sizes: MEMBER_MODAL_SIZES })}
                                    onFocus={() => prefetchImage({ src: u.photoURL, sizes: MEMBER_MODAL_SIZES })}
                                    aria-label={`View contact details for ${u.displayName || u.email}`}
                                    className="about-activator"
                                >
                                    <span className="about-activator-name">{u.displayName || "Activator"}</span>
                                    <span className="about-activator-cta">Details <ArrowUpRight size={14} aria-hidden="true" /></span>
                                </button>
                            ))}
                        </div>
                    </section>
                )}

                <section className="about-section-block" aria-labelledby="founders-heading">
                    <div className="about-section-head">
                        <div>
                            <p className="about-section-index">03 / Origin</p>
                            <h2 id="founders-heading" className="about-section-title">Founders</h2>
                        </div>
                    </div>
                    <div className="about-founders-grid">
                        {founders.map((founder) => (
                            <div key={founder.name} className="about-founder">
                                <div className="about-founder-photo">
                                    <Image
                                        src={`/images/founders/${founder.img}`}
                                        alt=""
                                        fill
                                        sizes="(max-width: 640px) 90vw, (max-width: 1024px) 45vw, 320px"
                                        className="object-cover"
                                    />
                                </div>
                                <div className="about-founder-meta">
                                    <h3 className="about-founder-name">{founder.name}</h3>
                                    <p className="about-founder-role">Founding member</p>
                                </div>
                            </div>
                        ))}
                    </div>
                </section>
            </div>

            {selectedMember && (
                <MemberModal
                    member={selectedMember}
                    roles={roles}
                    publicView
                    onClose={() => setSelectedMember(null)}
                />
            )}
        </div>
    );
}
