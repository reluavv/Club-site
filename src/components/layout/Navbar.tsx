"use client";

import Link from "next/link";
import Image from "@/components/ui/DeliveryImage";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useState, useEffect, useRef } from "react";
import { Book, Bot, ChevronDown, Code, GraduationCap, History, Home, Mail, Menu, Megaphone, Users, X } from "lucide-react";
import Modal from "@/components/ui/Modal";

const NavbarAccount = dynamic(() => import("@/components/layout/NavbarAccount"), {
    ssr: false, loading: () => <span className="w-20" aria-hidden="true" />,
});
const links = [
    { name: "Home", path: "/", icon: Home },
    { name: "About", path: "/about", icon: Users },
    { name: "Ex-Core", path: "/ex-core", icon: History },
    { name: "Events", path: "/events", icon: Megaphone },
    { name: "Alumni", path: "/alumni", icon: GraduationCap },
];
const contact = { name: "Contact", path: "/contact", icon: Mail };
const resources = [
    { name: "All Resources", path: "/resources", icon: Book },
    { name: "AI/ML", path: "/resources?category=AIML", icon: Bot },
    { name: "DSA", path: "/resources?category=DSA", icon: Code },
];

export default function Navbar() {
    const pathname = usePathname();
    const [mobileOpen, setMobileOpen] = useState(false);
    const [resourcesOpen, setResourcesOpen] = useState(false);
    const disclosure = useRef<HTMLDivElement>(null);
    const trigger = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        setMobileOpen(false);
        setResourcesOpen(false);
    }, [pathname]);

    useEffect(() => {
        if (!resourcesOpen && !mobileOpen) return;
        const breakpoint = window.matchMedia("(min-width: 1024px)");
        const close = () => {
            setMobileOpen(false);
            setResourcesOpen(false);
        };
        const outside = (event: PointerEvent) => {
            if (!disclosure.current?.contains(event.target as Node)) setResourcesOpen(false);
        };
        breakpoint.addEventListener("change", close);
        if (resourcesOpen) document.addEventListener("pointerdown", outside);
        return () => {
            breakpoint.removeEventListener("change", close);
            document.removeEventListener("pointerdown", outside);
        };
    }, [resourcesOpen, mobileOpen]);

    function current(path: string) {
        if (pathname === path) return "page";
        if (path !== "/" && pathname.startsWith(`${path}/`)) return "location";
        return undefined;
    }

    return (
        <header className="fixed inset-x-0 top-0 z-50 border-b border-[var(--color-border)] bg-[var(--color-bg)]">
            <nav aria-label="Main" className="relative mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-2 px-3 sm:px-5 uppercase lg:h-16 lg:gap-3 lg:px-8">
                <Link href="/" aria-label="ReLU home" className="inline-flex min-h-11 items-center">
                    <Image src="/images/light_text_logo.png" loading="eager" sizes="(max-width: 639px) 68px, 80px" width={80} height={37} alt="ReLU" className="w-[4.25rem] sm:w-20" />
                </Link>
                <div className="hidden items-center lg:flex">
                    {links.map(({ name, path }) => (
                        <Link key={path} href={path} aria-current={current(path)} className="nav-item">{name}</Link>
                    ))}
                    <div
                        ref={disclosure}
                        className="relative"
                        onBlur={(event) => {
                            if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setResourcesOpen(false);
                        }}
                        onKeyDown={(event) => {
                            if (event.key === "Escape" && resourcesOpen) {
                                setResourcesOpen(false);
                                trigger.current?.focus();
                            }
                        }}
                    >
                        <button
                            ref={trigger}
                            type="button"
                            onClick={() => setResourcesOpen((open) => !open)}
                            aria-expanded={resourcesOpen}
                            aria-controls="resources-menu"
                            aria-current={current("/resources")}
                            className="nav-item"
                        >
                            Resources <ChevronDown size={14} aria-hidden="true" className={resourcesOpen ? "rotate-180" : ""} />
                        </button>
                        <div hidden={!resourcesOpen} id="resources-menu" className="absolute left-1/2 top-full mt-2 max-h-[calc(100dvh-6rem)] w-52 -translate-x-1/2 overflow-y-auto border border-[var(--color-border)] bg-[var(--color-surface)] p-2 shadow-lg shadow-black/20">
                            {resources.map(({ name, path, icon: Icon }) => (
                                <Link key={path} href={path} onClick={() => setResourcesOpen(false)} className="nav-item w-full justify-start rounded-none">
                                    <Icon size={16} aria-hidden="true" /> {name}
                                </Link>
                            ))}
                        </div>
                    </div>
                    <Link href={contact.path} aria-current={current(contact.path)} className="nav-item">{contact.name}</Link>
                </div>
                <div className="ml-auto flex items-center justify-end gap-1 lg:ml-0 lg:min-w-28">
                    <NavbarAccount />
                    <button
                        type="button"
                        onClick={() => setMobileOpen(true)}
                        aria-label="Open menu"
                        aria-haspopup="dialog"
                        aria-expanded={mobileOpen}
                        className="grid size-11 place-items-center border border-[var(--color-border)] bg-transparent transition-colors hover:bg-[var(--color-surface-hover)] lg:hidden"
                    >
                        <Menu size={20} aria-hidden="true" />
                    </button>
                </div>
            </nav>
            {mobileOpen && (
                <Modal label="Navigation" onDismiss={() => setMobileOpen(false)} className="items-start justify-center p-0">
                    <nav aria-label="Mobile" className="min-h-dvh w-full border-b border-[var(--color-border)] bg-[var(--color-bg)] p-4 uppercase sm:p-6">
                        <div className="mb-6 flex items-center justify-between px-1">
                            <span className="font-semibold text-[var(--color-text)]">ReLU Club</span>
                            <button type="button" aria-label="Close menu" onClick={() => setMobileOpen(false)} className="grid size-11 place-items-center border border-[var(--color-border)] bg-transparent transition-colors hover:bg-[var(--color-surface-hover)]">
                                <X size={20} aria-hidden="true" />
                            </button>
                        </div>
                        <div className="grid gap-1 sm:grid-cols-2">
                            {[...links, contact, ...resources].map(({ name, path, icon: Icon }) => (
                                <Link key={path} href={path} aria-current={current(path)} onClick={() => setMobileOpen(false)} className="nav-item justify-start gap-3 rounded-none">
                                    <Icon size={17} aria-hidden="true" />{name}
                                </Link>
                            ))}
                        </div>
                    </nav>
                </Modal>
            )}
        </header>
    );
}
