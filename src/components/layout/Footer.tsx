"use client";
import { useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight } from "lucide-react";
import FooterShader from "./FooterShader";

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

// Precomputed once at module load: fine pixel-dither dissolve on an 8px grid from
// the page bg (--color-bg) above into the raised footer bg (--color-bg-raised).
const PIXEL_CELL = 8;
const PIXEL_ROWS = 15; // 15 * 8 = 120px band height
const PIXEL_COLS = 640; // 640 * 8 = 5120px viewBox width (1:1 square pixels)
const BAYER_8 = [
     0, 32,  8, 40,  2, 34, 10, 42,
    48, 16, 56, 24, 50, 18, 58, 26,
    12, 44,  4, 36, 14, 46,  6, 38,
    60, 28, 52, 20, 62, 30, 54, 22,
     3, 35, 11, 43,  1, 33,  9, 41,
    51, 19, 59, 27, 49, 17, 57, 25,
    15, 47,  7, 39, 13, 45,  5, 37,
    63, 31, 55, 23, 61, 29, 53, 21,
];

function pixelHash(x: number, y: number) {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function buildPixelTransitionPath() {
    const filled: boolean[][] = [];
    for (let r = 0; r < PIXEL_ROWS; r++) {
        const row: boolean[] = [];
        for (let c = 0; c < PIXEL_COLS; c++) {
            // Solid page bg on the top row and solid footer bg on the bottom row.
            if (r === 0) { row.push(true); continue; }
            if (r === PIXEL_ROWS - 1) { row.push(false); continue; }
            const rowT = 1 - r / (PIXEL_ROWS - 1);
            const bayer = (BAYER_8[(r % 8) * 8 + (c % 8)] + 0.5) / 64;
            const jitter = pixelHash(c, r + 31) * 0.12;
            const horizon = (pixelHash(Math.floor(c / 4), 17) - 0.5) * 0.06;
            row.push(bayer * 0.88 + jitter < rowT + horizon);
        }
        filled.push(row);
    }

    // Merge horizontal runs into compact path subpaths (single <path> in the DOM).
    let d = "";
    for (let r = 0; r < PIXEL_ROWS; r++) {
        let c = 0;
        while (c < PIXEL_COLS) {
            if (!filled[r][c]) { c++; continue; }
            const start = c;
            while (c < PIXEL_COLS && filled[r][c]) c++;
            const x = start * PIXEL_CELL;
            const w = (c - start) * PIXEL_CELL;
            const y = r * PIXEL_CELL;
            d += `M${x} ${y}h${w}v${PIXEL_CELL}h-${w}z`;
        }
    }
    return d;
}

const PIXEL_TRANSITION_PATH = buildPixelTransitionPath();

export default function Footer() {
    const pathname = usePathname();
    const wordmarkRef = useRef<HTMLParagraphElement | null>(null);
    // Footer is not used by the admin app, which has its own chrome.
    if (pathname.startsWith("/admin")) return null;

    return (
        <>
        <div className="site-footer-pixel-transition" aria-hidden="true">
            <svg
                viewBox="0 0 5120 120"
                preserveAspectRatio="xMidYMid slice"
                shapeRendering="crispEdges"
                focusable="false"
            >
                <rect width="5120" height="120" fill="var(--color-bg-raised)" />
                <path d={PIXEL_TRANSITION_PATH} fill="var(--color-bg)" />
            </svg>
        </div>
        <footer className="site-footer">
            <FooterShader focusRef={wordmarkRef} />
            <div className="site-footer-stage">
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
                        <p ref={wordmarkRef} className="site-footer-giant">ReLU</p>
                    </div>
                </div>
            </div>
        </footer>
        </>
    );
}
