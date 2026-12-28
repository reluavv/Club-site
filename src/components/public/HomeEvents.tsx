"use client";

import { useEffect, useRef, useState } from "react";
import Image from "@/components/ui/DeliveryImage";
import PrefetchImages from "@/components/ui/PrefetchImages";
import MysteryEventSvg from "@/components/public/MysteryEventSvg";
import { prefetchImage } from "@/lib/imagePrefetch";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";

type EventStatus = "upcoming" | "running" | "completed";

export type HomeEventItem = {
    index: string;
    kind: string;
    title: string;
    date: string;
    status: EventStatus;
    image: string;
    note?: string;
    href?: string;
};

const UPCOMING_EVENT: Omit<HomeEventItem, "index"> = {
    kind: "Upcoming event",
    title: "????",
    date: "TBA",
    status: "upcoming",
    image: "",
    note: "Details to be announced",
};

function statusLabel(status: EventStatus) {
    if (status === "running") return "Running now";
    if (status === "upcoming") return "Upcoming";
    return "Completed";
}

function statusTone(status: EventStatus) {
    if (status === "running") return "text-[var(--color-success)]";
    if (status === "upcoming") return "text-[var(--color-accent-hover)]";
    return "text-[var(--color-text-muted)]";
}

export default function HomeEvents({ pastEvents }: { pastEvents: HomeEventItem[] }) {
    const events: HomeEventItem[] = [
        ...pastEvents.slice(0, 2),
        { ...UPCOMING_EVENT, index: String(Math.min(pastEvents.length, 2) + 1).padStart(2, "0") },
    ];

    const [active, setActive] = useState<number | null>(null);
    const frame = useRef<HTMLDivElement>(null);
    const floatRef = useRef<HTMLDivElement>(null);
    const pos = useRef({ x: 0, y: 0, tx: 0, ty: 0, raf: 0 });

    useEffect(() => {
        const onScroll = () => {
            setActive(null);
            if (pos.current.raf) {
                cancelAnimationFrame(pos.current.raf);
                pos.current.raf = 0;
            }
        };
        window.addEventListener("scroll", onScroll, { passive: true });
        return () => {
            window.removeEventListener("scroll", onScroll);
            if (pos.current.raf) cancelAnimationFrame(pos.current.raf);
        };
    }, []);

    const place = (clientX: number, clientY: number) => {
        pos.current.tx = clientX;
        pos.current.ty = clientY;
        if (!pos.current.raf) {
            const tick = () => {
                pos.current.x += (pos.current.tx - pos.current.x) * 0.18;
                pos.current.y += (pos.current.ty - pos.current.y) * 0.18;
                if (floatRef.current) {
                    floatRef.current.style.transform = `translate3d(${pos.current.x}px, ${pos.current.y}px, 0) translate(-50%, -50%)`;
                }
                const dx = Math.abs(pos.current.tx - pos.current.x);
                const dy = Math.abs(pos.current.ty - pos.current.y);
                if (dx > 0.4 || dy > 0.4) {
                    pos.current.raf = requestAnimationFrame(tick);
                } else {
                    pos.current.raf = 0;
                }
            };
            pos.current.raf = requestAnimationFrame(tick);
        }
    };

    const enter = (index: number, e: React.MouseEvent<HTMLLIElement>) => {
        const x = e.clientX;
        const y = e.clientY;
        pos.current.x = x;
        pos.current.y = y;
        pos.current.tx = x;
        pos.current.ty = y;
        if (floatRef.current) {
            floatRef.current.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;
        }
        setActive(index);
    };

    const leave = () => {
        setActive(null);
        if (pos.current.raf) {
            cancelAnimationFrame(pos.current.raf);
            pos.current.raf = 0;
        }
    };

    const activeEvent = active === null ? null : events[active];

    return (
        <section className="club-feed home-events" aria-labelledby="home-events-heading">
            {/* Float previews only mount on hover; warm them during idle time. */}
            <PrefetchImages images={pastEvents.map(event => ({ src: event.image, sizes: "320px" }))} />
            <div className="home-events-head">
                <p className="eyebrow !text-left">Schedule / 01</p>
                <div className="home-events-head-row">
                    <h2 id="home-events-heading" className="home-events-title">Sessions &amp; workshops</h2>
                    <p className="home-events-lead">Recent club sessions and what&apos;s next.</p>
                </div>
            </div>

            <div ref={frame} className="home-events-frame" onMouseMove={(e) => place(e.clientX, e.clientY)} onMouseLeave={leave}>
                <div
                    ref={floatRef}
                    className={`home-events-float ${activeEvent ? "is-active" : ""}`}
                    aria-hidden="true"
                >
                    <div className="home-events-float-media">
                        {activeEvent && (activeEvent.status === "upcoming" ? (
                            <MysteryEventSvg />
                        ) : (
                            <Image
                                src={activeEvent.image || "/images/event-placeholder.jpg"}
                                alt=""
                                width={640}
                                height={480}
                                sizes="320px"
                                loading="eager"
                            />
                        ))}
                    </div>
                    {activeEvent && (
                        <p className="home-events-float-caption">
                            <span>{activeEvent.index}</span>
                            <span>{activeEvent.kind}</span>
                        </p>
                    )}
                </div>

                <ul className="home-events-list">
                    {events.map((event, index) => {
                        const content = (
                            <>
                                <div className="home-event-index">
                                    <span className="home-event-num">{event.index}</span>
                                    <span className="home-event-kind">{event.kind}</span>
                                </div>

                                <div className="home-event-main">
                                    <h3 className="home-event-title">{event.title}</h3>
                                    {event.note && <p className="home-event-note">{event.note}</p>}
                                </div>

                                <div className="home-event-meta">
                                    <p className="home-event-date">{event.date}</p>
                                    <p className={`home-event-status ${statusTone(event.status)}`}>
                                        {event.status === "running" && <span className="home-event-live" aria-hidden="true" />}
                                        <span>{statusLabel(event.status)}</span>
                                    </p>
                                </div>

                                <span className="home-event-arrow" aria-hidden="true">
                                    <ArrowUpRight size={18} />
                                </span>
                            </>
                        );

                        return (
                            <li
                                key={`${event.index}-${event.title}`}
                                onMouseEnter={(e) => {
                                    if (event.status !== "upcoming") prefetchImage({ src: event.image, sizes: "320px" });
                                    enter(index, e);
                                }}
                                onFocus={() => {
                                    if (event.status !== "upcoming") prefetchImage({ src: event.image, sizes: "320px" });
                                }}
                            >
                                {event.href ? (
                                    <Link
                                        href={event.href}
                                        className="home-event-row"
                                        data-active={active === index ? "true" : undefined}
                                    >
                                        {content}
                                    </Link>
                                ) : (
                                    <div className="home-event-row" data-active={active === index ? "true" : undefined}>
                                        {content}
                                    </div>
                                )}
                            </li>
                        );
                    })}
                </ul>
            </div>
        </section>
    );
}
