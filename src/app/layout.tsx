import type { Metadata } from "next";
import type { CSSProperties } from "react";
import { connection } from "next/server";
import { DM_Mono, Geist, Geist_Mono, IBM_Plex_Sans } from "next/font/google";
import "./globals.css";
import "./experience.css";
import "./showcase.css";
import "./feedback.css";
import "./sky.css";
import "./pickers.css";
import Motion from "@/components/ui/Motion";
import { APP_METADATA } from "@/lib/constants";
import { socialImage } from "@/lib/seo";
import Providers from "./providers";
import DesignDevTool from "@/components/dev/DesignDevTool";
import { DESIGN_COLORS } from "@/lib/designColors";

const geist = Geist({
    subsets: ["latin"],
    display: "swap",
    variable: "--font-geist",
});

const geistMono = Geist_Mono({
    subsets: ["latin"],
    display: "swap",
    variable: "--font-geist-mono",
});

const ibmPlexSans = IBM_Plex_Sans({
    subsets: ["latin"],
    weight: ["400", "500", "600", "700"],
    display: "swap",
    variable: "--font-plex-sans",
});

// Closest Google Fonts match for ABC Favorit Mono (geometric, clean mono).
const favoritMono = DM_Mono({
    subsets: ["latin"],
    weight: ["400", "500"],
    display: "swap",
    variable: "--font-favorit-mono",
});

export const metadata: Metadata = {
    metadataBase: new URL(APP_METADATA.SITE_URL),
    title: {
        template: "%s | ReLU",
        default: "ReLU | AI/ML and DSA Student Club, Amrita Amaravathi",
    },
    openGraph: {
        type: "website",
        locale: "en_IN",
        siteName: "ReLU",
        title: "ReLU | AI/ML and DSA Student Club",
        description: APP_METADATA.SITE_DESCRIPTION,
        images: [socialImage],
    },
    twitter: {
        card: "summary_large_image",
        title: "ReLU | AI/ML and DSA Student Club",
        description: APP_METADATA.SITE_DESCRIPTION,
        images: [socialImage],
    },
};

export default async function RootLayout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    // Render every page per request so the CSP nonce from proxy.ts can be applied.
    await connection();
    return (
        <html
            lang="en"
            data-scroll-behavior="smooth"
            style={{ ...DESIGN_COLORS } as CSSProperties}
        >
            <body className={`${geist.variable} ${geistMono.variable} ${ibmPlexSans.variable} ${favoritMono.variable} font-sans`}>
                {process.env.NEXT_PUBLIC_RELU_PREVIEW === 'readonly' && (
                    <div className="preview-notice" role="note">Firebase preview · Live data · Editing disabled</div>
                )}
                <Motion />
                <Providers>
                    {children}
                    {process.env.NODE_ENV === 'development' && <DesignDevTool />}
                </Providers>
            </body>
        </html>
    );
}