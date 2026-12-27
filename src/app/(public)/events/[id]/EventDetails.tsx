"use client";

import { useState, useEffect } from "react";
import Image from "@/components/ui/DeliveryImage";
import { EVENT_LABELS, eventTypeOf } from '@/lib/eventTypes';
import EventGallery from "@/components/gallery/EventGallery";
import EventActions from '@/components/public/EventActions';
import { effectiveEvent, subscribeToEvent } from "@/services/events";
import { subscribeToEventGallery } from "@/services/gallery";
import { Event, GalleryImage } from "@/types";
import { Calendar, Clock, MapPin, Image as ImageIcon, ArrowLeft, Star } from "lucide-react";
import Link from "next/link";
import Markdown from "@/components/ui/Markdown";

export default function EventDetails({ initial }: { initial: Event }) {
    const [event, setEvent] = useState<Event | null>(initial);
    const [gallery, setGallery] = useState<GalleryImage[]>([]);
    const [galleryLoading, setGalleryLoading] = useState(true);
    const [galleryFailed, setGalleryFailed] = useState(false);
    const [offline, setOffline] = useState(false);

    useEffect(() => {
        const stop = subscribeToEvent(initial.id, updated => {
            setEvent(updated ? effectiveEvent(updated) : null);
            setOffline(false);
        }, error => {
            if (error.code === 'permission-denied' || error.code === 'unauthenticated') setEvent(null);
            else setOffline(true);
        });
        const stopGallery = subscribeToEventGallery(initial.id, items => {
            setGallery(items);
            setGalleryLoading(false);
        }, () => {
            setGallery([]);
            setGalleryFailed(true);
            setGalleryLoading(false);
        });
        return () => { stop(); stopGallery(); };
    }, [initial.id]);

    if (!event) return (
        <div className="about-page">
            <div className="about-shell">
                <div className="about-empty">
                    <p className="about-empty-title">Event not found</p>
                    <p className="about-empty-copy">This event may have been removed or the link is incorrect.</p>
                    <Link href="/events" className="contact-secondary-btn mt-4 w-fit">Browse all events</Link>
                </div>
            </div>
        </div>
    );

    return (
        <div className="about-page">
            <div className="about-shell">
                <Link href="/events" className="inline-flex min-h-11 items-center gap-2 text-[var(--color-text-muted)] hover:text-[var(--color-text)] transition-colors text-sm font-[family-name:var(--font-favorit-mono)] uppercase tracking-[.08em]">
                    <ArrowLeft size={16} aria-hidden="true" /> Back to events
                </Link>

                {offline && <p role="status" className="mt-4 text-sm text-[var(--color-warning)]">Live updates are unavailable. Reload to retry.</p>}

                <div className="event-detail-hero">
                    <div className="event-detail-media">
                        <Image
                            src={event.image || "/images/banner.png"}
                            alt={event.title}
                            fill
                            sizes="min(calc(100vw - 2rem), 1280px)"
                            priority
                            className="object-cover"
                        />
                        <div className="event-shade absolute inset-0" />
                    </div>
                    <div className="event-detail-hero-body">
                        <p className="eyebrow !text-left">Event / {EVENT_LABELS[eventTypeOf(event.eventType)]}</p>
                        <h1 className="event-detail-title">{event.title}</h1>
                        <div className="event-detail-meta">
                            <span className="event-detail-meta-item"><Calendar size={15} aria-hidden="true" />{event.date || 'Date TBD'}</span>
                            <span className="event-detail-meta-item"><Clock size={15} aria-hidden="true" />{event.time || 'Time TBD'}</span>
                            <span className="event-detail-meta-item"><MapPin size={15} aria-hidden="true" />{event.venue || 'Venue TBD'}</span>
                        </div>
                    </div>
                </div>

                <div className="event-detail-layout">
                    <div className="event-detail-main">
                        <p className="about-section-index">01 / About</p>
                        <h2 className="about-section-title mb-6">About the event</h2>
                        <div className="event-detail-prose">
                            <Markdown>{event.fullDescription || event.description}</Markdown>
                        </div>

                        {event.details && event.details.length > 0 && (
                            <div className="mt-10 pt-8 border-t border-[var(--color-border)]">
                                <p className="about-section-index">02 / Highlights</p>
                                <h3 className="text-2xl font-medium tracking-[-0.02em] text-[var(--color-text)] mb-5">Highlights</h3>
                                <ul className="space-y-4">
                                    {event.details.map((item, idx) => (
                                        <li key={idx} className="flex items-start gap-4">
                                            <span className="mt-2 w-1.5 h-1.5 bg-[var(--color-accent)] shrink-0" />
                                            <div className="min-w-0 text-[var(--color-text-secondary)]">
                                                <Markdown className="text-base">{item}</Markdown>
                                            </div>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}
                    </div>

                    <aside className="event-detail-aside">
                        <EventActions event={event}/>
                        <Link className="contact-secondary-btn justify-between w-full" href={`/events?event=${encodeURIComponent(event.id)}`}>
                            <span>Registration &amp; attendance</span>
                            <ArrowLeft size={15} className="rotate-180" aria-hidden="true" />
                        </Link>

                        {event.status === 'past' && event.avgRating != null && event.avgRating > 0 && (
                            <div className="border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
                                <p className="about-section-index">Community rating</p>
                                <div className="flex items-center gap-2 mb-3">
                                    {[1, 2, 3, 4, 5].map((star) => (
                                        <Star
                                            key={star}
                                            size={18}
                                            className={star <= Math.round(event.avgRating!) ? 'text-[var(--color-warning)]' : 'text-[var(--color-text-muted)]'}
                                            fill={star <= Math.round(event.avgRating!) ? 'currentColor' : 'none'}
                                        />
                                    ))}
                                </div>
                                <p className="text-[var(--color-text)] font-medium text-2xl">{event.avgRating.toFixed(1)} <span className="text-[var(--color-text-muted)] text-sm font-normal">/ 5.0</span></p>
                                <p className="text-[var(--color-text-muted)] text-sm mt-2 font-[family-name:var(--font-favorit-mono)]">{event.feedbackCount || 0} {event.feedbackCount === 1 ? 'review' : 'reviews'}</p>
                            </div>
                        )}
                    </aside>
                </div>

                {gallery.length > 0 && (
                    <div className="border-t border-[var(--color-border)] pt-10 mt-10">
                        <div className="about-section-head">
                            <div>
                                <p className="about-section-index">03 / Gallery</p>
                                <h2 className="about-section-title">Event gallery</h2>
                            </div>
                        </div>
                        <EventGallery items={gallery} />
                    </div>
                )}

                {galleryLoading && <p role="status" className="text-center text-[var(--color-text-muted)] py-10">Loading gallery…</p>}
                {galleryFailed && <p role="status" className="text-center text-[var(--color-warning)] py-10">Gallery unavailable. Reload to retry.</p>}
                {!galleryLoading && !galleryFailed && gallery.length === 0 && (
                    <div className="border-t border-[var(--color-border)] pt-10 mt-10">
                        <p className="text-[var(--color-text-muted)]">No photos or videos uploaded for this event yet.</p>
                    </div>
                )}
            </div>
        </div>
    );
}
