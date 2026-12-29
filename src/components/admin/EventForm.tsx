"use client";

import { useActionDialog } from "@/components/ui/ActionDialog";
import { EVENT_TYPES, EVENT_LABELS, eventTypeOf } from '@/lib/eventTypes';

import { useWorkspace } from "@/components/admin/Workspace";

import { useState } from "react";
import Link from "@/components/admin/Workspace";
import { useRouter } from "next/navigation";
import { createEvent, updateEvent, Event } from "@/lib/api";
import ImageUpload from "@/components/ui/ImageUpload";
import MarkdownEditor from "@/components/admin/MarkdownEditor";
import { Sparkles, Save, X, Clock } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import Select from "@/components/ui/Select";
import DatePicker from "@/components/ui/DatePicker";
import TimePicker from "@/components/ui/TimePicker";
import DateTimePicker from "@/components/ui/DateTimePicker";
import { storedDateToInput, inputDateToStored, storedTimeToInput, inputTimeToStored } from "@/lib/dateUtils";

interface EventFormProps {
    initialData?: Event;
    isEdit?: boolean;
}

export default function EventForm({ initialData, isEdit = false }: EventFormProps) {
    const ask = useActionDialog();
    const router = useRouter();
    const base = useWorkspace();
    const [loading, setLoading] = useState(false);
    const toast = useToast();
    const [dateError, setDateError] = useState("");
    const [teamSizeError, setTeamSizeError] = useState("");
    // Date/time pickers work in ISO input formats; the stored fields
    // keep the site's existing display strings (see lib/dateUtils.ts).
    const [dateInput, setDateInput] = useState<string>(() => storedDateToInput(initialData?.date || "") ?? "");
    const [timeRange, setTimeRange] = useState<{ start: string | null; end: string | null }>(
        () => storedTimeToInput(initialData?.time || "")
    );
    const [timeError, setTimeError] = useState("");
    const [formData, setFormData] = useState<Omit<Event, "id"> | Event>(
        {
            publication:initialData ? initialData.publication || 'published' : 'draft',
            publishAt:initialData?.publishAt ?? null,
            registrationOpensAt:initialData?.registrationOpensAt ?? null,
            registrationClosesAt:initialData?.registrationClosesAt ?? null,
            rules:initialData?.rules || '', eligibleClasses:initialData?.eligibleClasses || [],
            maxTeams:initialData?.maxTeams ?? null, requireApproval:!!initialData?.requireApproval,
            requireVerified:!!initialData?.requireVerified,
            eventType: eventTypeOf(initialData?.eventType),
            title: initialData?.title || "",
            date: initialData?.date || "",
            time: initialData?.time || "",
            venue: initialData?.venue || "",
            description: initialData?.description || "",
            fullDescription: initialData?.fullDescription || "",
            details: initialData?.details || [],
            image: initialData?.image || "",
            status: initialData?.status || "upcoming",
            registrationStatus: initialData?.registrationStatus || "upcoming",
            isFeedbackOpen: initialData?.isFeedbackOpen || false,
            avgRating: initialData?.avgRating || 0,
            feedbackCount: initialData?.feedbackCount || 0,
            minTeamSize: initialData?.minTeamSize || 1,
            maxTeamSize: initialData?.maxTeamSize || 1,
            maxParticipants: initialData?.maxParticipants ?? undefined,
            enableWaitlist: initialData?.enableWaitlist ?? false
        }
    );

    // Validate the whole form and surface at most the first problem inline.
    const validate = (): string => {
        if (!formData.title.trim()) return "Give the event a title.";
        if (!dateInput && formData.publication !== 'draft') return "Pick the event date.";
        if ((formData.minTeamSize ?? 1) < 1) return "Minimum team size must be at least 1.";
        if ((formData.maxTeamSize ?? 1) < (formData.minTeamSize ?? 1)) return "Maximum team size cannot be smaller than the minimum.";
        if (formData.maxParticipants !== undefined && (formData.maxParticipants as number) < (formData.maxTeamSize ?? 1)) {
            return "Maximum participants cannot be smaller than max team size.";
        }
        return "";
    };

    const handleDateChange = async (value: string) => {
        setDateInput(value);
        const stored = inputDateToStored(value);
        setFormData(prev => ({ ...prev, date: stored ?? "" }));
        setDateError("");
        if (!stored) return;
        const picked = new Date(value + "T00:00:00"); // local midnight — the chosen day, never UTC-shifted
        const now = new Date();
        now.setHours(0, 0, 0, 0);
        if (picked < now && formData.status === "upcoming") {
            // Suggest instead of silently switching; the admin keeps control.
            if (await ask({ title: "Change event status", description: "This date is in the past. Switch status to 'Past'?", action: "Switch to Past" }) !== null) {
                setFormData(prev => ({ ...prev, status: "past" }));
            }
        } else if (picked > now && formData.status === "past") {
            setFormData(prev => ({ ...prev, status: "upcoming" }));
        }
    };

    const handleTimeChange = (which: "start" | "end", value: string) => {
        const next = { ...timeRange, [which]: value || null };
        setTimeRange(next);
        setFormData(prev => ({ ...prev, time: inputTimeToStored(next.start, next.end) }));
        // Valid range check only when both bounds exist ("HH:MM" strings compare chronologically).
        if (next.start && next.end && next.start >= next.end) {
            setTimeError("End time must be after the start time.");
        } else {
            setTimeError("");
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const problem = validate();
        if (problem || timeError) {
            setDateError(problem.includes("date") ? problem : "");
            setTeamSizeError(problem.includes("team size") ? problem : "");
            toast.warning(timeError || problem);
            return;
        }
        setLoading(true);

        try {
            if (isEdit && initialData?.id) {
                await updateEvent(initialData.id, formData);
            } else {
                await createEvent(formData);
            }
            router.push(`${base}/events`);
            router.refresh();
        } catch (error) {
            console.error("Failed to save event", error);
            toast.error(error instanceof Error ? error.message : 'Unable to save.');
            setLoading(false);
        }
    };

    return (
        <form onSubmit={handleSubmit} className="space-y-6 bg-white/5 p-6 md:p-8 rounded-xl border border-white/10">

            {/* Smart Feature Banner */}
            {!isEdit && (
                <div className="bg-blue-500/10 border border-blue-500/20 p-3 rounded-lg flex items-center gap-2 text-sm text-blue-300">
                    <Sparkles size={16} />
                    <span>Pro tip: entering a past date offers to switch the status to Past automatically.</span>
                </div>
            )}

            <div className="bg-white/5 p-4 rounded-lg border border-white/10">
                <ImageUpload
                    path="event-images"
                    currentImage={formData.image}
                    onUpload={(url) => setFormData(prev => ({ ...prev, image: url }))}
                />
            </div>

            <div>
                <label htmlFor="event-type" className="block text-sm font-bold text-gray-300 mb-2">Event type</label>
                <Select
                    id="event-type"
                    name="eventType"
                    value={eventTypeOf(formData.eventType)}
                    options={EVENT_TYPES.map(type => ({ value: type, label: EVENT_LABELS[type] }))}
                    onChange={value => setFormData({ ...formData, eventType: eventTypeOf(value) })}
                />
            </div>

            <div>
                <label htmlFor="event-title" className="block text-sm font-bold text-gray-400 mb-2">Event Title <span aria-hidden="true" className="text-blue-400">*</span></label>
                <input
                    id="event-title"
                    type="text"
                    required
                    className="w-full bg-black/40 border border-white/10 rounded-lg p-3 text-white focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                    value={formData.title}
                    onChange={e => setFormData({ ...formData, title: e.target.value })}
                />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div>
                    <label htmlFor="event-date" className="block text-sm font-bold text-gray-400 mb-2">Date <span aria-hidden="true" className="text-blue-400">*</span></label>
                    <DatePicker
                        id="event-date"
                        required={formData.publication !== 'draft'}
                        value={dateInput}
                        onChange={value => { void handleDateChange(value); }}
                        aria-invalid={!!dateError}
                        aria-describedby={dateError ? "event-date-error" : undefined}
                    />
                    {dateError && (
                        <p id="event-date-error" role="alert" className="text-red-400 text-xs mt-1.5">{dateError}</p>
                    )}
                </div>
                <div>
                    <label htmlFor="event-status" className="block text-sm font-bold text-gray-400 mb-2">Status</label>
                    <Select
                        id="event-status"
                        value={formData.status}
                        options={[
                            { value: "upcoming", label: "Upcoming" },
                            { value: "ongoing", label: "Ongoing (shown as live)" },
                            { value: "past", label: "Past" },
                        ]}
                        onChange={value => setFormData({ ...formData, status: value as Event["status"] })}
                    />
                </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div>
                    <div className="block text-sm font-bold text-gray-400 mb-2 flex items-center gap-1.5"><Clock size={13} aria-hidden="true" /> Time</div>
                    <div className="grid grid-cols-2 gap-2 sm:gap-3">
                        <div>
                            <label htmlFor="event-time-start" className="sr-only">Start time</label>
                            <TimePicker
                                id="event-time-start"
                                value={timeRange.start ?? ""}
                                onChange={value => handleTimeChange("start", value)}
                                aria-invalid={!!timeError}
                                aria-describedby={timeError ? "event-time-error" : undefined}
                            />
                            <p className="text-xs text-gray-500 mt-1">Start</p>
                        </div>
                        <div>
                            <label htmlFor="event-time-end" className="sr-only">End time</label>
                            <TimePicker
                                id="event-time-end"
                                value={timeRange.end ?? ""}
                                onChange={value => handleTimeChange("end", value)}
                                aria-invalid={!!timeError}
                                aria-describedby={timeError ? "event-time-error" : undefined}
                            />
                            <p className="text-xs text-gray-500 mt-1">End</p>
                        </div>
                    </div>
                    {timeError && (
                        <p id="event-time-error" role="alert" className="text-red-400 text-xs mt-1.5">{timeError}</p>
                    )}
                </div>
                <div>
                    <label htmlFor="event-venue" className="block text-sm font-bold text-gray-400 mb-2">Venue</label>
                    <input
                        id="event-venue"
                        type="text"
                        placeholder="e.g. Auditorium, Block A"
                        className="w-full bg-black/40 border border-white/10 rounded-lg p-3 text-white focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                        value={formData.venue}
                        onChange={e => setFormData({ ...formData, venue: e.target.value })}
                    />
                </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div>
                    <label htmlFor="event-min-team" className="block text-sm font-bold text-gray-400 mb-2">Min Team Size</label>
                    <input
                        id="event-min-team"
                        type="number"
                        min={1}
                        className="w-full bg-black/40 border border-white/10 rounded-lg p-3 text-white focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                        value={formData.minTeamSize || 1}
                        onChange={e => setFormData({ ...formData, minTeamSize: Number.parseInt(e.target.value) || 1 })}
                    />
                </div>
                <div>
                    <label htmlFor="event-max-team" className="block text-sm font-bold text-gray-400 mb-2">Max Team Size</label>
                    <input
                        id="event-max-team"
                        type="number"
                        min={1}
                        className="w-full bg-black/40 border border-white/10 rounded-lg p-3 text-white focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                        value={formData.maxTeamSize || 1}
                        onChange={e => setFormData({ ...formData, maxTeamSize: Number.parseInt(e.target.value) || 1 })}
                        aria-invalid={!!teamSizeError}
                        aria-describedby={teamSizeError ? "event-team-size-error" : undefined}
                    />
                    {teamSizeError ? (
                        <p id="event-team-size-error" role="alert" className="text-red-400 text-xs mt-1.5">{teamSizeError}</p>
                    ) : (
                        <p className="text-xs text-gray-500 mt-1">Set to 1 for individual events.</p>
                    )}
                </div>
            </div>

            <fieldset className="grid gap-4 sm:grid-cols-2 text-sm text-gray-200">
                <legend className="font-bold mb-3">Publication & registration · India time</legend>
                <div>
                    <label htmlFor="event-publication" className="mb-2 block">Visibility</label>
                    <Select
                        id="event-publication"
                        value={formData.publication ?? "draft"}
                        options={[
                            { value: "draft", label: "Private draft / unpublish" },
                            { value: "published", label: "Published" },
                            { value: "scheduled", label: "Schedule publication" },
                            { value: "archived", label: "Archived (private)" },
                        ]}
                        onChange={value => setFormData({ ...formData, publication: value as Event["publication"] })}
                    />
                </div>
                <div>
                    <label htmlFor="event-registration-status" className="mb-2 block">Registration</label>
                    <Select
                        id="event-registration-status"
                        value={formData.registrationStatus}
                        options={[
                            { value: "upcoming", label: "Upcoming · open at start below" },
                            { value: "open", label: "Open within window" },
                            { value: "closed", label: "Closed (override)" },
                        ]}
                        onChange={value => setFormData({ ...formData, registrationStatus: value as Event["registrationStatus"] })}
                    />
                </div>
                {(['publishAt','registrationOpensAt','registrationClosesAt'] as const).map(key => {
                    if (key === 'publishAt' && formData.publication !== 'scheduled') return null;
                    const stamp = formData[key];
                    const fieldId = `event-${key}`;
                    return (
                        <div key={key}>
                            <label htmlFor={fieldId} className="mb-2 block">
                                {({publishAt:'Publish at',registrationOpensAt:'Registration opens',registrationClosesAt:'Registration closes'})[key]}
                            </label>
                            <DateTimePicker
                                id={fieldId}
                                required={key === 'publishAt'}
                                value={stamp ? new Date(stamp + 330 * 60000).toISOString().slice(0, 16) : ''}
                                onChange={value => setFormData({ ...formData, [key]: value ? Date.parse(`${value}:00+05:30`) : null })}
                            />
                        </div>
                    );
                })}
                <label>Maximum teams<input type="number" min={1} placeholder="Unlimited" className="mt-2 w-full rounded-lg bg-zinc-900 p-3" value={formData.maxTeams ?? ''} onChange={e => setFormData({...formData,maxTeams:e.target.value ? Number(e.target.value) : null})}/></label>
                <label>Eligible classes (comma separated)<input className="mt-2 w-full rounded-lg bg-zinc-900 p-3" placeholder="All classes" defaultValue={formData.eligibleClasses?.join(', ')} onChange={e => setFormData({...formData,eligibleClasses:e.target.value.split(',').map(v => v.trim()).filter(Boolean)})}/></label>
                <label className="sm:col-span-2">Event rules<textarea maxLength={5000} className="mt-2 w-full rounded-lg bg-zinc-900 p-3" value={formData.rules} onChange={e => setFormData({...formData,rules:e.target.value})}/></label>
                <label><input type="checkbox" checked={formData.requireApproval} onChange={e => setFormData({...formData,requireApproval:e.target.checked})}/> Require organizer approval</label>
                <label><input type="checkbox" checked={formData.requireVerified} onChange={e => setFormData({...formData,requireVerified:e.target.checked})}/> Verified profiles only</label>
            </fieldset>
            {/* Max Participants & Waitlist */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div>
                    <label htmlFor="event-max-participants" className="block text-sm font-bold text-gray-400 mb-2">Max Participants</label>
                    <input
                        id="event-max-participants"
                        type="number"
                        min={1}
                        className="w-full bg-black/40 border border-white/10 rounded-lg p-3 text-white focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                        value={formData.maxParticipants ?? ""}
                        onChange={e => {
                            const v = e.target.value;
                            setFormData(prev => ({ ...prev, maxParticipants: v === "" ? undefined : Number.parseInt(v) || undefined }));
                        }}
                        placeholder="No limit"
                    />
                    <p className="text-xs text-gray-500 mt-1">Leave empty for unlimited. Registrations beyond this go to waitlist (if enabled).</p>
                </div>
                <div className="flex flex-col md:flex-row md:items-end gap-4 bg-black/20 p-4 rounded-xl border border-white/5">
                    <label className="flex items-center gap-2 cursor-pointer group">
                        <input
                            type="checkbox"
                            checked={formData.enableWaitlist}
                            onChange={() => setFormData(prev => ({ ...prev, enableWaitlist: !prev.enableWaitlist }))}
                            className="peer sr-only"
                        />
                        <div className={`w-5 h-5 rounded border flex items-center justify-center transition-all ${formData.enableWaitlist ? "border-blue-500 bg-blue-500/20" : "border-gray-500 group-hover:border-gray-400"}`} aria-hidden="true">
                            {formData.enableWaitlist && <div className="w-2.5 h-2.5 rounded-full bg-blue-500" />}
                        </div>
                        <span className={`text-sm transition-colors ${formData.enableWaitlist ? "text-white" : "text-gray-400 group-hover:text-gray-300"}`}>Enable Waitlist</span>
                    </label>
                    {formData.enableWaitlist && (
                        <span className="text-[10px] text-blue-400">Waitlist: registrations above Max Participants are waitlisted.</span>
                    )}
                    {!formData.enableWaitlist && (
                        <span className="text-[10px] text-gray-500">Waitlist disabled: registrations beyond Max Participants are blocked.</span>
                    )}
                </div>
            </div>

            <div>
                <label htmlFor="event-short-desc" className="block text-sm font-bold text-gray-400 mb-2">Short Description <span className="text-gray-600 font-normal" aria-hidden="true">shown on event cards</span></label>
                <input
                    id="event-short-desc"
                    type="text"
                    className="w-full bg-black/40 border border-white/10 rounded-lg p-3 text-white focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                    value={formData.description}
                    onChange={e => setFormData({ ...formData, description: e.target.value })}
                />
            </div>

            <div>
                {/* Markdown editor with Write/Preview tabs; renders publicly
                    through the shared Markdown component so preview === public. */}
                <MarkdownEditor
                    id="event-full-details"
                    label="Full Details (Markdown)"
                    value={formData.fullDescription}
                    onChange={value => setFormData({ ...formData, fullDescription: value })}
                    rows={8}
                    placeholder="# Event Agenda\n\n- Introduction\n- Keynote\n- Networking"
                />
            </div>

            <div>
                <MarkdownEditor
                    id="event-key-points"
                    label="Key Points / Agenda (One per line)"
                    value={formData.details ? formData.details.join('\n') : ''}
                    onChange={value => setFormData({ ...formData, details: value.split('\n') })}
                    rows={5}
                    placeholder="Time: 10:00 AM\nVenue: Auditorium\nSpeaker: Dr. Smith"
                    helpHint="One highlight per line — Markdown (bold, links, code) works inside each line."
                    helpExamples={['**Time:** 10:00 AM', 'Venue: **Auditorium**', 'Speaker: [Dr. Smith](https://example.com)']}
                    previewAsList
                />
            </div>

            <div className="pt-4 border-t border-white/10 flex justify-end gap-4">
                <Link href="~/events" className="px-6 py-3 rounded-lg text-gray-400 hover:text-white transition-colors flex items-center gap-2">
                    <X size={18} /> Cancel
                </Link>
                <button
                    type="submit"
                    disabled={loading}
                    className="px-8 py-3 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-lg transition-all disabled:opacity-50 flex items-center gap-2"
                >
                    <Save size={18} />
                    {loading ? "Saving..." : isEdit ? "Update Event" : "Create Event"}
                </button>
            </div>
        </form>
    );
}
