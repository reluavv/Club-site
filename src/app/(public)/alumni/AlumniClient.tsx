"use client";

import { useState } from "react";
import Image from "@/components/ui/DeliveryImage";
import RobotAvatar from "@/components/ui/RobotAvatar";
import PrefetchImages from "@/components/ui/PrefetchImages";
import { prefetchImage } from "@/lib/imagePrefetch";
import { TEAM_CARD_SIZES } from "@/components/public/TeamCards";
import Modal from "@/components/ui/Modal";
import { Alumni } from "@/types";
import { ArrowUpRight, Briefcase, Building2, GraduationCap, Linkedin, X } from "lucide-react";

type AlumniGroup = { title: string; members: Alumni[] };

function safeHttpUrl(raw: string | undefined): string | null {
    if (!raw) return null;
    try {
        const url = new URL(raw);
        return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
    } catch {
        return null;
    }
}

function AlumniModal({ alumnus, onClose }: { alumnus: Alumni; onClose: () => void }) {
    const linkedin = safeHttpUrl(alumnus.linkedinUrl);
    return (
        <Modal labelledBy="alumni-modal-name" onDismiss={onClose}>
            <div className="member-modal">
                <div className="member-modal-head">
                    <p className="member-modal-kicker">Alumni profile</p>
                    <button type="button" onClick={onClose} aria-label={`Close details for ${alumnus.name}`} className="member-modal-close">
                        <X size={18} aria-hidden="true" />
                    </button>
                </div>
                <div className="member-modal-grid">
                    <div className="member-modal-portrait">
                        <div className="member-modal-photo">
                            {alumnus.photoURL ? (
                                <Image src={alumnus.photoURL} alt="" fill className="object-cover" sizes="(max-width: 768px) 100vw, 320px" loading="eager" fetchPriority="high" />
                            ) : (
                                <div className="member-modal-fallback" aria-hidden="true">
                                    <RobotAvatar seed={alumnus.name} />
                                </div>
                            )}
                        </div>
                        <div className="member-modal-identity">
                            <p className="member-modal-roleline">
                                <GraduationCap size={15} aria-hidden="true" className="text-[var(--color-accent-hover)]" />
                                <span>{alumnus.batchYear}</span>
                            </p>
                            <h2 id="alumni-modal-name" className="member-modal-name">{alumnus.name}</h2>
                        </div>
                    </div>
                    <div className="member-modal-body">
                        <section className="member-modal-section">
                            <h3 className="member-modal-label"><Briefcase size={14} aria-hidden="true" /> At ReLU</h3>
                            <dl className="member-modal-dl">
                                <div className="member-modal-row">
                                    <dt>Role held</dt>
                                    <dd>{alumnus.roleHeld}</dd>
                                </div>
                                <div className="member-modal-row">
                                    <dt>Batch</dt>
                                    <dd>{alumnus.batchYear}</dd>
                                </div>
                            </dl>
                        </section>
                        <section className="member-modal-section">
                            <h3 className="member-modal-label"><Building2 size={14} aria-hidden="true" /> Now</h3>
                            <dl className="member-modal-dl">
                                <div className="member-modal-row">
                                    <dt>Position</dt>
                                    <dd>{alumnus.currentPosition || "—"}</dd>
                                </div>
                                <div className="member-modal-row">
                                    <dt>Company</dt>
                                    <dd>{alumnus.company || "—"}</dd>
                                </div>
                            </dl>
                        </section>
                        <section className="member-modal-section">
                            <h3 className="member-modal-label"><Linkedin size={14} aria-hidden="true" /> Connect</h3>
                            <div className="member-modal-socials">
                                {linkedin ? (
                                    <a href={linkedin} target="_blank" rel="noopener noreferrer" className="member-modal-social">
                                        <Linkedin size={15} aria-hidden="true" />
                                        <span>LinkedIn</span>
                                        <ArrowUpRight size={14} aria-hidden="true" className="member-modal-social-arrow" />
                                    </a>
                                ) : (
                                    <span className="member-modal-empty">No public profile linked.</span>
                                )}
                            </div>
                        </section>
                    </div>
                </div>
            </div>
        </Modal>
    );
}

export default function AlumniClient({ groups }: { groups: AlumniGroup[] }) {
    const [selected, setSelected] = useState<Alumni | null>(null);

    return (
        <div className="about-page">
            <PrefetchImages
                images={groups.flatMap(group => group.members.map(alumnus => ({
                    src: alumnus.photoURL,
                    sizes: TEAM_CARD_SIZES,
                })))}
            />
            <div className="about-shell">
                <header className="about-header">
                    <p className="eyebrow !text-left">Alumni / 01</p>
                    <div className="about-header-grid">
                        <h1 className="about-title">Alumni network</h1>
                        <p className="about-lead">Past members who helped build ReLU, and where they are now.</p>
                    </div>
                </header>

                {groups.length > 0 ? (
                    groups.map((group) => (
                        <section key={group.title} className="about-section-block" aria-labelledby={`batch-${group.title}`}>
                            <div className="about-section-head">
                                <div>
                                    <p className="about-section-index">Batch</p>
                                    <h2 id={`batch-${group.title}`} className="about-section-title">{group.title}</h2>
                                </div>
                                <p className="about-section-count">{group.members.length} {group.members.length === 1 ? "alumnus" : "alumni"}</p>
                            </div>

                            <div className="about-team-grid">
                                {group.members.map((alumnus) => (
                                    <button
                                        key={alumnus.id}
                                        type="button"
                                        onClick={() => setSelected(alumnus)}
                                        onPointerEnter={() => prefetchImage({ src: alumnus.photoURL, sizes: TEAM_CARD_SIZES })}
                                        onFocus={() => prefetchImage({ src: alumnus.photoURL, sizes: TEAM_CARD_SIZES })}
                                        aria-haspopup="dialog"
                                        aria-label={`View details for ${alumnus.name}`}
                                        className="team-card"
                                    >
                                        <div className="team-card-photo">
                                            {alumnus.photoURL ? (
                                                <Image src={alumnus.photoURL} alt="" fill className="object-cover" sizes="(max-width: 640px) 90vw, (max-width: 1024px) 45vw, 320px" />
                                            ) : (
                                                <div className="team-card-fallback" aria-hidden="true">
                                                    <RobotAvatar seed={alumnus.name} />
                                                </div>
                                            )}
                                        </div>
                                        <div className="team-card-meta">
                                            <div className="team-card-name-row">
                                                <h3 className="team-card-name">{alumnus.name}</h3>
                                                <ArrowUpRight size={16} aria-hidden="true" className="team-card-arrow" />
                                            </div>
                                            <p className="team-card-role">{alumnus.roleHeld}</p>
                                            {(alumnus.currentPosition || alumnus.company) && (
                                                <p className="team-card-sub">{[alumnus.currentPosition, alumnus.company].filter(Boolean).join(" · ")}</p>
                                            )}
                                        </div>
                                    </button>
                                ))}
                            </div>
                        </section>
                    ))
                ) : (
                    <div className="about-empty">
                        <GraduationCap size={32} className="text-[var(--color-text-muted)]" aria-hidden="true" />
                        <p className="about-empty-title">Alumni profiles coming soon.</p>
                        <p className="about-empty-copy">We&apos;re building a dedicated space for our past members.</p>
                    </div>
                )}
            </div>

            {selected && <AlumniModal alumnus={selected} onClose={() => setSelected(null)} />}
        </div>
    );
}
