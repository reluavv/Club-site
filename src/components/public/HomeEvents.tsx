"use client";

import { useEffect, useRef, useState } from "react";
import Image from "@/components/ui/DeliveryImage";
import { ArrowUpRight } from "lucide-react";

type EventStatus = "upcoming" | "running" | "completed";

type HomeEvent = {
    index: string;
    kind: string;
    title: string;
    date: string;
    status: EventStatus;
    image: string;
    note?: string;
};

const EVENTS: HomeEvent[] = [
    {
        index: "01",
        kind: "Past event",
        title: "Intro to Neural Networks",
        date: "14 Feb 2026",
        status: "completed",
        image: "/images/banner.png",
    },
    {
        index: "02",
        kind: "Past event",
        title: "DSA Sprint: Graphs & Traversals",
        date: "21 Mar 2026",
        status: "completed",
        image: "/images/event-placeholder.jpg",
    },
    {
        index: "03",
        kind: "Upcoming event",
        title: "????",
        date: "TBA",
        status: "upcoming",
        image: "/images/hero-logo.png",
        note: "Details to be announced",
    },
];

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

export default function HomeEvents() {
    const [active, setActive] = useState<number | null>(null);
    const frame = useRef<HTMLDivElement>(null);
    const floatRef = useRef<HTMLDivElement>(null);
    const pos = useRef({ x: 0, y: 0, tx: 0, ty: 0, raf: 0 });

    useEffect(() => {
        return () => {
            if (pos.current.raf) cancelAnimationFrame(pos.current.raf);
        };
    }, []);

    const move = (e: React.PointerEvent<HTMLDivElement>) => {
        if (e.pointerType !== "mouse") return;
        const rect = frame.current?.getBoundingClientRect();
        if (!rect) return;
        pos.current.tx = e.clientX - rect.left;
        pos.current.ty = e.clientY - rect.top;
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

    const enter = (index: number, e: React.PointerEvent<HTMLLIElement>) => {
        if (e.pointerType !== "mouse") return;
        const rect = frame.current?.getBoundingClientRect();
        if (rect) {
            pos.current.x = e.clientX - rect.left;
            pos.current.y = e.clientY - rect.top;
            pos.current.tx = pos.current.x;
            pos.current.ty = pos.current.y;
            if (floatRef.current) {
                floatRef.current.style.transform = `translate3d(${pos.current.x}px, ${pos.current.y}px, 0) translate(-50%, -50%)`;
            }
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

    const activeEvent = active === null ? null : EVENTS[active];

    return (
        <section className="club-feed home-events" aria-labelledby="home-events-heading">
            <div className="home-events-head">
                <p className="eyebrow !text-left">Schedule / 01</p>
                <div className="home-events-head-row">
                    <h2 id="home-events-heading" className="home-events-title">Sessions &amp; workshops</h2>
                    <p className="home-events-lead">Recent club sessions and what&apos;s next.</p>
                </div>
            </div>

            <div ref={frame} className="home-events-frame" onPointerMove={move} onPointerLeave={leave}>
                <div
                    ref={floatRef}
                    className={`home-events-float ${activeEvent ? "is-active" : ""}`}
                    aria-hidden="true"
                >
                    <div className="home-events-float-media">
                        {activeEvent && (
                            <Image
                                src={activeEvent.image}
                                alt=""
                                fill
                                sizes="320px"
                                className="object-cover"
                            />
                        )}
                    </div>
                    {activeEvent && (
                        <p className="home-events-float-caption">
                            <span>{activeEvent.index}</span>
                            <span>{activeEvent.kind}</span>
                        </p>
                    )}
                </div>

                <ul className="home-events-list">
                    {EVENTS.map((event, index) => (
                        <li
                            key={event.index}
                            className="home-event-row"
                            data-active={active === index ? "true" : undefined}
                            onPointerEnter={(e) => enter(index, e)}
                        >
                            <div className="home-event-index">
                                <span className="home-event-num">{event.index}</span>
                                <span className="home-event-kind">{event.kind}</span>
                            </div>

                            <div className="home-event-main">
                                <h3 className="home-event-title">{event.title}</h3>
                                {event.note && <p className="home-event-note">{event.note}</p>}
                            </div>

                            <div className="home-event-meta">
                                <time className="home-event-date">{event.date}</time>
                                <span className={`home-event-status ${statusTone(event.status)}`}>
                                    {event.status === "running" && <span className="home-event-live" aria-hidden="true" />}
                                    {statusLabel(event.status)}
                                </span>
                            </div>

                            <span className="home-event-arrow" aria-hidden="true">
                                <ArrowUpRight size={18} />
                            </span>
                        </li>
                    ))}
                </ul>
            </div>
        </section>
    );
}
