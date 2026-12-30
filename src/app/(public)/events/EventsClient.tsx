"use client";
import { EVENT_TYPES, EVENT_LABELS, eventTypeOf } from '@/lib/eventTypes';

import { useState, useEffect, useCallback, useMemo, useId, useRef, type ReactNode } from "react";
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from "motion/react";
import Link from "next/link";
import dynamic from "next/dynamic";
import Modal from "@/components/ui/Modal";
import Select from "@/components/ui/Select";
import Image from "@/components/ui/DeliveryImage";
import { ArrowUpRight, Calendar, Clock, MapPin, ExternalLink, X, Check, AlertCircle, Loader2, MessageSquare, CheckCircle, Star, Users, Search, Trash2 } from "lucide-react";
import { Event } from "@/types";
import { useAuth } from "@/lib/auth";
import { useRouter } from "next/navigation";
import { subscribeToEvents, registerForEvent, checkRegistrationStatus, getUserProfile, unregisterFromEvent } from "@/lib/api";
import { rememberEventRegistration } from "@/lib/eventRegistrationReturn";
import EventActions from '@/components/public/EventActions';
import { effectiveEvent, subscribeToEvent } from '@/services/events';
import { useToast } from "@/components/ui/Toast";

const Markdown = dynamic(() => import("@/components/ui/Markdown"));
const CheckInModal = dynamic(() => import("@/components/public/CheckInModal"));
const FeedbackModal = dynamic(() => import("@/components/public/FeedbackModal"));
const TeamRegistrationModal = dynamic(() => import("@/components/public/TeamRegistrationModal"));

const ease = [0.2, 0.78, 0.24, 1] as const;
const statusLabels = { ongoing: 'Live', upcoming: 'Upcoming', past: 'Past' };

function EventCard({ event, onOpen }: { event: Event; onOpen: () => void }) {
    const present = useIsPresent();
    const reduce = useReducedMotion();
    const type = EVENT_LABELS[eventTypeOf(event.eventType)];
    const cardId = useId();
    const status = statusLabels[event.status];
    const date = event.date || 'Date TBD';
    return (
        <button
            type="button"
            inert={!present}
            aria-haspopup="dialog"
            aria-label={`View details of ${event.title} · ${type}`}
            aria-describedby={`${cardId}-date ${cardId}-status ${cardId}-registration`}
            onClick={onOpen}
            onPointerMove={reduce ? undefined : e => {
                if (e.pointerType === 'touch') return;
                const rect = e.currentTarget.getBoundingClientRect();
                e.currentTarget.style.setProperty('--light-x', `${100 * (e.clientX - rect.left) / rect.width}%`);
                e.currentTarget.style.setProperty('--light-y', `${100 * (e.clientY - rect.top) / rect.height}%`);
            }}
            className="event-card showcase-light relative flex flex-col h-full w-full overflow-hidden text-left"
        >
            <span className="event-art relative w-full overflow-hidden shrink-0">
                <Image
                    src={event.image || '/images/banner.png'}
                    alt=""
                    fill
                    sizes="(max-width: 767px) calc(100vw - 32px), (max-width: 1023px) calc((100vw - 64px) / 2), (max-width: 1312px) calc((100vw - 96px) / 3), 406px"
                    className="object-cover"
                />
                <span className="event-shade absolute inset-0" />
                <span className="type-chip absolute top-3 left-3">{type}</span>
                <span id={`${cardId}-status`} className="event-phase absolute top-3 right-3" data-status={event.status}>{status}</span>
                <span className="event-date absolute bottom-0 inset-x-5 flex items-center gap-2 text-sm">
                    <Calendar size={15} aria-hidden="true" className="shrink-0" />
                    <span id={`${cardId}-date`} className="line-clamp-2">{date}</span>
                </span>
            </span>
            <span className="flex flex-col grow p-5 pt-3 w-full">
                <strong className="event-name line-clamp-2">{event.title}</strong>
                <span className="event-summary line-clamp-3">{event.description}</span>
                <span className="event-footer flex items-center justify-between gap-2 text-sm mt-auto">
                    <span id={`${cardId}-registration`}>Registration {event.registrationStatus}</span>
                    <span className="inline-flex items-center gap-1 font-semibold">Details <ArrowUpRight size={17} aria-hidden="true" /></span>
                </span>
            </span>
        </button>
    );
}

