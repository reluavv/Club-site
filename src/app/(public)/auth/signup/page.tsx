"use client";

import { assertWritable } from "@/lib/preview";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Mail, Lock, ArrowRight, AlertTriangle } from "lucide-react";

function extractRollNo(email: string): string | null {
    const local = email.split("@")[0];
    const parts = local.split(".");
    if (parts.length !== 3) return null;
    return parts.map(p => p.toUpperCase()).join(".");
}
import { sendEmailVerification } from "firebase/auth";
import { isPasswordStrong } from "@/lib/schemas";
import { PasswordStrengthIndicator } from "@/components/ui/PasswordStrengthIndicator";

export default function SignupPage() {
    const router = useRouter();
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);
    const [agreedToTerms, setAgreedToTerms] = useState(false);

    const handleSignup = async (e: React.FormEvent) => {
        e.preventDefault();
        setError("");
        setLoading(true);

        const normalizedEmail = email.trim().toLowerCase();
        setEmail(normalizedEmail);

        if (!normalizedEmail.endsWith("@av.students.amrita.edu")) {
            setError("Only @av.students.amrita.edu emails are allowed.");
            setLoading(false);
            return;
        }

        if (!isPasswordStrong(password)) {
            setError("Password does not meet the security requirements.");
            setLoading(false);
            return;
        }

        if (password !== confirmPassword) {
            setError("Passwords do not match");
            setLoading(false);
            return;
        }

        try {
            const { createUserWithEmailAndPassword } = await import("firebase/auth");
            const { auth } = await import("@/lib/firebase");

            assertWritable();
            const userCredential = await createUserWithEmailAndPassword(auth, normalizedEmail, password);
            const user = userCredential.user;

            assertWritable();
            await sendEmailVerification(user);

            const rollNo = extractRollNo(normalizedEmail);
            const { createUserProfile } = await import("@/lib/api");
            await createUserProfile(user.uid, normalizedEmail, rollNo ?? undefined);

            router.push("/auth/verify-email");
        } catch (err: any) {
            console.error(err);
            if (err.code === "auth/email-already-in-use" || err.message === "Email is already registered.") {
                setError("Unable to create the account. Try signing in or resetting your password.");
            } else if (err.code === "auth/weak-password") {
                setError("Password should be at least 6 characters.");
            } else {
                setError("Failed to create account. Please try again.");
            }
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="auth-page">
            <div className="auth-shell">
                <div className="auth-frame">
                    <div className="auth-intro">
                        <p className="eyebrow !text-left">Access / 02</p>
                        <h1 className="auth-title">Create account</h1>
                        <p className="auth-lead">Join ReLU to register for events and workshops.</p>
                    </div>

                    <form onSubmit={handleSignup} className="auth-form">
                        <div className="contact-field">
                            <label htmlFor="signup-email" className="contact-label">College email</label>
                            <div className="auth-input-wrap">
                                <Mail className="auth-input-icon" size={16} aria-hidden="true" />
                                <input
                                    id="signup-email"
                                    type="email"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    className="input auth-input"
                                    placeholder="u4...@av.students.amrita.edu"
                                    required
                                />
                            </div>
                            <p className="mt-2 text-[11px] text-[var(--color-text-muted)] font-[family-name:var(--font-favorit-mono)]">Only @av.students.amrita.edu allowed</p>
                        </div>

                        <div className="contact-field">
                            <label htmlFor="signup-password" className="contact-label">Password</label>
                            <div className="auth-input-wrap">
                                <Lock className="auth-input-icon" size={16} aria-hidden="true" />
                                <input
                                    id="signup-password"
                                    type="password"
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    className="input auth-input"
                                    placeholder="••••••••"
                                    required
                                />
                            </div>
                            <PasswordStrengthIndicator password={password} />
                        </div>

                        <div className="contact-field">
                            <label htmlFor="signup-confirm" className="contact-label">Confirm password</label>
                            <div className="auth-input-wrap">
                                <Lock className="auth-input-icon" size={16} aria-hidden="true" />
                                <input
                                    id="signup-confirm"
                                    type="password"
                                    value={confirmPassword}
                                    onChange={(e) => setConfirmPassword(e.target.value)}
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

                        <label className="flex items-start gap-3 cursor-pointer text-sm text-[var(--color-text-secondary)] leading-7">
                            <input
                                type="checkbox"
                                checked={agreedToTerms}
                                onChange={(e) => setAgreedToTerms(e.target.checked)}
                                className="mt-1 h-4 w-4 accent-[var(--color-accent)]"
                            />
                            <span>
                                I have read and agree to the{" "}
                                <Link href="/terms" className="auth-link" target="_blank">Terms &amp; Conditions</Link>{" "}
                                and{" "}
                                <Link href="/privacy" className="auth-link" target="_blank">Privacy Policy</Link>.
                            </span>
                        </label>

                        <button type="submit" disabled={loading || !agreedToTerms} className="contact-submit w-full justify-center">
                            {loading ? "Creating account..." : <>Create account <ArrowRight size={16} aria-hidden="true" /></>}
                        </button>
                    </form>

                    <p className="auth-note">
                        Already verified?{" "}
                        <Link href="/auth/login" className="auth-link">Sign in</Link>
                    </p>
                </div>
            </div>
        </div>
    );
}
