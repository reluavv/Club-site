"use client";

import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { ArrowLeft, ArrowRight, Pause, Play } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Image from "@/components/ui/DeliveryImage";
import RobotAvatar from "@/components/ui/RobotAvatar";
import type { HomeTeamMember } from "./HomeTeam";

export default function HomeTeamCarousel({ members }: { members: HomeTeamMember[] }) {
    const router = useRouter();
    const [active, setActive] = useState(0);
    const viewport = useRef<HTMLDivElement>(null);
    const gesture = useRef<{ id: number; x: number; y: number; dx: number; limit: number; dragging: boolean } | null>(null);
    const suppressClick = useRef(false);
    const [autoplay, setAutoplay] = useState(true);
    const nextButton = useRef<HTMLButtonElement>(null);
    const count = members.length;
    // Repeat short lists so both sides keep a neighbor without a visible wrap jump.
    const deck = count > 1 && count < 7 ? [...members, ...members, ...members] : members;
    const slots = deck.length;
    const wrap = (index: number) => (index % slots + slots) % slots;
    const selected = wrap(active);
    const memberIndex = selected % count;
    const step = (direction: number) => { if (count > 1) setActive(current => current + direction); };
    const number = (value: number) => String(value).padStart(2, "0");

    useEffect(() => {
        if (!autoplay || count < 2) return;
        const timer = window.setInterval(() => setActive(current => current + 1), 3200);
        return () => window.clearInterval(timer);
    }, [autoplay, count]);

    function move(event: PointerEvent<HTMLDivElement>) {
        const drag = gesture.current;
        if (!drag || drag.id !== event.pointerId) return;
        const dx = event.clientX - drag.x;
        const dy = event.clientY - drag.y;
        if (!drag.dragging) {
            if (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx)) {
                suppressClick.current = true;
                gesture.current = null;
                return;
            }
            if (Math.abs(dx) < 8) return;
            drag.dragging = true;
            suppressClick.current = true;
            if (event.pointerType === "mouse") event.currentTarget.setPointerCapture(event.pointerId);
            event.currentTarget.dataset.dragging = "true";
        }
        drag.dx = dx;
        if (count > 1) {
            // Follow the finger directly, then resist beyond one card's travel.
            const distance = Math.abs(dx);
            const travel = distance <= drag.limit ? distance : drag.limit + Math.min((distance - drag.limit) * .16, 22);
            viewport.current?.style.setProperty("--team-drag", `${Math.sign(dx) * travel}px`);
        }
    }

    function finish(event: PointerEvent<HTMLDivElement>, cancelled = false) {
        const drag = gesture.current;
        if (!drag || drag.id !== event.pointerId) return;
        gesture.current = null;
        delete event.currentTarget.dataset.dragging;
        viewport.current?.style.removeProperty("--team-drag");
        if (cancelled) return;
        if (drag.dragging && Math.abs(drag.dx) >= Math.max(32, drag.limit * .25)) {
            step(drag.dx < 0 ? 1 : -1);
        } else if (event.pointerType === "touch" && !drag.dragging &&
            Math.hypot(event.clientX - drag.x, event.clientY - drag.y) <= 8 &&
            event.target instanceof Element && event.target.closest(".home-team-member-link")) {
            // Touch taps navigate once even if the browser omits or delays the compatibility click.
            suppressClick.current = true;
            router.push("/about");
        }
    }

    return (
        <div className="home-team-coverflow" role="group" aria-roledescription="carousel" aria-label="Core team members"
            onKeyDown={(event) => {
                if (event.altKey || event.ctrlKey || event.metaKey || (event.key !== "ArrowRight" && event.key !== "ArrowLeft")) return;
                event.preventDefault();
                if (event.target instanceof HTMLAnchorElement) nextButton.current?.focus();
                step(event.key === "ArrowRight" ? 1 : -1);
            }}>
            <div ref={viewport} className="home-team-stage" data-interactive={count > 1 || undefined}
                onPointerDown={(event) => {
                    if (!event.isPrimary || event.button !== 0) return;
                    suppressClick.current = false;
                    const cardWidth = event.currentTarget.querySelector("[data-current]")?.clientWidth ?? 200;
                    gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, limit: cardWidth * .7, dragging: false };
                }}
                onPointerMove={move} onPointerUp={event => finish(event)}
                onPointerLeave={event => { if (!gesture.current?.dragging) finish(event, true); }}
                onPointerCancel={event => finish(event, true)}
                onLostPointerCapture={event => { if (event.target === event.currentTarget) finish(event, true); }}
                onClickCapture={(event) => {
                    if (event.detail > 0 && suppressClick.current) {
                        event.preventDefault();
                        event.stopPropagation();
                        suppressClick.current = false;
                    }
                }}>
                <ul className="home-team-deck">
                    {deck.map((member, index) => {
                        const forward = wrap(index - selected);
                        const offset = forward > Math.floor(slots / 2) ? forward - slots : forward;
                        const distance = Math.abs(offset);
                        const spread = Math.min(2.1, distance === 0 ? 0 : 1 + .53 * (distance - 1));
                        const position = {
                            "--team-offset": Math.sign(offset) * spread,
                            "--team-depth": `${distance === 0 ? 46 : -Math.min(distance, 3) * 57}px`,
                            "--team-lift": distance === 0 ? "-.45rem" : "0px",
                            "--team-yaw": `${-Math.sign(offset) * Math.min(distance * 14, 24)}deg`,
                            "--team-scale": distance === 0 ? 1.08 : 1 - Math.min(distance, 3) * .15,
                            "--team-opacity": [1, .86, slots < 5 ? 0 : .52, 0][Math.min(distance, 3)],
                            zIndex: distance === 0 ? slots + 4 : slots - distance,
                        } as CSSProperties;
                        return (
                            <li key={`${member.name}-${index}`} className="home-team-card" style={position}
                                data-current={distance === 0 || undefined} data-distance={Math.min(distance, 3)}
                                aria-hidden={distance > 2 || undefined}>
                                <div className="home-team-photo">
                                    {member.image ? (
                                        <Image src={member.image} alt={member.name} fill draggable={false}
                                            sizes="(max-width: 430px) 54vw, (max-width: 1000px) 232px, (max-width: 1467px) 24vw, 352px" className="object-cover" />
                                    ) : (
                                        <div className="home-team-photo-fallback" aria-hidden="true">
                                            <RobotAvatar seed={member.name} />
                                        </div>
                                    )}
                                    <span className="home-team-index" aria-hidden="true">{number(index % count + 1)}</span>
                                </div>
                                <div className="home-team-meta">
                                    <p className="home-team-name">{member.name}</p>
                                    <p className="home-team-role">{member.role}</p>
                                </div>
                                {distance <= 2 && <Link href="/about" prefetch={false} draggable={false}
                                    className="home-team-member-link" tabIndex={distance === 0 ? 0 : -1}
                                    aria-label={`Meet ${member.name} on the About page`} />}
                            </li>
                        );
                    })}
                </ul>
            </div>
            {count > 1 && <div className="home-team-controls" aria-label="Carousel controls">
                <button type="button" aria-label="Previous member" onClick={() => step(-1)}>
                    <ArrowLeft size={18} aria-hidden="true" />
                </button>
                <p className="home-team-count" aria-live={autoplay ? "off" : "polite"} aria-atomic="true">
                    <span aria-hidden="true">{number(memberIndex + 1)} <span>/</span> {number(count)}</span>
                    <span className="sr-only">{members[memberIndex].name}, {members[memberIndex].role}. Member {memberIndex + 1} of {count}.</span>
                </p>
                <button ref={nextButton} type="button" aria-label="Next member" onClick={() => step(1)}>
                    <ArrowRight size={18} aria-hidden="true" />
                </button>
                <button type="button" aria-label={autoplay ? "Pause autoplay" : "Start autoplay"} onClick={() => setAutoplay(!autoplay)}>
                    {autoplay ? <Pause size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
                </button>
            </div>}
        </div>
    );
}
