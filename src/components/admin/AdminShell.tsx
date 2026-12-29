"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { useAuth } from "@/lib/auth";
import Modal from "@/components/ui/Modal";
import Sidebar from "./Sidebar";

export default function AdminShell({ children }: { children: React.ReactNode }) {
    const { user, profile, loading } = useAuth();
    const pathname = usePathname();
    const [open, setOpen] = useState(false);
    const [desktop, setDesktop] = useState(false);

    useEffect(() => {
        const breakpoint = window.matchMedia("(min-width: 1024px)");
        const sync = () => {
            setDesktop(breakpoint.matches);
            setOpen(false);
        };
        sync();
        breakpoint.addEventListener("change", sync);
        return () => breakpoint.removeEventListener("change", sync);
    }, []);

    useEffect(() => { setOpen(false); }, [pathname]);

    if (profile?.status === "onboarding" || profile?.role === "pending" || !user || !profile || loading) {
        return <main className="relu-admin min-h-dvh bg-[var(--color-bg)] text-[var(--color-text)]">{children}</main>;
    }

    return (
        <div className="flex min-h-dvh bg-[var(--color-bg)] text-[var(--color-text)]">
            <a href="#admin-content" className="skip-link">Skip to content</a>
            <div className="sticky top-0 hidden h-dvh w-64 shrink-0 border-r border-[var(--color-border)] lg:block">
                {desktop && <Sidebar profile={profile} email={user.email} />}
            </div>
            <div className="min-w-0 flex-1">
                <header className="admin-mobile-header sticky top-0 z-40 flex items-center justify-between border-b px-4 py-2.5 lg:hidden">
                    <span className="min-w-0 truncate text-base font-semibold tracking-tight">ReLU <span className="text-[var(--color-accent-hover)]">{profile.displayName}</span></span>
                    <button
                        type="button"
                        aria-label="Open navigation"
                        aria-expanded={open}
                        aria-haspopup="dialog"
                        onClick={() => setOpen(true)}
                        className="admin-icon-btn ml-2 size-11 shrink-0"
                    >
                        <Menu size={20} aria-hidden="true" />
                    </button>
                </header>
                {open && !desktop && (
                    <Modal label="Account navigation" onDismiss={() => setOpen(false)} className="justify-start pr-8">
                        <Sidebar profile={profile} email={user.email} onClose={() => setOpen(false)} />
                    </Modal>
                )}
                <main id="admin-content" tabIndex={-1} className="mx-auto w-full max-w-[1440px] min-w-0 px-5 py-6 sm:px-8 sm:py-8 xl:px-12">
                    {children}
                </main>
            </div>
        </div>
    );
}
