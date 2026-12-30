"use client";

import { hackopolyReturn } from "@/lib/hackopoly/returnPath";
import { rememberEventRegistration } from "@/lib/eventRegistrationReturn";
import { assertWritable, preview } from "@/lib/preview";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { signInWithEmailAndPassword, sendPasswordResetEmail, getMultiFactorResolver, TotpMultiFactorGenerator, type MultiFactorResolver } from "firebase/auth";
import { auth } from "@/lib/firebase";

import Link from "next/link";
import { Mail, Lock, ArrowRight, AlertTriangle, KeyRound, CheckCircle, ShieldAlert, Timer, X } from "lucide-react";
import { useLoginRateLimit } from "@/hooks/useLoginRateLimit";
import AuthSplitLayout from "@/components/auth/AuthSplitLayout";

export default function LoginPage() {
    const router = useRouter();
    const [factor, setFactor] = useState<MultiFactorResolver | null>(null);
    const [otp, setOtp] = useState("");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);
    const [showResetModal, setShowResetModal] = useState(false);
    const [resetEmail, setResetEmail] = useState("");
    const [resetStatus, setResetStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
    const [resetError, setResetError] = useState("");
    const rateLimit = useLoginRateLimit("public");

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        setError("");
        setLoading(true);

        if (rateLimit.isLockedOut) {
            setError(`Too many failed attempts. Try again in ${rateLimit.formattedTime}.`);
            setLoading(false);
            return;
        }

        try {
            const hint = factor?.hints.find(item => item.factorId === TotpMultiFactorGenerator.FACTOR_ID);
            const { user } = factor && hint
                ? await factor.resolveSignIn(TotpMultiFactorGenerator.assertionForSignIn(hint.uid, otp))
                : await signInWithEmailAndPassword(auth, email.trim(), password);
            setFactor(null);
            setOtp("");
            setPassword("");
            const { getAdminProfile } = await import("@/services/admin");
            if (await getAdminProfile(user.uid)) {
                const response = await fetch('/api/session', {
                    method: 'POST', headers: { 'X-ReLU-Session': '1', Authorization: 'Bearer ' + await user.getIdToken() },
                });
                if (!response.ok) {
                    await auth.signOut();
                    setError(
                        response.status === 429
                            ? "Too many sign-in attempts. Please wait a moment and try again."
                            : "Admin sign-in could not be completed. Please verify your account status and try again, or contact the club."
                    );
                    return;
                }
                const { destination } = await response.json();
                rateLimit.resetAttempts();
                window.location.replace(destination);
                return;
            }
            rateLimit.resetAttempts();
            // Only resume the known events flow, never a free-form redirect URL.
            const query = new URLSearchParams(window.location.search);
            const event = query.get("event") || "";
            const destination = query.get("redirect") === "/events"
                ? (/^[\w-]{1,500}$/.test(event) ? `/events?event=${event}` : "/events")
                : hackopolyReturn(query.get("redirect")) ?? "/profile";
            router.replace(user.emailVerified ? destination : "/auth/verify-email");
        } catch (err: any) {
            if (err.code === 'auth/multi-factor-auth-required') {
                const resolver = getMultiFactorResolver(auth, err);
                if (resolver.hints.some(h => h.factorId === TotpMultiFactorGenerator.FACTOR_ID)) setFactor(resolver);
                else setError('This sign-in requires an authenticator app. Contact the club for help.');
            } else if (factor) {
                rateLimit.recordFailedAttempt();
                setError('Verification failed. Check the code or restart sign-in.');
            } else if (err.code === "auth/invalid-credential" || err.code === "auth/user-not-found" || err.code === "auth/wrong-password") {
                rateLimit.recordFailedAttempt();
                setError("Invalid email or password.");
            } else if (err.code === "auth/too-many-requests") {
                setError("Too many attempts. Please try again later.");
            } else {
                setError("Failed to login. Please try again.");
            }
        } finally {
            setLoading(false);
        }
    };

    const handlePasswordReset = async (e: React.FormEvent) => {
        e.preventDefault();
        setResetStatus("sending");
        setResetError("");

        try {
            assertWritable();
            await sendPasswordResetEmail(auth, resetEmail);
            setResetStatus("sent");
        } catch (err: any) {

            if (err.code === "auth/user-not-found") {
                setResetStatus("sent");
                return;
            } else if (err.code === "auth/invalid-email") {
                setResetError("Please enter a valid email address.");
            } else {
                setResetError("Failed to send reset email. Please try again.");
            }
            setResetStatus("error");
        }
    };

    return (
        <>
            <AuthSplitLayout
                title="Sign in"
                lead="Access your ReLU account or admin dashboard."
                image="/images/auth/starburst-blue-darker.webp"
            >
                <form onSubmit={handleLogin} aria-busy={loading} className="auth-form">
                        <div className="contact-field">
                            <label htmlFor="login-email" className="contact-label">Email</label>
                            <div className="auth-input-wrap">
                                <Mail className="auth-input-icon" size={16} aria-hidden="true" />
                                <input
                                    id="login-email"
                                    type="email"
                                    autoComplete="email"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    className="input auth-input"
                                    placeholder="you@example.com"
                                    required
                                />
                            </div>
                        </div>

                        <div className="contact-field">
                            <div className="auth-label-row">
                                <label htmlFor="login-password" className="contact-label !mb-0">Password</label>
                                {!preview && <button
                                    type="button"
                                    onClick={() => {
                                        setShowResetModal(true);
                                        setResetEmail(email);
                                        setResetStatus("idle");
                                        setResetError("");
                                    }}
                                    className="auth-link-btn"
                                >
                                    Forgot password?
                                </button>}
                            </div>
                            <div className="auth-input-wrap">
                                <Lock className="auth-input-icon" size={16} aria-hidden="true" />
                                <input
                                    id="login-password"
                                    type="password"
                                    autoComplete="current-password"
                                    onChange={(e) => setPassword(e.target.value)}
                                    className="input auth-input"
                                    placeholder="••••••••"
                                    required
                                />
                            </div>
                        </div>

                        {error && (
                            <div role="alert" className="contact-error">
                                <AlertTriangle className="shrink-0" size={16} aria-hidden="true" />
                                <p>{error}</p>
                            </div>
                        )}

                        {rateLimit.isLockedOut && (
                            <div className="contact-error">
                                <Timer className="shrink-0" size={16} aria-hidden="true" />
                                <div>
                                    <p className="font-medium">Account temporarily locked</p>
                                    <p className="mt-1 text-sm opacity-90">Too many failed attempts. Try again in {rateLimit.formattedTime}.</p>
                                </div>
                            </div>
                        )}

                        {rateLimit.showWarning && (
                            <div className="auth-warning">
                                <ShieldAlert className="shrink-0" size={16} aria-hidden="true" />
                                <p>{rateLimit.attemptsRemaining} attempt{rateLimit.attemptsRemaining !== 1 ? "s" : ""} remaining before temporary lockout.</p>
                            </div>
                        )}

                        {factor && <div className="contact-field">
                            <label htmlFor="totp" className="contact-label">Authenticator code</label>
                            <input id="totp" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required
                                className="input contact-input" value={otp} onChange={e => setOtp(e.target.value)} />
                            <button type="button" onClick={() => { setFactor(null); setOtp(''); }} className="auth-link-btn mt-3">Restart sign-in</button>
                        </div>}

                        <button type="submit" disabled={loading || rateLimit.isLockedOut} className="contact-submit w-full justify-center">
                            {loading ? "Signing in…" : <>{factor ? "Verify code" : "Sign in"} <ArrowRight size={16} aria-hidden="true" /></>}
                        </button>
                    </form>

                {preview ? (
                    <p className="auth-note">Use your existing club account. Changes are disabled here. Signing out revokes other Firebase sessions for this account.</p>
                ) : (
                    <p className="auth-note">
                        Don&apos;t have an account?{" "}
                        <Link href="/auth/signup" className="auth-link" onClick={() => {
                            const query = new URLSearchParams(window.location.search);
                            const path = hackopolyReturn(query.get("redirect"));
                            if (path?.endsWith("/register")) rememberEventRegistration("hackopoly", path);
                            else if (query.get("redirect") === "/events") rememberEventRegistration(query.get("event"));
                        }}>Sign up here</Link>
                    </p>
                )}
            </AuthSplitLayout>

            {showResetModal && (
                <div
                    className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="reset-title"
                    onClick={(e) => { if (e.target === e.currentTarget) setShowResetModal(false); }}
                    onKeyDown={(e) => { if (e.key === "Escape") setShowResetModal(false); }}
                >
                    <div className="w-full max-w-md border border-[var(--color-border)] bg-[var(--color-bg)] p-6">
                        <div className="flex items-start justify-between gap-4 mb-6">
                            <div className="flex items-center gap-3">
                                <div className="flex size-10 items-center justify-center border border-[var(--color-border)] text-[var(--color-accent-hover)]">
                                    <KeyRound size={18} aria-hidden="true" />
                                </div>
                                <div>
                                    <p className="contact-panel-index">Account</p>
                                    <h2 id="reset-title" className="text-xl font-medium text-[var(--color-text)]">Reset password</h2>
                                </div>
                            </div>
                            <button onClick={() => setShowResetModal(false)} aria-label="Close password reset" className="member-modal-close">
                                <X size={18} aria-hidden="true" />
                            </button>
                        </div>

                        {resetStatus === "sent" ? (
                            <div className="py-4">
                                <CheckCircle className="text-[var(--color-success)] mb-4" size={32} aria-hidden="true" />
                                <p className="text-[var(--color-text)] font-medium mb-2">Check your inbox</p>
                                <p className="text-[var(--color-text-secondary)] text-sm leading-7">
                                    If this address is registered, a password reset link will arrive shortly.
                                </p>
                                <button onClick={() => setShowResetModal(false)} className="contact-secondary-btn mt-6">Close</button>
                            </div>
                        ) : (
                            <form onSubmit={handlePasswordReset} className="space-y-4">
                                <p className="text-[var(--color-text-secondary)] text-sm leading-7">
                                    Enter your email address and we&apos;ll send you a link to reset your password.
                                </p>
                                <div className="contact-field">
                                    <label htmlFor="reset-email" className="contact-label">Email</label>
                                    <div className="auth-input-wrap">
                                        <Mail className="auth-input-icon" size={16} aria-hidden="true" />
                                        <input
                                            id="reset-email"
                                            type="email"
                                            aria-label="Recovery email" autoComplete="email" value={resetEmail}
                                            onChange={(e) => setResetEmail(e.target.value)}
                                            className="input auth-input"
                                            placeholder="your@email.com"
                                            required
                                        />
                                    </div>
                                </div>

                                {resetError && (
                                    <div className="contact-error">
                                        <AlertTriangle className="shrink-0" size={16} aria-hidden="true" />
                                        <p>{resetError}</p>
                                    </div>
                                )}

                                <button type="submit" disabled={resetStatus === "sending"} className="contact-submit w-full justify-center">
                                    {resetStatus === "sending" ? "Sending..." : "Send reset link"}
                                </button>
                            </form>
                        )}
                    </div>
                </div>
            )}
        </>
    );
}
