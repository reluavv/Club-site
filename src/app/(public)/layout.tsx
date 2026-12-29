"use client";

import { usePathname } from "next/navigation";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import CookieConsent from "@/components/ui/CookieConsent";

export default function PublicLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    const pathname = usePathname();
    const isSplitAuth = pathname === "/auth/login" || pathname === "/auth/signup";

    return (
        <>
            <a href="#main-content" className="skip-link">
                Skip to content
            </a>
            <Navbar />
            <main
                id="main-content"
                tabIndex={-1}
                className="relative flex min-h-svh flex-col"
            >
                {children}
            </main>
            {!isSplitAuth && <Footer />}
            <CookieConsent />
        </>
    );
}
