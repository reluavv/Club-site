"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight } from "lucide-react";
import { organicDitherPaths } from "@/lib/ditherPattern";

const nav = [
    { href: "/about", label: "Team" },
    { href: "/events", label: "Events" },
    { href: "/resources", label: "Resources" },
    { href: "/alumni", label: "Alumni" },
    { href: "/contact", label: "Contact" },
];

const legal = [
    { href: "/privacy", label: "Privacy Policy" },
    { href: "/terms", label: "Terms of Service" },
];

// Precomputed once at module load: organic Bayer-dither clouds around bottom-right wordmark.
const PATCH_MAIN = organicDitherPaths({
    width: 900,
    height: 500,
    step: 6,
    seed: 3,
    blobs: [
        { x: 0.76, y: 0.7, rx: 0.17, ry: 0.22, weight: 1.12, rot: -0.2 },
        { x: 0.93, y: 0.52, rx: 0.12, ry: 0.2, weight: 1.0, rot: 0.35 },
        { x: 0.58, y: 0.86, rx: 0.12, ry: 0.11, weight: 0.9, rot: 0.1 },
    ],
});

const PATCH_DRIFT = organicDitherPaths({
    width: 900,
    height: 500,
    step: 6,
    seed: 11,
    blobs: [
        { x: 0.48, y: 0.6, rx: 0.14, ry: 0.14, weight: 0.88, rot: -0.5 },
        { x: 0.32, y: 0.42, rx: 0.09, ry: 0.1, weight: 0.72, rot: 0.4 },
    ],
});

export default function Footer() {
    const pathname = usePathname();
    // Footer is not used by the admin app, which has its own chrome.
    if (pathname.startsWith("/admin")) return null;

    return (
        <>
        <div className="home-team-dither site-footer-dither" aria-hidden="true">
            <span /><span /><span /><span /><span /><span />
        </div>
        <footer className="site-footer">
            <div className="site-footer-stage">
                <svg
                    className="site-footer-dither-field"
                    viewBox="0 0 900 500"
                    preserveAspectRatio="xMaxYMax slice"
                    aria-hidden="true"
                    focusable="false"
                >
                    {/* Drifting outer dither wisps */}
                    <path d={PATCH_DRIFT.soft} fill="none" stroke="var(--color-accent)" strokeWidth={2.2} strokeLinecap="round" opacity={0.12} />
                    <path d={PATCH_DRIFT.core} fill="none" stroke="var(--color-accent)" strokeWidth={2.6} strokeLinecap="round" opacity={0.2} />
                    {/* Main organic cloud hugging the giant wordmark */}
                    <path d={PATCH_MAIN.soft} fill="none" stroke="var(--color-text-secondary)" strokeWidth={2.1} strokeLinecap="round" opacity={0.14} />
                    <path d={PATCH_MAIN.core} fill="none" stroke="var(--color-accent-hover)" strokeWidth={2.7} strokeLinecap="round" opacity={0.28} />
                </svg>

                <div className="site-footer-links-block">
                    <p className="site-footer-brand-line">ReLU Club</p>
                    <p className="site-footer-tagline">Refining Logic and Unleashing AI.</p>

                    <div className="site-footer-link-cols">
                        <div className="site-footer-col">
                            <p className="site-footer-label">Navigate</p>
                            <ul className="site-footer-list">
                                {nav.map((item) => (
                                    <li key={item.href}>
                                        <Link href={item.href} className="site-footer-link">{item.label}</Link>
                                    </li>
                                ))}
                            </ul>
                        </div>

                        <div className="site-footer-col">
                            <p className="site-footer-label">Connect</p>
                            <ul className="site-footer-list">
                                <li>
                                    <a href="https://www.linkedin.com/company/reluavv/" target="_blank" rel="noopener noreferrer" className="site-footer-link site-footer-link-mail">
                                        <span>LinkedIn</span>
                                        <ArrowUpRight size={13} aria-hidden="true" />
                                    </a>
                                </li>
                                <li>
                                    <a href="https://www.instagram.com/relu_avv/" target="_blank" rel="noopener noreferrer" className="site-footer-link site-footer-link-mail">
                                        <span>Instagram</span>
                                        <ArrowUpRight size={13} aria-hidden="true" />
                                    </a>
                                </li>
                                <li>
                                    <a href="mailto:reluavv@gmail.com" className="site-footer-link site-footer-link-mail">
                                        <span>reluavv@gmail.com</span>
                                        <ArrowUpRight size={13} aria-hidden="true" />
                                    </a>
                                </li>
                                <li>
                                    <a href="mailto:reluclub@av.amrita.edu" className="site-footer-link site-footer-link-mail">
                                        <span>reluclub@av.amrita.edu</span>
                                        <ArrowUpRight size={13} aria-hidden="true" />
                                    </a>
                                </li>
                            </ul>
                        </div>

                        <div className="site-footer-col">
                            <p className="site-footer-label">Legal</p>
                            <ul className="site-footer-list">
                                {legal.map((item) => (
                                    <li key={item.href}>
                                        <Link href={item.href} className="site-footer-link">{item.label}</Link>
                                    </li>
                                ))}
                            </ul>
                            <p className="site-footer-campus">Amrita Vishwa Vidyapeetham,<br />Amaravathi Campus</p>
                        </div>
                    </div>
                </div>

                <div className="site-footer-end">
                    <div className="site-footer-meta-bar">
                        <p className="site-footer-meta">&copy; {new Date().getFullYear()} ReLU Club</p>
                        <p className="site-footer-meta">Amaravathi, India</p>
                        <a href="#main-content" className="site-footer-top">Back to top ↑</a>
                    </div>
                    <div className="site-footer-wordmark-row">
                        <p className="site-footer-giant">ReLU</p>
                    </div>
                </div>
            </div>
        </footer>
        </>
    );
}
