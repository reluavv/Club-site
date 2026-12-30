"use client";

import { takeEventRegistration } from "@/lib/eventRegistrationReturn";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useAuth, useSignOut } from "@/lib/auth";
import { getUserProfile, updateUserProfile, getOnboardingConfig, OnboardingConfig } from "@/lib/api";
import { Timestamp } from "firebase/firestore";
import { useRouter, useSearchParams } from "next/navigation";
import Image from "@/components/ui/DeliveryImage";
import Select from "@/components/ui/Select";
import DatePicker from "@/components/ui/DatePicker";
import { getTodayIso } from "@/lib/pickerUtils";
import { UserProfile } from "@/types";
import AvatarSelector from "@/components/ui/AvatarSelector";
import { useToast } from "@/components/ui/Toast";
import PageLoading from "@/components/ui/PageLoading";
import "./profile.css";

function extractRollNo(email: string): string | null {
    const local = email.split("@")[0];
    const parts = local.split(".");
    if (parts.length !== 3) return null;
    return parts.map(p => p.toUpperCase()).join(".");
}

const EMPTY_FORM = {
    displayName: "",
    class: "",
    section: "",
    mobile: "",
    dob: "",
    hosteller: false,
};

function formFromProfile(p: UserProfile | null) {
    return {
        displayName: p?.displayName || "",
        class: p?.class || "",
        section: p?.section || "",
        mobile: p?.mobile || "",
        dob: p?.dob || "",
        hosteller: p?.hosteller || false,
    };
}

