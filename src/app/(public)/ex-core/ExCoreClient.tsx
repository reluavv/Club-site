"use client";

import { useMemo, useState } from "react";
import type { ExCoreMember } from "@/lib/excore";
import { groupByTenureYearDesc, latestRoleLabel } from "@/lib/excore";
import TeamMemberCard, { TEAM_CARD_SIZES } from "@/components/public/TeamCards";
import MemberModal, { safeHttpUrl, MEMBER_MODAL_SIZES } from "@/components/public/MemberModal";
import PrefetchImages from "@/components/ui/PrefetchImages";
import { prefetchImage } from "@/lib/imagePrefetch";
import { normalizeRoleEntry, tenureLabel } from "@/lib/excore";
import { History, ArrowUpRight } from "lucide-react";

interface ExCoreDisplayMember {
    id: string;
    name: string;
    roleLabel: string;
    image: string;
    bio: string;
    links: { linkedin: string | null; github: string | null; instagram: string | null };
    memberType: "core" | "activator";
    roleHistory: { startYear: number; endYear: number; role: string }[];
}

export default function ExCoreClient({ members }: { members: ExCoreMember[] }) {
    const [selected, setSelected] = useState<ExCoreDisplayMember | null>(null);
    const yearGroups = useMemo(() => groupByTenureYearDesc(members), [members]);

    const openMember = (m: ExCoreMember) =>
        setSelected({
            id: m.id,
            name: m.name || "Member",
            roleLabel: latestRoleLabel(m, m.memberType === "activator" ? "activator" : "core"),
            image: m.photoURL || "",
            bio: m.bio || "",
            links: {
                linkedin: safeHttpUrl(m.socials?.linkedin),
                github: safeHttpUrl(m.socials?.github),
                instagram: safeHttpUrl(m.socials?.instagram),
            },
            memberType: m.memberType === "activator" ? "activator" : "core",
            roleHistory: (m.roleHistory || [])
                .map(e => normalizeRoleEntry(e))
                .filter((e): e is { startYear: number; endYear: number; role: string } => e !== null),
        });

    return (
        <div className="about-page">
            <PrefetchImages
                images={members.map(m => ({
                    src: m.photoURL,
                    sizes: m.memberType === "activator" ? MEMBER_MODAL_SIZES : TEAM_CARD_SIZES,
                }))}
            />
            <div className="about-shell">
                <header className="about-header">
                    <p className="eyebrow !text-left">Archive / 01</p>
                    <div className="about-header-grid">
                        <h1 className="about-title">Ex-Core</h1>
                        <p className="about-lead">The members who built ReLU before handing it on, grouped by the academic years recorded in their tenure.</p>
                    </div>
                </header>

                {yearGroups.length === 0 ? (
                    <div className="about-empty">
                        <History size={28} className="text-[var(--color-text-muted)]" aria-hidden="true" />
                        <p className="about-empty-title">No Ex-Core members listed yet.</p>
                        <p className="about-empty-copy">Former core members and activators appear here by tenure year.</p>
                    </div>
                ) : (
                    yearGroups.map((group) => (
                        <section key={group.year} className="about-section-block" aria-label={group.label}>
                            <div className="about-section-head">
                                <div>
                                    <p className="about-section-index">Tenure</p>
                                    <h2 className="about-section-title">{group.label}</h2>
                                </div>
                                <p className="about-section-count">{group.core.length + group.activators.length} members</p>
                            </div>

                            {group.core.length > 0 && (
                                <div className="about-team-grid">
                                    {group.core.map(m => (
                                        <TeamMemberCard
                                            key={`${group.year}-${m.id}`}
                                            member={{
                                                name: m.name || "Member",
                                                role: latestRoleLabel(m, "core"),
                                                image: m.photoURL || "",
                                            }}
                                            onOpen={() => openMember(m)}
                                        />
                                    ))}
                                </div>
                            )}

                            {group.activators.length > 0 && (
                                <div className={group.core.length > 0 ? "mt-4" : ""}>
                                    <div className="about-activators-grid">
                                        {group.activators.map(m => (
                                            <button
                                                key={`${group.year}-${m.id}`}
                                                type="button"
                                                onClick={() => openMember(m)}
                                                onPointerEnter={() => prefetchImage({ src: m.photoURL, sizes: MEMBER_MODAL_SIZES })}
                                                onFocus={() => prefetchImage({ src: m.photoURL, sizes: MEMBER_MODAL_SIZES })}
                                                aria-label={`View details for ${m.name || "activator"}`}
                                                className="about-activator"
                                            >
                                                <span className="about-activator-name">{m.name || "Activator"}</span>
                                                <span className="about-activator-cta">Details <ArrowUpRight size={14} aria-hidden="true" /></span>
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </section>
                    ))
                )}
            </div>

            {selected && (
                <MemberModal
                    member={{
                        uid: selected.id,
                        email: "",
                        role: selected.memberType === "activator" ? "Activator" : "",
                        status: "active",
                        createdAt: null,
                        displayName: selected.name,
                        photoURL: selected.image || null,
                        socials: {
                            linkedin: selected.links.linkedin || undefined,
                            github: selected.links.github || undefined,
                            instagram: selected.links.instagram || undefined,
                        },
                    }}
                    roles={[]}
                    publicView
                    exCore={{
                        bio: selected.bio,
                        memberType: selected.memberType,
                        tenures: selected.roleHistory.map(t => ({
                            label: tenureLabel(t.startYear, t.endYear),
                            role: t.role,
                        })),
                    }}
                    onClose={() => setSelected(null)}
                />
            )}
        </div>
    );
}