function EventPanel({ children, className }: { children: ReactNode; className: string }) {
    const reduce = useReducedMotion();
    const present = useIsPresent();
    return (
        <motion.div
            inert={!present}
            className={`showcase-panel event-panel relative w-full ${className}`}
            initial={reduce ? false : { opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduce ? undefined : { opacity: 0, y: 8, transition: { duration: 0.14 } }}
            transition={{ duration: reduce ? 0 : 0.28, ease }}
        >
            {children}
        </motion.div>
    );
}

export default function EventsClient({ events: initialEvents, registrationPath }: { events: Event[]; registrationPath?: string }) {
    const reduce = useReducedMotion();
    const filterId = useId();
    const search = useRef<HTMLInputElement>(null);
    const clearSearch = () => {
        setQuery("");
        search.current?.focus();
    };
    const { user } = useAuth();
    const router = useRouter();
    const toast = useToast();

    const [source, setEvents] = useState<Event[]>(initialEvents);
    const [events, setVisible] = useState<Event[]>(initialEvents);
    const [typeFilter,setTypeFilter] = useState('all');
    const [sort,setSort] = useState('featured');
    useEffect(() => {
        const tick = () => setVisible(source.map(effectiveEvent));
        tick();
        const timer = window.setInterval(tick,30000);
        return () => window.clearInterval(timer);
    },[source]);
    useEffect(() => {
        const id = new URLSearchParams(window.location.search).get('event');
        if (!id) return;
        const match = source.find(e => e.id === id);
        if (match) { setSelectedEvent(effectiveEvent(match)); window.history.replaceState(null,'','/events'); }
    },[source]);
    const [selectedEvent, setSelectedEvent] = useState<Event | null>(() => registrationPath ? initialEvents[0] ?? null : null);
    const dedicatedId = registrationPath ? initialEvents[0]?.id : undefined;
    const [filter, setFilter] = useState<"all" | "upcoming" | "ongoing" | "past">("all");
    const [query, setQuery] = useState("");

    // Real-time Subscription
    useEffect(() => {
        if (dedicatedId) return subscribeToEvent(dedicatedId, event => setEvents(event ? [event] : []));
        const unsubscribe = subscribeToEvents((updatedEvents) => {
            setEvents(updatedEvents);
        });
        return () => unsubscribe();
    }, [dedicatedId]);

    // Registration State
    const [registering, setRegistering] = useState(false);
    const [registration, setRegistration] = useState<any | null>(null); // Stores full registration object
    const [registrationError, setRegistrationError] = useState("");
    const [checkingStatus, setCheckingStatus] = useState(false);
    const [unregistering, setUnregistering] = useState(false);
    const [confirmUnregister, setConfirmUnregister] = useState(false);

    const [showCheckIn, setShowCheckIn] = useState(false);
    const [showFeedback, setShowFeedback] = useState(false);

    // Live events first, then upcoming (soonest first), then past (most recent first).
    // Dates are free text from the admin form (e.g. "August 27, 2026"); unparseable ones sort last.
    const q = query.trim().toLowerCase();
    const filteredEvents = useMemo(() => {
        const STATUS_ORDER = { ongoing: 0, upcoming: 1, past: 2 };
        const time = (date: string) => Date.parse(date) || Infinity;
        return events

        .filter((event) => {
            if (typeFilter !== 'all' && eventTypeOf(event.eventType) !== typeFilter) return false;
            if (filter === "all") return true;

            return event.status === filter;
        })
        .filter((event) => !q
            || EVENT_LABELS[eventTypeOf(event.eventType)].toLowerCase().includes(q)
            || event.title.toLowerCase().includes(q)
            || (event.description || "").toLowerCase().includes(q)
            || (event.venue || "").toLowerCase().includes(q))
        .sort((a, b) => sort === 'title' ? a.title.localeCompare(b.title) : sort === 'earliest' ? time(a.date)-time(b.date) : sort === 'latest' ? time(b.date)-time(a.date) : STATUS_ORDER[a.status] - STATUS_ORDER[b.status]
            || (a.status === "past" ? time(b.date) - time(a.date) : time(a.date) - time(b.date)));
    }, [events, filter, q, sort, typeFilter]);

    const selectedEventId = selectedEvent?.id;
    const [teamEditor, setTeamEditor] = useState<{ eventId: string; profile: NonNullable<Awaited<ReturnType<typeof getUserProfile>>> } | null>(null);
    const [statusFailed, setStatusFailed] = useState(false);
    const [refresh, setRefresh] = useState(0);
    const checkStatus = useCallback(() => setRefresh(n => n + 1), []);
    const uid = user?.uid;
    const currentUserProfile = teamEditor && teamEditor.eventId === selectedEventId && teamEditor.profile.uid === uid ? teamEditor.profile : null;
    const showTeamModal = Boolean(currentUserProfile);

    // Keep the live event, but never carry actions or team data into another dialog.
    useEffect(() => {
        setSelectedEvent(current => current ? events.find(e => e.id === current.id) ?? null : null);
    }, [events]);
    useEffect(() => {
        setRegistration(null);
        setRegistrationError("");
        setConfirmUnregister(false);
        setTeamEditor(current => current && current.eventId === selectedEventId && current.profile.uid === uid ? current : null);
        setShowCheckIn(false);
        setShowFeedback(false);
    }, [selectedEventId, uid]);
    useEffect(() => {
        let active = true;
        setStatusFailed(false);
        setCheckingStatus(Boolean(selectedEventId && uid));
        if (selectedEventId && uid) {
            checkRegistrationStatus(selectedEventId, uid).then(reg => {
                if (active) setRegistration(reg);
            }).catch(() => {
                if (active) setStatusFailed(true);
            }).finally(() => {
                if (active) setCheckingStatus(false);
            });
        }
        return () => { active = false; };
    }, [selectedEventId, uid, refresh]);

    const handleRegisterClick = async () => {
        if (!user) {
            router.push(registrationPath ? `/auth/login?redirect=${encodeURIComponent(registrationPath)}` : `/auth/login?redirect=/events&event=${encodeURIComponent(selectedEventId ?? "")}`);
            return;
        }

        if (!selectedEvent) return;

        setRegistering(true);
        // Fetch Profile First
        try {
            const userProfile = await getUserProfile(user.uid);
            if (!userProfile || !userProfile.class) {
                toast.info("Complete your profile before registering.");
                rememberEventRegistration(selectedEvent.id, registrationPath);
                router.push("/profile?onboarding=true");
                setRegistering(false);
                return;
            }
            // Check if Team Event
            if ((selectedEvent.maxTeamSize || 1) > 1) {
                setTeamEditor({ eventId: selectedEvent.id, profile: userProfile });
                setRegistering(false); // Stop "loading" spinning on button, modal handles its own loading
            } else {
                // Individual Registration
                await handleDirectRegistration(userProfile);
            }
        } catch (e: any) {
            console.error(e);
            setRegistrationError("Failed to fetch profile.");
            setRegistering(false);
        }
    };

    const handleDirectRegistration = async (userProfile: any) => {
        if (!selectedEvent || !user) return;
        try {
            await registerForEvent(selectedEvent.id);
            checkStatus();
        } catch (e: any) {
            setRegistrationError(e.message || "Failed to register.");
        } finally {
            setRegistering(false);
        }
    }

    const handleTeamRegistration = async (teamName: string) => {
        if (!selectedEvent || !user) return;
        await registerForEvent(selectedEvent.id, teamName);
        checkStatus();
        // Don't close modal here, let the user close it after inviting members
    };

    const handleViewTeam = async () => {
        if (!user || !selectedEvent) return;
        try {
            const userProfile = await getUserProfile(user.uid);
            if (userProfile) {
                setTeamEditor({ eventId: selectedEvent.id, profile: userProfile });
            }
        } catch (e) {
            console.error(e);
        }
    };

    const handleUnregister = async () => {
        if (!user || !selectedEvent) return;
        setUnregistering(true);
        try {
            await unregisterFromEvent(selectedEvent.id);
            setConfirmUnregister(false);
            checkStatus();
            toast.success("You have unregistered from the event.");
        } catch (e: any) {
            setRegistrationError(e.message || "Failed to unregister.");
        } finally {
            setUnregistering(false);
        }
    };

    // Helper to render the correct action button
    const renderActionButton = () => {
        if (!selectedEvent) return null;
        if (checkingStatus) {
            return (
                <button disabled className="px-8 py-3 bg-[var(--color-surface)] text-[var(--color-text)] font-bold flex items-center justify-center">
                    <Loader2 className="animate-spin mr-2" size={20} /> Checking Status...
                </button>
            );
        }

        if (statusFailed) return (
            <div role="alert" className="text-center text-sm text-slate-200">
                <p>Could not confirm your registration.</p>
                <button type="button" onClick={checkStatus} className="btn btn-secondary mt-3">Try again</button>
            </div>
        );

        // Helper to determine if current user attended
        const isAttended = user && registration && (
            registration.status === 'attended' ||
            (registration.attendance && registration.attendance[user.uid])
        );

        // Check Feedback Submission status (Refined for Teams)
        const isFeedbackSubmitted = user && registration && (
            (registration.feedbackMap && registration.feedbackMap[user.uid]) ||
            (!registration.feedbackMap && registration.feedbackSubmitted) // older registrations without feedbackMap
        );

        // 1. Check Feedback Phase (Prioritized if Active)
        if (selectedEvent.isFeedbackOpen || selectedEvent.feedbackStatus === 'active') {
            // Only ATTENDED students can give feedback
            if (isAttended && !isFeedbackSubmitted) {
                return (
                    <button
                        onClick={() => setShowFeedback(true)}
                        className="px-8 py-3 bg-yellow-500 hover:bg-yellow-400 text-black font-bold shadow-lg shadow-yellow-500/20 transition-all flex items-center justify-center gap-2"
                    >
                        <MessageSquare size={20} /> Give Feedback
                    </button>
                );
            } else if (isFeedbackSubmitted) {
                return (
                    <Link
                        href={`/events/${selectedEvent.id}`}
                        className="px-8 py-3 bg-[var(--color-surface-hover)] hover:bg-[var(--color-surface-hover)] border border-[var(--color-border)] text-[var(--color-text)] font-bold transition-all flex items-center justify-center gap-2"
                    >
                        View Event Gallery & Report <ExternalLink size={18} />
                    </Link>
                );
            }
        }

        // 2. Check Attendance Phase (Prioritized if Code is Active)
        // Starting an event does not open attendance; an admin starts it separately from the Forms page.
        const isAttendanceActive = selectedEvent.attendanceStatus === 'active';

        if (isAttendanceActive && registration && registration.approvalStatus !== 'pending') {
            if (isAttended && user && registration.attendanceSession?.[user.uid] === selectedEvent.attendanceSessionId) {
                return (
                    <button disabled className="px-8 py-3 bg-green-500/20 text-green-400 border border-green-500/30 font-bold flex items-center justify-center gap-2 cursor-default">
                        <Check size={20} /> Checked In
                    </button>
                );
            } else if (registration.status === 'registered' || registration.status === 'attended') {
                // But if local logic fails, this catches it.
                return (
                    <button
                        onClick={() => setShowCheckIn(true)}
                        className="px-8 py-3 bg-purple-600 hover:bg-purple-500 text-[var(--color-text)] font-bold shadow-lg shadow-purple-500/20 transition-all flex items-center justify-center gap-2"
                    >
                        <CheckCircle size={20} /> Check In Now
                    </button>
                );
            }
        }

        // 3. Registration Phase (Already Registered)
        if (registration) {
            const label = registration.status === 'waitlisted' ? 'Waitlisted' : registration.approvalStatus === 'pending' ? 'Awaiting organizer approval' : isAttended ? 'Checked in' : 'Registration confirmed';
            if (registration.status === 'forming') {
                return (
                    <div className="flex flex-col gap-2 items-center w-full sm:w-auto">
                        <button
                            onClick={handleRegisterClick} // Re-uses profile fetch logic to open modal
                            className="px-8 py-3 bg-[var(--color-accent)] hover:bg-[var(--color-accent-hover)] text-[var(--color-accent-ink)] font-bold shadow-lg shadow-blue-500/20 transition-all flex items-center justify-center gap-2"
                        >
                            <Users size={20} /> Manage Team (Forming)
                        </button>
                        <span className="text-xs text-yellow-400 font-medium">
                            Waiting for members to accept invites
                        </span>
                    </div>
                );
            }

            // Check for Team Details (applies to 'registered' and 'attended')
            if (registration.teamName) {
                return (
                    <div className="flex flex-col gap-2 items-center w-full sm:w-auto">
                        <button
                            onClick={handleViewTeam}
                            className="px-8 py-3 bg-[var(--color-surface-hover)] hover:bg-[var(--color-surface-hover)] text-[var(--color-text)] border border-[var(--color-border)] font-bold transition-all flex items-center justify-center gap-2"
                        >
                            <Users size={20} /> View Team
                        </button>
                        <span className="text-xs text-green-400 font-medium flex items-center gap-1">
                            <Check size={12} /> {label}
                        </span>
                    </div>
                );
            }

            // Default fallback for Individual or Team-without-name (unlikely)
            return (
                <div className="flex flex-col gap-2 items-center w-full sm:w-auto">
                    <button
                        onClick={() => { setRegistrationError(""); setConfirmUnregister(true); }}
                        disabled={unregistering || selectedEvent.registrationStatus !== "open" || !!isAttended}
                        className="px-8 py-3 bg-red-500/10 text-red-400 border border-red-500/20 font-bold flex items-center justify-center gap-2 hover:bg-red-500/20 transition-colors"
                    >
                        <Trash2 size={20} /> Unregister
                    </button>
                    <span className="text-xs text-green-400 font-medium flex items-center gap-1">
                        <Check size={12} /> {label}
                    </span>
                </div>
            );
        }

        // 4. Not Registered - Check Open Status (Prioritized over Past Status)

        if (selectedEvent.registrationStatus === 'open') {
            return (
                <div className="flex flex-col gap-2 w-full sm:w-auto">
                    <button
                        onClick={handleRegisterClick}
                        disabled={registering}
                        className="px-8 py-3 bg-[var(--color-accent)] hover:bg-[var(--color-accent-hover)] text-[var(--color-accent-ink)] font-bold shadow-lg shadow-blue-500/20 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                        {registering ? <Loader2 className="animate-spin" size={20} /> : user ? "Register Now" : "Sign in to register"}
                    </button>
                    {registrationError && (
                        <p className="text-red-400 text-sm flex items-center gap-2">
                            <AlertCircle size={16} /> {registrationError}
                        </p>
                    )}
                </div>
            );
        }

        // 5. Past event: only for 'past' status, not 'ongoing'
        if (selectedEvent.status === 'past') {
            return (
                <Link
                    href={`/events/${selectedEvent?.id}`}
                    className="px-8 py-3 bg-[var(--color-surface-hover)] hover:bg-[var(--color-surface-hover)] border border-[var(--color-border)] text-[var(--color-text)] font-bold transition-all flex items-center justify-center gap-2"
                >
                    View Event Gallery & Report <ExternalLink size={18} />
                </Link>
            );
        }

        // 6. Closed / Upcoming
        if (selectedEvent.registrationStatus === 'closed') {
            return (
                <button disabled className="px-8 py-3 bg-transparent text-[var(--color-danger)] border border-[var(--color-danger)]/30 font-bold flex items-center justify-center gap-2 cursor-not-allowed">
                    <X size={20} /> Registrations Closed
                </button>
            );
        } else {
            // Upcoming
            return (
                <button disabled className="px-8 py-3 bg-[var(--color-surface)] text-[var(--color-text-muted)] border border-[var(--color-border)] font-bold flex items-center justify-center gap-2 cursor-not-allowed">
                    <Clock size={20} /> Upcoming
                </button>
            );
        }
    };

    return (
        <div className="about-page">
            <div className="about-shell">
                <div className="pt-8">
                {registrationPath ? <header className="about-header space-y-4">
                    <Link href={registrationPath.slice(0, -9)}>← Edition information</Link>
                    <p className="eyebrow !text-left">Hackopoly · Team entry</p>
                    <h1 className="about-title">{initialEvents[0]?.title ?? 'Hackopoly'} registration</h1>
                    <p className="about-lead">Sign in with your verified student account. Create a team and invite your teammates, or ask your captain to send you an invitation.</p>
                    {selectedEvent ? <section aria-label="Registration status" className="grid gap-3 max-w-2xl">
                        <EventActions event={selectedEvent} />
                        {registration?.participantUpdate && <p className="whitespace-pre-wrap">Organiser update: {registration.participantUpdate}</p>}
                        {!showTeamModal && <div className="flex flex-wrap items-center gap-3">{renderActionButton()}</div>}
                        <Link href={`${registrationPath.slice(0, -9)}/dashboard`}>Go to team dashboard →</Link>
                    </section> : <p>Registration is unavailable.</p>}
                </header> : <><header className="about-header">
                    <p className="eyebrow !text-left">Events / 01</p>
                    <div className="about-header-grid">
                        <h1 className="about-title">Events &amp; workshops</h1>
                        <p className="about-lead">Hands-on sessions, tech talks, and hackathons.</p>
                    </div>
                </header>
            {/* Filters */}
            <div className="event-tools">
                <Select
                    aria-label="Event type"
                    className="w-full sm:w-auto sm:min-w-44"
                    value={typeFilter}
                    onChange={value => setTypeFilter(value)}
                    options={[{ value: "all", label: "All types" }, ...EVENT_TYPES.map(type => ({ value: type, label: EVENT_LABELS[type] }))]}
                />
                <Select
                    aria-label="Sort events"
                    className="w-full sm:w-auto sm:min-w-44"
                    value={sort}
                    onChange={value => setSort(value)}
                    options={[{ value: "featured", label: "Live first" }, { value: "earliest", label: "Earliest" }, { value: "latest", label: "Latest" }, { value: "title", label: "Title A–Z" }]}
                />
                <div role="group" aria-label="Filter events" className="flex flex-wrap justify-center gap-2">
                    {(["all", "upcoming", "ongoing", "past"] as const).map((f) => (
                        <button
                            key={f}
                            aria-pressed={filter === f}
                            onClick={() => setFilter(f)}
                            type="button"
                            className="event-filter relative min-h-11 px-4 py-2 text-sm font-medium capitalize"
                        >
                            {filter === f && (
                                <motion.span
                                    aria-hidden="true"
                                    className="event-filter-light absolute inset-0"
                                    layoutId={reduce ? undefined : filterId}
                                    transition={{ duration: reduce ? 0 : 0.32, ease }}
                                />
                            )}
                            <span className="relative">{f}</span>
                        </button>
                    ))}
                </div>
                <div className="relative w-full sm:w-auto flex-1 max-w-xs">
                    <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)] pointer-events-none" aria-hidden="true" />
                    <input
                        ref={search}
                        type="search"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Search events…"
                        aria-label="Search events"
                        className="w-full bg-transparent border border-[var(--color-border)] pl-10 pr-10 py-2.5 text-sm text-[var(--color-text)] placeholder:text-[var(--color-text-muted)] focus:outline-none focus:border-[var(--color-accent)] transition-colors"
                    />
                    {query && (
                        <button
                            onClick={clearSearch}
                            aria-label="Clear search"
                            className="absolute right-1 top-1/2 -translate-y-1/2 p-2 text-[var(--color-text-muted)] hover:text-[var(--color-text)] hover:bg-[var(--color-surface-hover)] transition-colors"
                        >
                            <X size={14} />
                        </button>
                    )}
                </div>
            </div>
            <p className="event-count text-center text-sm" role="status" aria-atomic="true">
                {filteredEvents.length} {filteredEvents.length === 1 ? "event" : "events"} found
            </p>

            <div className="event-grid relative grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 max-w-7xl mx-auto">
                <AnimatePresence initial={false} mode="popLayout">
                    {filteredEvents.map((event, index) => (
                        <motion.div
                            key={event.id}
                            className="min-w-0"
                            layout={reduce ? false : 'position'}
                            layoutDependency={filteredEvents}
                            initial={reduce ? false : { opacity: 0, y: 12 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={reduce ? undefined : { opacity: 0, transition: { duration: 0.12 } }}
                            transition={reduce ? { duration: 0 } : {
                                duration: 0.28, ease, delay: Math.min(index, 4) * 0.035,
                                layout: { duration: 0.34, ease },
                            }}
                        >
                            <EventCard event={event} onOpen={() => { setRegistrationError(""); setSelectedEvent(event); }} />
                        </motion.div>
                    ))}
                </AnimatePresence>
            </div>

            {filteredEvents.length === 0 && (
                <div className="events-empty">
                    <p className="events-empty-index">00 / No results</p>
                    <h2 className="events-empty-title">{query ? "Nothing matches that search." : "No events in this view."}</h2>
                    <p className="events-empty-copy">
                        {query ? `No events match “${query}”. Try a different keyword or clear the search.` : "Try another filter, or check back when new sessions are published."}
                    </p>
                    {query && (
                        <button onClick={clearSearch} className="contact-secondary-btn mt-6">
                            Clear search
                        </button>
                    )}
                </div>
            )}

            </>}
            <AnimatePresence>
                {selectedEvent && !registrationPath && (
                    <Modal key={selectedEvent.id} labelledBy="event-modal-title" onDismiss={() => setSelectedEvent(null)}>
                        <EventPanel className="max-w-3xl">
                            {/* Close Button */}
                            <button
                                onClick={() => setSelectedEvent(null)}
                                data-initial-focus
                                aria-label="Close event details"
                                className="absolute top-3 right-3 p-3 border border-[var(--color-border)] bg-[var(--color-bg)]/90 text-[var(--color-text)] hover:bg-[var(--color-surface-hover)] transition-colors z-10"
                            >
                                <X size={20} />
                            </button>

                            {/* Modal Image */}
                            <div className="relative flex min-h-56 w-full items-end overflow-hidden pt-16 sm:min-h-64">
                                <Image
                                    src={selectedEvent.image || "/images/banner.png"}
                                    alt={selectedEvent.title}
                                    fill
                                    sizes="min(calc(100vw - 32px), 768px)"
                                    className="object-cover"
                                />
                                <div className="absolute inset-0 event-panel-shade" />

                                <div className="relative w-full p-5 sm:p-8">
                                    <span className="type-chip mb-3 inline-flex">{EVENT_LABELS[eventTypeOf(selectedEvent.eventType)]}</span>
                                    <h2 id="event-modal-title" className="text-2xl sm:text-4xl font-medium tracking-[-0.03em] text-[var(--color-text)] mb-4">{selectedEvent.title}</h2>
                                    <div className="flex flex-wrap gap-2 text-[var(--color-text-secondary)]">
                                        <span className="flex items-center gap-2 border border-[var(--color-border)] bg-[var(--color-bg)]/70 px-3 py-1.5 text-sm">
                                            <Calendar size={15} className="text-[var(--color-accent-hover)]" aria-hidden="true" />
                                            {selectedEvent.date || 'Date TBD'}
                                        </span>
                                        <span className="flex items-center gap-2 border border-[var(--color-border)] bg-[var(--color-bg)]/70 px-3 py-1.5 text-sm">
                                            <Clock size={15} className="text-[var(--color-text-muted)]" aria-hidden="true" />
                                            {selectedEvent.time || 'Time TBD'}
                                        </span>
                                        <span className="flex items-center gap-2 border border-[var(--color-border)] bg-[var(--color-bg)]/70 px-3 py-1.5 text-sm">
                                            <MapPin size={15} className="text-[var(--color-text-muted)]" aria-hidden="true" />
                                            {selectedEvent.venue || 'Venue TBD'}
                                        </span>
                                    </div>
                                </div>
                            </div>

                            {/* Modal Content */}
                            <div className="p-5 sm:p-8">
                                {/* Rating display for past events */}
                                {selectedEvent.status === 'past' && selectedEvent.avgRating != null && selectedEvent.avgRating > 0 && (
                                    <div className="flex items-center gap-3 mb-6 bg-yellow-500/10 border border-yellow-500/20 px-4 py-3">
                                        <div className="flex items-center gap-1">
                                            {[1, 2, 3, 4, 5].map((star) => (
                                                <Star
                                                    key={star}
                                                    size={18}
                                                    className={star <= Math.round(selectedEvent.avgRating!) ? 'text-yellow-400' : 'text-gray-600'}
                                                    fill={star <= Math.round(selectedEvent.avgRating!) ? 'currentColor' : 'none'}
                                                />
                                            ))}
                                        </div>
                                        <span className="text-yellow-400 font-bold text-sm">{selectedEvent.avgRating.toFixed(1)}</span>
                                        <span className="text-[var(--color-text-muted)] text-sm">({selectedEvent.feedbackCount || 0} {selectedEvent.feedbackCount === 1 ? 'review' : 'reviews'})</span>
                                    </div>
                                )}

                                <div className="max-w-none mb-8">
                                    <h3 className="text-xl font-bold text-[var(--color-text)] mb-4">About the Event</h3>
                                    {/* Shared sanitized markdown renderer (handles plain text too). */}
                                    <Markdown>{selectedEvent.fullDescription || selectedEvent.description}</Markdown>

                                    {selectedEvent.details && selectedEvent.details.length > 0 && (
                                        <>
                                            <h3 className="text-xl font-bold text-[var(--color-text)] mt-8 mb-4">What to Expect</h3>
                                            <ul className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                                {selectedEvent.details.map((detail, idx) => (
                                                    <li key={idx} className="flex items-start gap-3 text-[var(--color-text-secondary)]">
                                                        <span className="mt-1.5 w-1.5 h-1.5 bg-blue-500 shrink-0" />
                                                        {detail}
                                                    </li>
                                                ))}
                                            </ul>
                                        </>
                                    )}
                                </div>

                                <EventActions event={selectedEvent}/>
                                {registration?.participantUpdate && <p className="mb-5 bg-blue-900/30 p-4 whitespace-pre-wrap break-words">Organizer update: {registration.participantUpdate}</p>}
                                {/* Action Buttons */}
                                <div className="flex flex-col sm:flex-row sm:flex-wrap gap-4 pt-8 border-t border-[var(--color-border)]">
                                    {renderActionButton()}
                                </div>
                            </div>
                        </EventPanel>
                    </Modal>
                )}
            </AnimatePresence>

            {showCheckIn && selectedEvent && user && (
                <CheckInModal
                    eventId={selectedEvent.id}
                    onClose={() => setShowCheckIn(false)}
                    onSuccess={() => checkStatus()}
                />
            )}

            {showFeedback && selectedEvent && user && (
                <FeedbackModal
                    eventId={selectedEvent.id}
                    onClose={() => setShowFeedback(false)}
                    onSuccess={() => checkStatus()}
                />
            )}
            {showTeamModal && selectedEvent && currentUserProfile && (
                <TeamRegistrationModal
                    event={selectedEvent}
                    userProfile={currentUserProfile}
                    existingRegistration={registration}
                    inline={Boolean(registrationPath)}
                    onClose={() => setTeamEditor(null)}
                    onRegister={handleTeamRegistration}
                    onStatusChange={() => checkStatus()}
                />
            )}

            {/* Unregister confirmation dialog */}
            <AnimatePresence>
                {confirmUnregister && (
                    <Modal key="unregister" labelledBy="unregister-dialog-title" onDismiss={() => { if (!unregistering) setConfirmUnregister(false); }}>
                        <EventPanel className="max-w-md p-5 sm:p-8">
                            <h3 id="unregister-dialog-title" className="text-xl font-bold text-[var(--color-text)] mb-3">Unregister from Event?</h3>
                            <p className="text-[var(--color-text-muted)] text-sm mb-6">
                                You will be removed from this event. If there is a waitlist, the next person will be promoted.
                            </p>
                            {registrationError && <p role="alert" className="mb-4 text-sm text-red-300">{registrationError}</p>}
                            <div className="flex flex-wrap gap-3 justify-end">
                                <button
                                    onClick={() => setConfirmUnregister(false)}
                                    className="px-6 py-2 bg-[var(--color-surface-hover)] hover:bg-[var(--color-surface-hover)] text-[var(--color-text-secondary)] transition-colors"
                                >
                                    Cancel
                                </button>
                                <button
                                    onClick={handleUnregister}
                                    disabled={unregistering || selectedEvent?.registrationStatus !== "open"}
                                    className="px-6 py-2 bg-transparent border border-[var(--color-danger)] text-[var(--color-danger)] hover:bg-[var(--color-danger)]/10 transition-colors disabled:opacity-50 flex items-center gap-2"
                                >
                                    {unregistering ? <Loader2 size={18} className="animate-spin" /> : "Yes, Unregister"}
                                </button>
                            </div>
                        </EventPanel>
                    </Modal>
                )}
            </AnimatePresence>
            </div>
            </div>
        </div>
    );
}
