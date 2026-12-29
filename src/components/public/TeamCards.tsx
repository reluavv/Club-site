"use client";

import Image from "@/components/ui/DeliveryImage";
import RobotAvatar from "@/components/ui/RobotAvatar";
import { prefetchImage } from "@/lib/imagePrefetch";
import { ArrowUpRight } from "lucide-react";

export const TEAM_CARD_SIZES = "(max-width: 640px) 90vw, (max-width: 1024px) 45vw, 320px";

export interface TeamCardStats {
    name: string;
    role: string; // label text under the name
    image: string; // empty string triggers the initials fallback
}

export default function TeamMemberCard({
    member,
    onOpen,
    icon,
    eagerPhoto = false,
}: {
    member: TeamCardStats;
    onOpen: () => void;
    /** Force one accent ("blue" | "purple" | "yellow") instead of name-parity hashing. */
    accentScope?: "blue" | "purple" | "yellow";
    /** Optional role badge icon (rendered from the member's category/role). */
    icon?: React.ReactNode;
    eagerPhoto?: boolean;
}) {
    const warmPhoto = () => {
        if (member.image) prefetchImage({ src: member.image, sizes: TEAM_CARD_SIZES });
    };

    return (
        <button
            type="button"
            onClick={onOpen}
            onPointerEnter={warmPhoto}
            onFocus={warmPhoto}
            aria-haspopup="dialog"
            aria-label={`View contact details for ${member.name}`}
            className="team-card"
        >
            <div className="team-card-photo">
                {member.image ? (
                    <Image
                        src={member.image}
                        alt=""
                        fill
                        className="object-cover"
                        sizes={TEAM_CARD_SIZES}
                        loading={eagerPhoto ? "eager" : "lazy"}
                        fetchPriority={eagerPhoto ? "high" : undefined}
                    />
                ) : (
                    <div className="team-card-fallback" aria-hidden="true">
                        <RobotAvatar seed={member.name} />
                    </div>
                )}
                {icon && <span className="team-card-icon">{icon}</span>}
            </div>
            <div className="team-card-meta">
                <div className="team-card-name-row">
                    <h3 className="team-card-name">{member.name}</h3>
                    <ArrowUpRight size={16} aria-hidden="true" className="team-card-arrow" />
                </div>
                <p className="team-card-role">{member.role}</p>
            </div>
        </button>
    );
}
