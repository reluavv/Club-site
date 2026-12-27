"use client";

import { useState, useEffect } from "react";
import Link from "next/link";

function enableAnalytics() {
    void import("@/lib/firebase").then(module => module.enableAnalytics()).catch(() => {});
}

const CONSENT_KEY = "relu_cookie_consent";

function readConsent() {
    try {
        return localStorage.getItem(CONSENT_KEY);
    } catch {
        return null;
    }
}

function saveConsent(value: "accepted" | "declined") {
    try {
        localStorage.setItem(CONSENT_KEY, value);
    } catch { }
}

export default function CookieConsent() {
    const [visible, setVisible] = useState(false);

    useEffect(() => {
        const consent = readConsent();
        if (consent === "accepted") {
            enableAnalytics();
            return;
        }
        if (consent === "declined") return;

        // Present the choice as soon as local preferences are known, not after
        // the visitor has already started interacting with the page.
        const frame = requestAnimationFrame(() => setVisible(true));
        return () => cancelAnimationFrame(frame);
    }, []);

    const handleAccept = () => {
        saveConsent("accepted");
        enableAnalytics();
        setVisible(false);
    };

    const handleDecline = () => {
        saveConsent("declined");
        setVisible(false);
    };

    if (!visible) return null;

    return (
        <div role="region" aria-label="Cookie preferences" className="cookie-banner fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 w-[calc(100%-2rem)] max-w-sm pointer-events-none">
            <div className="pointer-events-auto max-h-[45dvh] overflow-y-auto border border-[var(--color-border)] bg-[var(--color-surface)] p-4 sm:p-5">
                <p className="text-sm leading-relaxed text-[var(--color-text-secondary)]">
                    Sign-in needs cookies. Allow optional Firebase Analytics to help us understand site usage?{" "}
                    <Link
                        href="/privacy"
                        className="font-medium text-[var(--color-text)] underline underline-offset-2 transition-colors hover:text-[var(--color-accent)]"
                    >
                        Privacy Policy
                    </Link>
                </p>

                <div className="mt-4 flex gap-2">
                    <button
                        onClick={handleDecline}
                        className="min-h-11 flex-1 border border-[var(--color-border-strong)] px-4 py-2 font-meta text-sm font-medium text-[var(--color-text)] transition-colors hover:bg-[var(--color-surface-hover)]"
                    >
                        Decline
                    </button>
                    <button
                        onClick={handleAccept}
                        className="min-h-11 flex-1 bg-[var(--color-accent)] px-4 py-2 font-meta text-sm font-medium text-[var(--color-accent-ink)] transition-colors hover:bg-[var(--color-accent-hover)]"
                    >
                        Accept
                    </button>
                </div>
            </div>
        </div>
    );
}