function formatDob(date: string | null): string {
    if (!date) return "";
    const parts = date.split("-");
    if (parts.length !== 3) return date;
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

function ProfileContent() {
    const signOut = useSignOut();
    const { user, loading: authLoading } = useAuth();
    const router = useRouter();
    const searchParams = useSearchParams();
    const toast = useToast();

    const [isEditing, setIsEditing] = useState(false);
    const [showAvatarSelector, setShowAvatarSelector] = useState(false);

    const [profile, setProfile] = useState<UserProfile | null>(null);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState(false);
    const [saving, setSaving] = useState(false);

    const [formData, setFormData] = useState(EMPTY_FORM);
    const [config, setConfig] = useState<OnboardingConfig>({ classes: [], sections: [] });
    const [error, setError] = useState("");

    const loadData = useCallback(async () => {
        if (!user) return;
        setLoading(true);
        setLoadError(false);
        try {
            const [userProfile, onboardingConfig] = await Promise.all([
                getUserProfile(user.uid),
                getOnboardingConfig(),
            ]);

            setConfig(onboardingConfig);
            setProfile(userProfile);
            setFormData(formFromProfile(userProfile));

            if (userProfile) {
                if (!userProfile.rollNo || !userProfile.class) setIsEditing(true);
            } else {
                const { getAdminProfile } = await import("@/services/admin");
                if (await getAdminProfile(user.uid)) {
                    router.replace("/auth/request");
                    return;
                }
                setIsEditing(true);
            }

            if (searchParams.get("onboarding") === "true") setIsEditing(true);
        } catch (e) {
            console.error("Failed to load profile", e);
            setLoadError(true);
        } finally {
            setLoading(false);
        }
    }, [user, searchParams, router]);

    useEffect(() => {
        if (!authLoading) {
            if (!user) {
                setProfile(null);
                setFormData(EMPTY_FORM);
                router.push("/auth/login");
                return;
            }
            if (!user.emailVerified) {
                router.push("/auth/verify-email");
                return;
            }
            loadData();
        }
    }, [user, authLoading, router, loadData]);

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        setError("");

        if (!formData.displayName.trim() || !formData.class || !formData.section || !formData.mobile) {
            setError("Please fill in name, branch, section and mobile number.");
            return;
        }
        if (!/^\d{10}$/.test(formData.mobile.replace(/\s/g, ""))) {
            setError("Enter a valid 10-digit mobile number.");
            return;
        }

        setSaving(true);
        try {
            if (!user) return;

            await updateUserProfile(user.uid, {
                ...formData,
                displayName: formData.displayName.trim(),
                mobile: formData.mobile.replace(/\s/g, ""),
                email: user.email || "",
                rollNo: user.email ? extractRollNo(user.email) ?? undefined : undefined,
                isVerified: user.emailVerified || false,
                ...(profile ? {} : { createdAt: Timestamp.now() }),
            });

            await loadData();
            setIsEditing(false);
            toast.success("Profile saved successfully.");
            if (user.emailVerified && user.email?.toLowerCase().endsWith("@av.students.amrita.edu")) {
                const event = takeEventRegistration();
                if (event) router.replace(event);
            }
        } catch (e) {
            console.error(e);
            setError("Failed to save profile. Please try again.");
        } finally {
            setSaving(false);
        }
    };

    const handleCancel = () => {
        setFormData(formFromProfile(profile));
        setError("");
        setIsEditing(false);
    };

    const handleAvatarSelect = async (url: string) => {
        if (profile && user) {
            try {
                await updateUserProfile(user.uid, { photoURL: url });
                setProfile(current => current ? { ...current, photoURL: url } : current);
                toast.success("Avatar updated.");
            } catch (e) {
                console.error("Failed to update avatar", e);
                toast.error("Could not update avatar.");
            }
        }
    };

    if (loading || authLoading) {
        return (
            <div className="relu-profile-page min-h-screen pt-32 md:pt-36 pb-16 px-5 sm:px-8" aria-busy="true">
                <div className="mx-auto max-w-5xl">
                    <div className="h-3 w-24 bg-[var(--color-surface-strong)] animate-pulse mb-3" />
                    <div className="h-10 w-56 bg-[var(--color-surface-strong)] animate-pulse mb-10" />
                    <div className="rp-sheet p-6 sm:p-8 grid gap-8 md:grid-cols-12">
                        <div className="md:col-span-4">
                            <div className="h-28 w-28 bg-[var(--color-surface-strong)] animate-pulse mb-4" />
                            <div className="h-5 w-36 bg-[var(--color-surface-strong)] animate-pulse mb-2" />
                            <div className="h-3 w-44 bg-[var(--color-surface-strong)] animate-pulse" />
                        </div>
                        <div className="md:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-4">
                            {[0, 1, 2, 3].map(i => (
                                <div key={i} className="h-20 border border-[var(--color-border)] bg-[var(--color-surface)] animate-pulse" />
                            ))}
                        </div>
                    </div>
                    <span className="sr-only" role="status">Loading your profile…</span>
                </div>
            </div>
        );
    }

    if (loadError && !profile) {
        return (
            <div className="relu-profile-page min-h-[60vh] pt-32 md:pt-36 pb-16 px-5 sm:px-8">
                <div className="mx-auto max-w-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-8 text-center">
                    <h1 className="text-2xl font-semibold tracking-tight">Couldn&apos;t load your profile</h1>
                    <p className="mt-2 text-sm text-[var(--color-text-secondary)]">Something went wrong while fetching your details. Try again in a moment.</p>
                    <button type="button" onClick={() => loadData()} className="rp-btn-primary mt-6">Retry</button>
                </div>
            </div>
        );
    }

    const joinedDate = (() => {
        try {
            const d = (profile?.createdAt as { toDate?: () => Date } | null)?.toDate?.();
            return d ? d.toLocaleDateString(undefined, { month: "short", year: "numeric" }) : null;
        } catch {
            return null;
        }
    })();

    const initial = (profile?.displayName || user?.email || "M").charAt(0).toUpperCase();

    return (
        <div className="relu-profile-page min-h-screen pt-32 md:pt-36 pb-16 px-5 sm:px-8">
            {showAvatarSelector && (
                <AvatarSelector
                    currentAvatar={profile?.photoURL}
                    onSelect={handleAvatarSelect}
                    onClose={() => setShowAvatarSelector(false)}
                />
            )}

            <div className="mx-auto max-w-5xl">
                <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-[var(--color-border)] pb-6">
                    <div>
                        <p className="font-mono text-[11px] uppercase tracking-[0.09em] text-[var(--color-text-muted)]">Account / Profile</p>
                        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[var(--color-text)] md:text-4xl">Your profile</h1>
                    </div>
                    <button
                        type="button"
                        onClick={async () => { if (await signOut()) router.push("/"); }}
                        className="rp-btn-secondary"
                    >
                        Sign out
                    </button>
                </div>

                <div className="rp-sheet">
                    {isEditing ? (
                        <form onSubmit={handleSave} className="p-6 sm:p-8" aria-label="Profile details">
                            <div className="mb-7 flex flex-wrap items-baseline justify-between gap-3 border-b border-[var(--color-border)] pb-4">
                                <h2 className="text-xl font-semibold tracking-tight">{profile?.rollNo ? "Edit details" : "Complete your profile"}</h2>
                                <span className="font-mono text-[11px] text-[var(--color-text-muted)]">{profile?.rollNo ? "Update" : "Required to register for events"}</span>
                            </div>

                            <div className="space-y-6">
                                <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                                    <div>
                                        <label htmlFor="profile-name" className="rp-label">Full name</label>
                                        <input
                                            id="profile-name"
                                            type="text"
                                            autoComplete="name"
                                            maxLength={60}
                                            value={formData.displayName}
                                            onChange={e => setFormData({ ...formData, displayName: e.target.value })}
                                            className="rp-input"
                                            placeholder="Full name"
                                        />
                                    </div>
                                    <div>
                                        <label htmlFor="profile-rollno" className="rp-label">Roll number</label>
                                        <input
                                            id="profile-rollno"
                                            type="text"
                                            value={profile?.rollNo || "Auto-assigned from email"}
                                            readOnly
                                            className="rp-input font-mono text-sm"
                                        />
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                                    <div>
                                        <label htmlFor="profile-class" className="rp-label">Branch</label>
                                        <Select
                                            id="profile-class"
                                            value={formData.class}
                                            onChange={value => setFormData({ ...formData, class: value })}
                                            placeholder="Select branch"
                                            options={config.classes.map(c => ({ value: c, label: c }))}
                                        />
                                    </div>
                                    <div>
                                        <label htmlFor="profile-section" className="rp-label">Section</label>
                                        <Select
                                            id="profile-section"
                                            value={formData.section}
                                            onChange={value => setFormData({ ...formData, section: value })}
                                            placeholder="Select section"
                                            options={config.sections.map(s => ({ value: s, label: s }))}
                                        />
                                    </div>
                                    <div>
                                        <label htmlFor="profile-mobile" className="rp-label">Mobile</label>
                                        <input
                                            id="profile-mobile"
                                            type="tel"
                                            inputMode="numeric"
                                            maxLength={10}
                                            value={formData.mobile}
                                            onChange={e => setFormData({ ...formData, mobile: e.target.value.replace(/\D/g, "") })}
                                            className="rp-input font-mono"
                                            placeholder="10-digit number"
                                        />
                                    </div>
                                    <div className="sm:col-span-2 lg:col-span-2">
                                        <label htmlFor="profile-dob" className="rp-label">Date of birth <span className="rp-label-muted">(optional)</span></label>
                                        <DatePicker
                                            id="profile-dob"
                                            value={formData.dob}
                                            onChange={value => setFormData({ ...formData, dob: value })}
                                            placeholder="Select date"
                                            formatDisplay={formatDob}
                                            max={getTodayIso()}
                                        />
                                        <p className="mt-1.5 text-xs text-[var(--color-text-muted)]">Used only for birthday wishes; birth year stays private.</p>
                                    </div>
                                </div>

                                <fieldset className="border-t border-[var(--color-border)] pt-5">
                                    <legend className="rp-label mb-3 float-left w-full">Residence</legend>
                                    <div className="flex flex-wrap gap-3 clear-both" role="group" aria-label="Residence type">
                                        <label className="rp-residence-label">
                                            <input
                                                type="radio"
                                                name="residence"
                                                className="rp-residence-input sr-only"
                                                checked={formData.hosteller}
                                                onChange={() => setFormData({ ...formData, hosteller: true })}
                                            />
                                            <span className="rp-residence-box">Hosteller</span>
                                        </label>
                                        <label className="rp-residence-label">
                                            <input
                                                type="radio"
                                                name="residence"
                                                className="rp-residence-input sr-only"
                                                checked={!formData.hosteller}
                                                onChange={() => setFormData({ ...formData, hosteller: false })}
                                            />
                                            <span className="rp-residence-box">Day scholar</span>
                                        </label>
                                    </div>
                                </fieldset>

                                {error && (
                                    <p role="alert" className="border-l-2 border-[var(--color-danger)] pl-3 py-1 text-sm text-[var(--color-danger)]">
                                        {error}
                                    </p>
                                )}

                                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--color-border)] pt-6">
                                    {profile?.rollNo && (
                                        <button type="button" onClick={handleCancel} disabled={saving} className="rp-btn-ghost">
                                            Cancel
                                        </button>
                                    )}
                                    <button type="submit" disabled={saving} aria-busy={saving} className="rp-btn-primary min-w-32">
                                        {saving ? "Saving…" : "Save profile"}
                                    </button>
                                </div>
                            </div>
                        </form>
                    ) : (
                        <div className="grid grid-cols-1 md:grid-cols-12">
                            <div className="border-b border-[var(--color-border)] p-6 sm:p-8 md:col-span-4 md:border-b-0 md:border-r">
                                <div className="h-28 w-28 overflow-hidden border border-[var(--color-border)] bg-[var(--color-surface)]">
                                    {profile?.photoURL ? (
                                        <Image
                                            src={profile.photoURL}
                                            alt={profile.displayName ? `${profile.displayName}'s avatar` : "Profile avatar"}
                                            width={112}
                                            height={112}
                                            loading="eager"
                                            fetchPriority="high"
                                            className="h-full w-full object-cover"
                                        />
                                    ) : (
                                        <div className="grid h-full w-full place-items-center font-mono text-4xl text-[var(--color-text-secondary)]">
                                            {initial}
                                        </div>
                                    )}
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setShowAvatarSelector(true)}
                                    className="rp-btn-secondary mt-4"
                                >
                                    Change avatar
                                </button>

                                <div className="mt-6 border-t border-[var(--color-border)] pt-5">
                                    <h2 className="text-xl font-semibold tracking-tight break-words">
                                        {profile?.displayName || user?.email?.split("@")[0]}
                                    </h2>
                                    {profile?.rollNo && (
                                        <p className="mt-1 font-mono text-xs text-[var(--color-text-secondary)]">{profile.rollNo}</p>
                                    )}
                                    <dl className="mt-5 space-y-2.5 text-sm">
                                        <div className="flex items-center justify-between gap-3">
                                            <dt className="text-xs text-[var(--color-text-muted)]">Residence</dt>
                                            <dd className="text-xs text-[var(--color-text)]">{profile?.hosteller ? "Hosteller" : "Day scholar"}</dd>
                                        </div>
                                        {joinedDate && (
                                            <div className="flex items-center justify-between gap-3">
                                                <dt className="text-xs text-[var(--color-text-muted)]">Member since</dt>
                                                <dd className="font-mono text-xs text-[var(--color-text)]">{joinedDate}</dd>
                                            </div>
                                        )}
                                    </dl>
                                </div>
                            </div>

                            <div className="p-6 sm:p-8 md:col-span-8">
                                <div className="grid grid-cols-1 gap-px border border-[var(--color-border)] bg-[var(--color-border)] sm:grid-cols-2">
                                    <div className="rp-cell">
                                        <p className="rp-cell-key">Email</p>
                                        <p className="rp-cell-value font-mono text-xs">{user?.email}</p>
                                        <p className={`mt-1.5 text-xs ${profile?.isVerified ? "text-[var(--color-success)]" : "text-[var(--color-warning)]"}`}>
                                            {profile?.isVerified ? "Verified" : "Not verified"}
                                        </p>
                                    </div>
                                    <div className="rp-cell">
                                        <p className="rp-cell-key">Class</p>
                                        <p className="rp-cell-value">
                                            {profile?.class ? `${profile.class}${profile.section ? ` · ${profile.section}` : ""}` : "—"}
                                        </p>
                                    </div>
                                    <div className="rp-cell">
                                        <p className="rp-cell-key">Mobile</p>
                                        <p className="rp-cell-value font-mono text-xs">{profile?.mobile || "—"}</p>
                                    </div>
                                    <div className="rp-cell">
                                        <p className="rp-cell-key">Date of birth</p>
                                        <p className="rp-cell-value font-mono text-xs">{profile?.dob ? formatDob(profile.dob) : "—"}</p>
                                    </div>
                                </div>

                                <div className="mt-8 flex justify-end border-t border-[var(--color-border)] pt-6">
                                    <button type="button" onClick={() => setIsEditing(true)} className="rp-btn-primary">
                                        Edit profile
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

export default function ProfilePage() {
    return (
        <Suspense fallback={<PageLoading />}>
            <ProfileContent />
        </Suspense>
    );
}
