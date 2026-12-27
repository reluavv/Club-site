import type { Metadata } from "next";
import { connection } from "next/server";
import localFont from "next/font/local";
import "./globals.css";
import "./experience.css";
import "./showcase.css";
import "./feedback.css";
import "./sky.css";
import Motion from "@/components/ui/Motion";
import { APP_METADATA } from "@/lib/constants";
import Providers from "./providers";


const outfit = localFont({ src: "../../node_modules/@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2", display: "swap", weight: "100 900", variable: "--font-outfit" });
const spaceGrotesk = localFont({ src: "../../node_modules/@fontsource-variable/space-grotesk/files/space-grotesk-latin-wght-normal.woff2", display: "swap", weight: "300 700", variable: "--font-space" });

export const metadata: Metadata = {
    metadataBase: new URL(APP_METADATA.SITE_URL),
    title: {
        template: "%s | ReLU",
        default: "ReLU | AI/ML and DSA Student Club, Amrita Amaravathi",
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
        <html lang="en" data-scroll-behavior="smooth">
            <body className={`${outfit.variable} ${spaceGrotesk.variable} font-sans`}>
                {process.env.NEXT_PUBLIC_RELU_PREVIEW === 'readonly' && (
                    <div className="preview-notice" role="note">Firebase preview · Live data · Editing disabled</div>
                )}
                <Motion />
                <Providers>
                    {children}
                </Providers>
            </body>
        </html>
    );
}