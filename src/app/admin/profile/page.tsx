"use client";

import { assertWritable } from "@/lib/preview";
import { useEffect, useRef, useState } from "react";
import { useAuth, useSignOut } from "@/lib/auth";
import { updateAdminProfileData, logActivity, deleteFileByUrl } from "@/lib/api";
import { cleanupOwnedPhoto, uploadMedia } from "@/lib/mediaUpload";
import { getAuthHeaders } from "@/lib/authHeaders";
import { updatePassword, reauthenticateWithCredential, EmailAuthProvider } from "firebase/auth";
import { useRouter } from "next/navigation";
import DatePicker from "@/components/ui/DatePicker";
import ImageCropper from "@/components/ui/ImageCropper";
import Image from "@/components/ui/DeliveryImage";
import Link from "@/components/admin/Workspace";
import { EX_CORE_ROLE } from "@/lib/roles";
import { getTodayIso } from "@/lib/pickerUtils";

/**
 * Roll number format for admins: AV.<2 letters>.U4<3 letters><5 digits>
 * Example: AV.SC.U4CSE26001
 * Admins may use any email so they type their roll number manually.
 */
const ROLLNO_REGEX = /^AV\.[A-Z]{2}\.U4[A-Z]{3}[0-9]{5}$/;

/** Convert YYYY-MM-DD → DD-MM-YYYY for display (input value stays YYYY-MM-DD). */
function formatDob(date: string | null): string {
    if (!date) return "";
    const parts = date.split("-");
    if (parts.length !== 3) return date;
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

type FeedbackTone = "success" | "error";

export default function AdminProfilePage() {
    const signOut = useSignOut();
    const { user, profile } = useAuth();
    const router = useRouter();

    // Identity state
    const [name, setName] = useState("");
    const [photo, setPhoto] = useState<string | null>(null);
    const [rollNo, setRollNo] = useState("");
    const [dob, setDob] = useState("");

    // Social links
    const [linkedin, setLinkedin] = useState("");
    const [github, setGithub] = useState("");
    const [instagram, setInstagram] = useState("");

    // PFP upload + cropping state. sourceFile keeps the untouched original for re-cropping.
    const [sourceFile, setSourceFile] = useState<File | null>(null);
    const [cropSourceFile, setCropSourceFile] = useState<File | null>(null);
    const [imageFile, setImageFile] = useState<File | null>(null);
    const [imagePreview, setImagePreview] = useState<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const [loading, setLoading] = useState(false);
    const [progress, setProgress] = useState(0);
    const [message, setMessage] = useState("");
    const [messageTone, setMessageTone] = useState<FeedbackTone>("success");

    // Password state
    const [currentPass, setCurrentPass] = useState("");
    const [newPass, setNewPass] = useState("");
    const [confirmPass, setConfirmPass] = useState("");
    const [passLoading, setPassLoading] = useState(false);
    const [passMessage, setPassMessage] = useState("");
    const [passTone, setPassTone] = useState<FeedbackTone>("success");

    useEffect(() => {
        if (profile) {
            setName(profile.displayName || "");
            setPhoto(profile.photoURL || null);
            setRollNo(profile.rollNo || "");
            setDob(profile.dob || "");
            setLinkedin(profile.socials?.linkedin || "");
            setGithub(profile.socials?.github || "");
            setInstagram(profile.socials?.instagram || "");
        }
    }, [profile]);

    useEffect(() => {
        if (!imageFile) {
            setImagePreview(null);
            return;
        }
        const url = URL.createObjectURL(imageFile);
        setImagePreview(url);
        return () => URL.revokeObjectURL(url);
    }, [imageFile]);

    const resetDetails = () => {
        setName(profile?.displayName || "");
        setPhoto(profile?.photoURL || null);
        setRollNo(profile?.rollNo || "");
        setDob(profile?.dob || "");
        setLinkedin(profile?.socials?.linkedin || "");
        setGithub(profile?.socials?.github || "");
        setInstagram(profile?.socials?.instagram || "");
        setImageFile(null);
        setSourceFile(null);
        setCropSourceFile(null);
        setMessage("");
        setProgress(0);
    };

    const dirty = Boolean(
        imageFile
        || name !== (profile?.displayName || "")
        || rollNo !== (profile?.rollNo || "")
        || dob !== (profile?.dob || "")
        || linkedin !== (profile?.socials?.linkedin || "")
        || github !== (profile?.socials?.github || "")
        || instagram !== (profile?.socials?.instagram || ""),
    );

    const onPhotoPicked = (file: File | undefined) => {
        if (!file) return;
        if (!file.type.startsWith("image/")) {
            setMessage("Choose an image file (JPG, PNG or WebP).");
            setMessageTone("error");
            return;
        }
        if (file.size > 25 * 1024 * 1024) {
            setMessage("Image must be smaller than 25 MB.");
            setMessageTone("error");
            return;
        }
        setMessage("");
        setSourceFile(file);
        setCropSourceFile(file);
    };

    const calculateTenure = () => {
        if (!profile?.approvedAt) return { progress: 0, daysLeft: 730, label: "Not yet active" };
        const approvalDate = profile.approvedAt.toDate();
        const now = new Date();
        const tenureDurationMs = 2 * 365 * 24 * 60 * 60 * 1000;
        const elapsed = now.getTime() - approvalDate.getTime();
        const pct = Math.min((elapsed / tenureDurationMs) * 100, 100);
        const timeLeftMs = Math.max(tenureDurationMs - elapsed, 0);
        const daysLeft = Math.ceil(timeLeftMs / (24 * 60 * 60 * 1000));
        return { progress: pct, daysLeft, label: `${daysLeft} days remaining` };
    };
    const tenure = calculateTenure();
    const isCto = profile?.role === "CTO";
    const isExCore = Boolean(profile?.exCoreAt || profile?.role === EX_CORE_ROLE.id);
    const roleLabel = isExCore ? "Ex-Core member" : (profile?.role || "Member").toUpperCase().replace("_", " ");

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!user) return;

        if (!name.trim()) {
            setMessage("Display name is required.");
            setMessageTone("error");
            return;
        }
        if (!ROLLNO_REGEX.test(rollNo)) {
            setMessage("Roll number must match AV.XX.U4XXXNNNNN (e.g. AV.SC.U4CSE26001).");
            setMessageTone("error");
            return;
        }
        if (dob && new Date(dob) > new Date()) {
            setMessage("Date of birth cannot be in the future.");
            setMessageTone("error");
            return;
        }
        if (linkedin && !/^https?:\/\//i.test(linkedin)) {
            setMessage("LinkedIn URL must start with http:// or https://.");
            setMessageTone("error");
            return;
        }
        if (github && !/^https?:\/\//i.test(github)) {
            setMessage("GitHub URL must start with http:// or https://.");
            setMessageTone("error");
            return;
        }
        if (instagram && !/^https?:\/\//i.test(instagram)) {
            setMessage("Instagram URL must start with http:// or https://.");
            setMessageTone("error");
            return;
        }

        setLoading(true);
        setMessage("");
        setProgress(0);

        let newPhotoURL = photo;
        let saved = false;
        try {
            if (imageFile) {
                newPhotoURL = (await uploadMedia(imageFile, "profiles", p => setProgress(p))).url;
            }

            await updateAdminProfileData(user.uid, {
                displayName: name.trim(),
                photoURL: newPhotoURL || null,
                rollNo,
                dob,
                socials: { linkedin, github, instagram },
            });

            saved = true;
            await logActivity(user.uid, name.trim(), "Updated their profile")
                .catch(err => console.warn("Profile audit log skipped:", err));

            let synchronized = true;
            if (isExCore) {
                try {
                    const res = await fetch("/api/ex-core/self", {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json", ...(await getAuthHeaders()) },
                        body: JSON.stringify({ name: name.trim(), photoURL: newPhotoURL || photo, socials: { linkedin, github, instagram } }),
                    });
                    synchronized = res.ok;
                } catch {
                    synchronized = false;
                }
            }

            if (imageFile) {
                setPhoto(newPhotoURL);
                setImageFile(null);
                setSourceFile(null);
            }
            if (!synchronized) {
                setMessage("Saved, but your Ex-Core directory entry did not sync. Save again to retry.");
                setMessageTone("error");
                return;
            }
            if (imageFile && photo && photo !== newPhotoURL) {
                try {
                    await cleanupOwnedPhoto(photo, user.uid);
                    if (photo.startsWith("https://firebasestorage.googleapis.com/")) {
                        await deleteFileByUrl(photo, { strict: true });
                    }
                } catch {
                    setMessage("Profile saved. The previous photo still needs cleanup.");
                    setMessageTone("error");
                    return;
                }
            }
            setMessage("Profile saved.");
            setMessageTone("success");
        } catch (error) {
            console.error("Error updating profile:", error);
            if (!saved && newPhotoURL && newPhotoURL !== photo) {
                await cleanupOwnedPhoto(newPhotoURL, user.uid)
                    .catch(() => console.warn("New profile photo cleanup could not be confirmed."));
            }
            setMessage(error instanceof Error ? error.message : "Failed to update profile.");
            setMessageTone("error");
        } finally {
            setLoading(false);
        }
    };

    const handleChangePassword = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!user || !user.email) return;

        if (newPass !== confirmPass) {
            setPassMessage("New passwords do not match.");
            setPassTone("error");
            return;
        }
        if (newPass.length < 8) {
            setPassMessage("New password must be at least 8 characters.");
            setPassTone("error");
            return;
        }

        setPassLoading(true);
        setPassMessage("");

        try {
            const credential = EmailAuthProvider.credential(user.email, currentPass);
            await reauthenticateWithCredential(user, credential);
            assertWritable();
            await updatePassword(user, newPass);

            await logActivity(user.uid, profile?.displayName || user.email, "Changed their password")
                .catch(err => console.warn("Password audit log skipped:", err));

            setPassMessage("Password updated.");
            setPassTone("success");
            setCurrentPass("");
            setNewPass("");
            setConfirmPass("");
        } catch (error: unknown) {
            const code = (error as { code?: string })?.code;
            if (code === "auth/invalid-credential" || code === "auth/wrong-password") {
                setPassMessage("Current password is incorrect.");
            } else {
                setPassMessage("Could not change password. Please try again.");
            }
            setPassTone("error");
        } finally {
            setPassLoading(false);
        }
    };

    const handleLogout = async () => {
        if (await signOut()) router.push("/auth/login");
    };

    const shownPhoto = imagePreview || photo;
    const initial = (name || user?.email || "A")[0].toUpperCase();

    return (
        <div className="admin-profile-page mx-auto max-w-[1200px]">
            {cropSourceFile && (
                <ImageCropper
                    file={cropSourceFile}
                    title="Crop profile photo"
                    aspectRatio={1}
                    outputSize={800}
                    onCancel={() => setCropSourceFile(null)}
                    onApply={cropped => {
                        setImageFile(cropped);
                        setCropSourceFile(null);
                    }}
                />
            )}

            <header className="admin-profile-header">
                <div className="min-w-0">
                    <p className="admin-eyebrow">Account / Profile</p>
                    <h1 className="admin-profile-title">My profile</h1>
                    <p className="admin-profile-lead">Manage your photo, personal details and sign-in password.</p>
                </div>
                <button type="button" onClick={handleLogout} className="btn btn-secondary btn-md">Sign out</button>
            </header>

            <div className="admin-profile-grid">
                {/* Left rail: portrait, identity, tenure */}
                <aside className="admin-profile-rail">
                    <section aria-labelledby="portrait-heading" className="admin-portrait-section">
                        <div className="admin-portrait-topline">
                            <h2 id="portrait-heading" className="admin-micro-label">Portrait</h2>
                            {imageFile && <span className="admin-unsaved-tag">Unsaved crop</span>}
                        </div>

                        <div className="admin-portrait-frame">
                            {shownPhoto ? (
                                <Image
                                    src={shownPhoto}
                                    alt="Profile photo preview"
                                    fill
                                    loading="eager"
                                    fetchPriority="high"
                                    sizes="(max-width: 1023px) 180px, 280px"
                                    className="object-cover"
                                />
                            ) : (
                                <span className="admin-portrait-initial" aria-hidden="true">{initial}</span>
                            )}
                        </div>

                        <input
                            ref={fileInputRef}
                            id="admin-pfp-input"
                            type="file"
                            accept="image/jpeg,image/png,image/webp,image/avif"
                            className="sr-only"
                            onChange={e => {
                                onPhotoPicked(e.target.files?.[0]);
                                e.target.value = "";
                            }}
                        />
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                            <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                disabled={loading}
                                className="btn btn-secondary btn-sm"
                            >
                                {photo || imageFile ? "Replace photo" : "Upload photo"}
                            </button>
                            {sourceFile && imageFile && (
                                <button
                                    type="button"
                                    onClick={() => setCropSourceFile(sourceFile)}
                                    disabled={loading}
                                    className="btn btn-ghost btn-sm"
                                >
                                    Re-crop
                                </button>
                            )}
                        </div>
                        <p className="mt-2 text-xs text-[var(--color-text-muted)]">1:1 crop · JPG, PNG or WebP</p>
                    </section>

                    {isExCore && (
                        <Link href="~/ex-core/settings" className="admin-rail-link">
                            <span>Ex-Core public settings</span>
                            <span aria-hidden="true">→</span>
                        </Link>
                    )}

                    {!isCto && !isExCore && profile?.role !== "pending" && (
                        <section aria-labelledby="tenure-heading" className="admin-tenure-block">
                            <div className="flex items-center justify-between">
                                <h2 id="tenure-heading" className="admin-micro-label">Tenure</h2>
                                <span className="font-mono text-xs text-[var(--color-text-muted)]">{tenure.progress.toFixed(0)}%</span>
                            </div>
                            <div className="admin-progress-track" role="progressbar" aria-label="Tenure elapsed" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(tenure.progress)}>
                                <div className="admin-progress-fill" style={{ width: `${tenure.progress}%` }} />
                            </div>
                            <p className="mt-3 text-sm text-[var(--color-text)]">{tenure.label}</p>
                            <p className="mt-1 text-xs text-[var(--color-text-muted)]">Standard access runs for 2 years from approval.</p>
                        </section>
                    )}

                    {isCto && (
                        <div className="admin-tenure-block">
                            <h2 className="admin-micro-label">Access level</h2>
                            <p className="mt-2 text-sm text-[var(--color-text)]">Permanent administrative access.</p>
                        </div>
                    )}
                </aside>

                {/* Right column: identity strip + details form + password form */}
                <div className="min-w-0 space-y-12">
                    <div className="admin-identity-strip">
                        <div className="flex flex-wrap items-center gap-3">
                            <p className="admin-identity-name">{name || user?.email?.split("@")[0] || "My account"}</p>
                            <span className="admin-role-tag">{roleLabel}</span>
                        </div>
                        {user?.email && <p className="admin-identity-email-line" title={user.email}>{user.email}</p>}
                    </div>

                    <section aria-labelledby="profile-details-heading" className="admin-form-section">
                        <div className="admin-section-head">
                            <span className="admin-section-index" aria-hidden="true">01</span>
                            <h2 id="profile-details-heading">Profile details</h2>
                        </div>

                        <form onSubmit={handleSave} className="space-y-6 pt-6">
                            <div className="grid grid-cols-1 gap-x-5 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
                                <div>
                                    <label htmlFor="admin-display-name" className="admin-field-label">Display name</label>
                                    <input
                                        id="admin-display-name"
                                        type="text"
                                        autoComplete="name"
                                        maxLength={80}
                                        required
                                        value={name}
                                        onChange={e => setName(e.target.value)}
                                        placeholder="Full name"
                                        className="w-full"
                                    />
                                </div>
                                <div>
                                    <label htmlFor="admin-roll-no" className="admin-field-label">Roll number / ID</label>
                                    <input
                                        id="admin-roll-no"
                                        type="text"
                                        value={rollNo}
                                        onChange={e => setRollNo(e.target.value.toUpperCase())}
                                        placeholder="AV.SC.U4CSE26001"
                                        maxLength={20}
                                        className="w-full font-mono uppercase"
                                    />
                                    <p className="admin-field-hint">Format AV.XX.U4XXXNNNNN</p>
                                </div>
                                <div>
                                    <label htmlFor="admin-dob" className="admin-field-label">Date of birth <span className="normal-case text-[var(--color-text-muted)]">(optional)</span></label>
                                    <DatePicker
                                        id="admin-dob"
                                        className="w-full"
                                        value={dob}
                                        onChange={setDob}
                                        placeholder="Select date"
                                        formatDisplay={formatDob}
                                        max={getTodayIso()}
                                    />
                                </div>
                            </div>

                            <div className="border-t border-[var(--color-border)] pt-5">
                                <h3 className="admin-micro-label admin-subhead">Links</h3>
                                <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
                                    <div>
                                        <label htmlFor="admin-linkedin" className="admin-field-label">LinkedIn</label>
                                        <input
                                            id="admin-linkedin"
                                            type="url"
                                            inputMode="url"
                                            value={linkedin}
                                            onChange={e => setLinkedin(e.target.value)}
                                            placeholder="https://linkedin.com/in/…"
                                            className="w-full"
                                        />
                                    </div>
                                    <div>
                                        <label htmlFor="admin-github" className="admin-field-label">GitHub</label>
                                        <input
                                            id="admin-github"
                                            type="url"
                                            inputMode="url"
                                            value={github}
                                            onChange={e => setGithub(e.target.value)}
                                            placeholder="https://github.com/…"
                                            className="w-full"
                                        />
                                    </div>
                                    <div>
                                        <label htmlFor="admin-instagram" className="admin-field-label">Instagram</label>
                                        <input
                                            id="admin-instagram"
                                            type="url"
                                            inputMode="url"
                                            value={instagram}
                                            onChange={e => setInstagram(e.target.value)}
                                            placeholder="https://instagram.com/…"
                                            className="w-full"
                                        />
                                    </div>
                                </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--color-border)] pt-5">
                                <div className="min-w-0 flex-1">
                                    {message ? (
                                        <p role={messageTone === "error" ? "alert" : "status"} className="admin-feedback" data-tone={messageTone}>
                                            {message}
                                        </p>
                                    ) : dirty ? (
                                        <p className="text-xs text-[var(--color-text-muted)]">You have unsaved changes.</p>
                                    ) : null}
                                </div>
                                <div className="flex items-center gap-2">
                                    {dirty && (
                                        <button type="button" onClick={resetDetails} disabled={loading} className="btn btn-ghost btn-md">
                                            Reset
                                        </button>
                                    )}
                                    <button type="submit" disabled={loading} aria-busy={loading} className="btn btn-primary btn-md min-w-36">
                                        {loading ? (progress > 0 && progress < 100 ? `Uploading ${progress}%` : "Saving…") : "Save changes"}
                                    </button>
                                </div>
                            </div>
                        </form>
                    </section>

                    <section aria-labelledby="password-heading" className="admin-form-section">
                        <div className="admin-section-head">
                            <span className="admin-section-index" aria-hidden="true">02</span>
                            <h2 id="password-heading">Password</h2>
                        </div>

                        <form onSubmit={handleChangePassword} className="space-y-5 pt-6">
                            <div className="max-w-md">
                                <label htmlFor="admin-current-pass" className="admin-field-label">Current password</label>
                                <input
                                    id="admin-current-pass"
                                    type="password"
                                    autoComplete="current-password"
                                    required
                                    value={currentPass}
                                    onChange={e => setCurrentPass(e.target.value)}
                                    className="w-full"
                                />
                            </div>

                            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                                <div>
                                    <label htmlFor="admin-new-pass" className="admin-field-label">New password</label>
                                    <input
                                        id="admin-new-pass"
                                        type="password"
                                        autoComplete="new-password"
                                        minLength={8}
                                        required
                                        value={newPass}
                                        onChange={e => setNewPass(e.target.value)}
                                        className="w-full"
                                    />
                                </div>
                                <div>
                                    <label htmlFor="admin-confirm-pass" className="admin-field-label">Confirm new password</label>
                                    <input
                                        id="admin-confirm-pass"
                                        type="password"
                                        autoComplete="new-password"
                                        required
                                        value={confirmPass}
                                        onChange={e => setConfirmPass(e.target.value)}
                                        className="w-full"
                                    />
                                </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--color-border)] pt-5">
                                <div className="min-w-0 flex-1">
                                    {passMessage ? (
                                        <p role={passTone === "error" ? "alert" : "status"} className="admin-feedback" data-tone={passTone}>
                                            {passMessage}
                                        </p>
                                    ) : (
                                        <p className="text-xs text-[var(--color-text-muted)]">Use at least 8 characters.</p>
                                    )}
                                </div>
                                <button type="submit" disabled={passLoading} aria-busy={passLoading} className="btn btn-primary btn-md min-w-40">
                                    {passLoading ? "Updating…" : "Update password"}
                                </button>
                            </div>
                        </form>
                    </section>
                </div>
            </div>
        </div>
    );
}
