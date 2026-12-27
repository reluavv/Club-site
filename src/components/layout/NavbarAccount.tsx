"use client";

import Link from "next/link";
import Image from "@/components/ui/DeliveryImage";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useState, useEffect, useRef } from "react";
import { useAuth, useSignOut } from "@/lib/auth";
import { getAuthHeaders } from "@/lib/authHeaders";
import { LayoutDashboard, LogOut, UserRound, ChevronDown } from "lucide-react";
import { db } from "@/lib/firebase";
import { doc, onSnapshot } from "firebase/firestore";
import SeaOfSorrow from "@/components/layout/SeaOfSorrow";

const NotificationBell = dynamic(() => import("@/components/public/NotificationBell"));

function AccountMenu({ uid, initial, staff }: { uid: string; initial: string; staff: boolean }) {
    const signOut = useSignOut();
    const [avatar, setAvatar] = useState<string | null>(null);
    const [open, setOpen] = useState(false);
    const [access, setAccess] = useState<"checking" | "admin" | "member" | "login">("checking");
    const panel = useRef<HTMLDivElement>(null);
    const button = useRef<HTMLButtonElement>(null);
    useEffect(() => {
        if (staff) return;
        return onSnapshot(doc(db, "users", uid), snapshot => setAvatar(snapshot.data()?.photoURL || null), () => setAvatar(null));
    }, [staff, uid]);

    useEffect(() => {
        if (!open) return;
        const controller = new AbortController();
        const { signal } = controller;
        document.addEventListener("pointerdown", e => {
            if (!panel.current?.contains(e.target as Node)) setOpen(false);
        }, { signal });
        async function check() {
            try {
                const headers = await getAuthHeaders();
                if (!headers) throw new Error();
                const response = await fetch("/api/session?access=1", { headers, signal, cache: "no-store" });
                if (!response.ok) throw new Error();
                const { manage } = await response.json();
                if (!signal.aborted) setAccess(manage === true ? "admin" : "member");
            } catch {
                if (!signal.aborted) setAccess("login");
            }
        }
        if (staff) void check();
        return () => controller.abort();
    }, [open, staff]);

    return <>
        {!staff && <NotificationBell uid={uid} />}
        <div className="relative" ref={panel} onBlur={event => {
            if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
        }} onKeyDown={event => {
            if (event.key === "Escape") { setOpen(false); button.current?.focus(); }
        }}>
            <button ref={button} type="button" aria-label="Account options" aria-expanded={open}
                aria-controls="account-options" className="account-toggle" onClick={() => {
                    setAccess("checking"); setOpen(!open);
                }}>
                {!staff && avatar ? <Image src={avatar} alt="" width={32} height={32} className="size-8 rounded-full object-cover" />
                    : <span aria-hidden="true">{initial}</span>}
                <ChevronDown size={15} aria-hidden="true" />
            </button>
            <div id="account-options" hidden={!open} className="account-options">
                {!staff && <Link href="/profile" onClick={() => setOpen(false)}><UserRound size={17} />My Profile</Link>}
                {staff && access === "checking" && <p role="status">Checking access…</p>}
                {staff && access === "login" && <Link href="/auth/login">Sign in again</Link>}
                {staff && (access === "admin" || access === "member") && (
                    <a href="/api/session"><LayoutDashboard size={17} aria-hidden="true" />
                        {access === "admin" ? "Manage Club" : "Account Status"}
                    </a>
                )}
                <button type="button" onClick={async () => {
                    if (await signOut()) window.location.replace("/");
                }}><LogOut size={17} aria-hidden="true" />Sign out</button>
            </div>
        </div>
    </>;
}

export default function NavbarAccount() {
    const pathname = usePathname();
    const { user, profile, loading } = useAuth();
    if (loading) return <span className="w-20" aria-hidden="true" />;
    return (
        <div className="relative">
            {user ? (
                <AccountMenu key={`${pathname}:${user.uid}`} uid={user.uid} staff={profile?.uid === user.uid}
                    initial={user.email?.charAt(0).toUpperCase() || "U"} />
            ) : (
                <Link href="/auth/login" className="inline-flex min-h-11 items-center bg-[var(--color-accent)] px-4 font-meta text-sm font-medium text-[var(--color-accent-ink)] transition-colors hover:bg-[var(--color-accent-hover)] sm:px-6">Sign In</Link>
            )}
            <SeaOfSorrow />
        </div>
    );
}
