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
    const activeEvent = active === null ? null : events[active];
    const preview = useRef<HTMLDivElement>(null);
    const [touchPreview, setTouchPreview] = useState(false);
    const press = useRef<{ id: number; x: number; y: number; timer: number } | null>(null);
    const suppressClickUntil = useRef(0);
    useEffect(() => () => window.clearTimeout(press.current?.timer), []);

    function endPress(pointerId: number) {
        if (press.current?.id !== pointerId) return;
        window.clearTimeout(press.current.timer);
        press.current = null;
        setTouchPreview(false);
        setActive(null);
    }

    return (
        <section className="club-feed home-events" aria-labelledby="home-events-heading">
            {/* Warm event images before a row is hovered or focused. */}
            <PrefetchImages images={pastEvents.map(event => ({ src: event.image, sizes: "320px" }))} />
            <div className="home-events-head">
<<<<<<< HEAD
                <p className="eyebrow !text-left">Schedule / 01</p>
                <div className="home-events-head-row">
                    <h2 id="home-events-heading" className="home-events-title">Sessions &amp; workshops</h2>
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

=======
                <h2 id="home-events-heading" className="home-events-title">Sessions &amp; workshops</h2>
            </div>

            <div className="home-events-frame" onPointerLeave={() => setActive(null)} onPointerMove={(event) => {
                if (event.pointerType !== "mouse") return;
                preview.current?.style.setProperty("--preview-x", `${event.clientX}px`);
                preview.current?.style.setProperty("--preview-y", `${event.clientY}px`);
            }}>
>>>>>>> 9d9e84a (Refresh homepage and sign-in experience)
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
                                onPointerEnter={(pointer) => {
                                    if (pointer.pointerType !== "mouse" || !matchMedia("(min-width: 768px) and (hover: hover) and (pointer: fine)").matches) return;
                                    if (event.status !== "upcoming") prefetchImage({ src: event.image, sizes: "320px" });
                                    setActive(index);
                                }}
                                onPointerLeave={(pointer) => {
                                    if (pointer.pointerType === "mouse") setActive(null);
                                    else endPress(pointer.pointerId);
                                }}
                                onPointerDown={(pointer) => {
                                    if (pointer.pointerType !== "touch" || !pointer.isPrimary) return;
                                    suppressClickUntil.current = 0;
                                    const { pointerId: id, clientX: x, clientY: y } = pointer;
                                    const timer = window.setTimeout(() => {
                                        suppressClickUntil.current = Infinity;
                                        setTouchPreview(true);
                                        setActive(index);
                                    }, 450);
                                    press.current = { id, x, y, timer };
                                }}
                                onPointerMove={(pointer) => {
                                    const start = press.current;
                                    if (start?.id === pointer.pointerId && Math.hypot(pointer.clientX - start.x, pointer.clientY - start.y) > 10) endPress(pointer.pointerId);
                                }}
                                onPointerCancel={(pointer) => endPress(pointer.pointerId)}
                                onPointerUp={(pointer) => {
                                    if (pointer.pointerType === "touch" && suppressClickUntil.current === Infinity) suppressClickUntil.current = performance.now() + 500;
                                    endPress(pointer.pointerId);
                                }}
                                onContextMenu={(menu) => {
                                    if (press.current || suppressClickUntil.current > performance.now()) menu.preventDefault();
                                }}
                                onClickCapture={(click) => {
                                    if (click.detail > 0 && suppressClickUntil.current > performance.now()) click.preventDefault();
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
            <div ref={preview} className="home-events-preview" data-touch-preview={touchPreview || undefined} aria-hidden="true">
                {activeEvent && <>
                <div className="home-events-preview-media" key={activeEvent.index}>
                    {activeEvent.status === "upcoming" ? <MysteryEventSvg /> : (
                        <Image src={activeEvent.image || "/images/event-placeholder.jpg"} alt="" fill
                            sizes="(max-width: 1024px) 25vw, 320px" className="object-contain" />
                    )}
                </div>
                <p className="home-events-preview-caption">
                    <span>{activeEvent.index}</span><span>{activeEvent.date}</span>
                </p>
                </>}
            </div>
        </section>
    );
}