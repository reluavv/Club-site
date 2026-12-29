"use client";

import type { ReactNode } from "react";
import Modal from "@/components/ui/Modal";
import { AdminProfile } from "@/types";
import { ClubRole, roleLabel } from "@/lib/roles";
import { formatDisplayDate } from "@/lib/birthdays";
import { safeHttpUrl } from "@/lib/publicUrl";
import { Shield, Briefcase, GraduationCap, Coins, Terminal, Zap, Crown, Linkedin, Github, Instagram, X, Calendar, User, History, ArrowUpRight } from "lucide-react";
import Image from "@/components/ui/DeliveryImage";
import RobotAvatar from "@/components/ui/RobotAvatar";

export { safeHttpUrl };

export const MEMBER_MODAL_SIZES = "(max-width: 768px) 100vw, 320px";

export function RoleIcon({ role, className = "" }: { role: string; className?: string }) {
    const icon = {
        "President": <Crown className="text-[var(--color-warning)]" size={15} />,
        "VP_AIML": <Shield className="text-[var(--color-accent-hover)]" size={15} />,
        "VP_DSA": <Shield className="text-[var(--color-accent-hover)]" size={15} />,
        "Mentor": <GraduationCap className="text-[var(--color-info)]" size={15} />,
        "Treasurer": <Coins className="text-[var(--color-success)]" size={15} />,
        "CTO": <Terminal className="text-[var(--color-danger)]" size={15} />,
        "Activator": <Zap className="text-[var(--color-warning)]" size={15} />,
    }[role] ?? <Briefcase className="text-[var(--color-text-muted)]" size={15} />;
    return <span className={className} aria-hidden="true">{icon}</span>;
}

interface MemberModalProps {
    member: AdminProfile;
    roles: ClubRole[];
    onClose: () => void;
    /** Public renders hide internal-only fields (status, join date, role icons). */
    publicView?: boolean;
    /** When present the modal shows Ex-Core data: bio + role-history
     *  tenures (newest first) — and hides the internal admin-profile fields.
     *  Each tenure label spans its recorded years, e.g. “2026–28” for a
     *  two-year tenure covering 2026–27 and 2027–28. */
    exCore?: {
        bio?: string;
        memberType: "core" | "activator";
        tenures: { label: string; role: string }[];
    } | null;
}

export default function MemberModal({ member, roles, onClose, publicView = false, exCore = null }: MemberModalProps) {
    const socials: Array<{ label: string; href: string; icon: ReactNode }> = [];
    const li = safeHttpUrl(member.socials?.linkedin);
    if (li) socials.push({ label: "LinkedIn", href: li, icon: <Linkedin size={15} /> });
    const gh = safeHttpUrl(member.socials?.github);
    if (gh) socials.push({ label: "GitHub", href: gh, icon: <Github size={15} /> });
    const ig = safeHttpUrl(member.socials?.instagram);
    if (ig) socials.push({ label: "Instagram", href: ig, icon: <Instagram size={15} /> });

    const name = member.displayName || member.email;
    const roleText = exCore
        ? (exCore.memberType === "activator" ? "Activator" : "Ex-Core")
        : roleLabel(roles, member.role);

    return (
        <Modal labelledBy="member-modal-name" onDismiss={onClose}>
            <div className="member-modal">
                <div className="member-modal-head">
                    <p className="member-modal-kicker">Profile</p>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label={`Close details for ${name}`}
                        className="member-modal-close"
                    >
                        <X size={18} aria-hidden="true" />
                    </button>
                </div>

                <div className="member-modal-grid">
                    <div className="member-modal-portrait">
                        <div className="member-modal-photo">
                            {member.photoURL ? (
                                <Image src={member.photoURL} alt="" fill className="object-cover" sizes={MEMBER_MODAL_SIZES} loading="eager" fetchPriority="high" />
                            ) : (
                                <div className="member-modal-fallback" aria-hidden="true">
                                    <RobotAvatar seed={name} />
                                </div>
                            )}
                        </div>
                        <div className="member-modal-identity">
                            <p className="member-modal-roleline">
                                <RoleIcon role={member.role} />
                                <span>{roleText}</span>
                            </p>
                            <h2 id="member-modal-name" className="member-modal-name">{name}</h2>
                        </div>
                    </div>

                    <div className="member-modal-body">
                        {exCore ? (
                            <>
                                {exCore.bio && (
                                    <section className="member-modal-section">
                                        <h3 className="member-modal-label"><User size={14} aria-hidden="true" /> About</h3>
                                        <p className="member-modal-text">{exCore.bio}</p>
                                    </section>
                                )}
                                <section className="member-modal-section">
                                    <h3 className="member-modal-label"><History size={14} aria-hidden="true" /> Role history</h3>
                                    {exCore.tenures.length === 0 ? (
                                        <p className="member-modal-empty">No role history recorded.</p>
                                    ) : (
                                        <ul className="member-modal-tenures">
                                            {exCore.tenures.map((e, i) => (
                                                <li key={i} className="member-modal-tenure">
                                                    <span className="member-modal-tenure-date">{e.label}</span>
                                                    <span className="member-modal-tenure-role">{e.role}</span>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </section>
                            </>
                        ) : (
                            <section className="member-modal-section">
                                <h3 className="member-modal-label"><User size={14} aria-hidden="true" /> About</h3>
                                <dl className="member-modal-dl">
                                    <div className="member-modal-row">
                                        <dt>Email</dt>
                                        <dd className="break-all">{member.email}</dd>
                                    </div>
                                    {member.rollNo && (
                                        <div className="member-modal-row">
                                            <dt>Roll no.</dt>
                                            <dd className="font-mono">{member.rollNo}</dd>
                                        </div>
                                    )}
                                    {member.dob && !publicView && (
                                        <div className="member-modal-row">
                                            <dt>Birthday</dt>
                                            <dd>{formatDisplayDate(member.dob)}</dd>
                                        </div>
                                    )}
                                    {!publicView && (
                                        <div className="member-modal-row">
                                            <dt>Status</dt>
                                            <dd className={member.status === 'active' ? 'text-[var(--color-success)] capitalize' : 'text-[var(--color-warning)] capitalize'}>{member.status}</dd>
                                        </div>
                                    )}
                                    {!publicView && (
                                        <div className="member-modal-row">
                                            <dt>Joined</dt>
                                            <dd>{member.createdAt?.toDate ? member.createdAt.toDate().toLocaleDateString() : 'N/A'}</dd>
                                        </div>
                                    )}
                                </dl>
                            </section>
                        )}

                        <section className="member-modal-section">
                            <h3 className="member-modal-label"><Shield size={14} aria-hidden="true" /> {publicView ? "Connect" : "Socials"}</h3>
                            <div className="member-modal-socials">
                                {socials.length === 0 && (
                                    <span className="member-modal-empty">{publicView ? "No public profiles linked." : "No social profiles linked."}</span>
                                )}
                                {socials.map(s => (
                                    <a
                                        key={s.label}
                                        href={s.href}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="member-modal-social"
                                    >
                                        {s.icon}
                                        <span>{s.label}</span>
                                        <ArrowUpRight size={14} aria-hidden="true" className="member-modal-social-arrow" />
                                    </a>
                                ))}
                            </div>
                        </section>
                    </div>
                </div>
            </div>
        </Modal>
    );
}
