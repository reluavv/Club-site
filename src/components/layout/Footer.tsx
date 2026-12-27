"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Linkedin, Instagram, ArrowUpRight } from "lucide-react";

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
            <div className="site-footer-inner">
                <div className="site-footer-brand">
                    <p className="site-footer-wordmark">ReLU</p>
                    <p className="site-footer-tagline">Refining Logic and Unleashing AI.</p>
                    <p className="site-footer-copy">
                        The AI/ML and DSA student club at Amrita Vishwa Vidyapeetham, Amaravathi.
                        Workshops, talks, and coding events for students.
                    </p>
                    <div className="site-footer-socials">
                        <a href="https://www.linkedin.com/company/reluavv/" target="_blank" rel="noopener noreferrer" aria-label="LinkedIn" className="site-footer-social">
                            <Linkedin size={18} aria-hidden="true" />
                        </a>
                        <a href="https://www.instagram.com/relu_avv/" target="_blank" rel="noopener noreferrer" aria-label="Instagram" className="site-footer-social">
                            <Instagram size={18} aria-hidden="true" />
                        </a>
                    </div>
                </div>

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
                    <p className="site-footer-label">Contact</p>
                    <ul className="site-footer-list">
                        <li>
                            <span className="site-footer-text">Amrita Vishwa Vidyapeetham,<br />Amaravathi Campus</span>
                        </li>
                        <li>
                            <a href="mailto:reluavv@gmail.com" className="site-footer-link site-footer-link-mail">
                                <span>reluavv@gmail.com</span>
                                <ArrowUpRight size={14} aria-hidden="true" />
                            </a>
                        </li>
                        <li>
                            <a href="mailto:reluclub@av.amrita.edu" className="site-footer-link site-footer-link-mail">
                                <span>reluclub@av.amrita.edu</span>
                                <ArrowUpRight size={14} aria-hidden="true" />
                            </a>
                        </li>
                    </ul>
                    <p className="site-footer-label site-footer-label-spaced">Legal</p>
                    <ul className="site-footer-list">
                        {legal.map((item) => (
                            <li key={item.href}>
                                <Link href={item.href} className="site-footer-link">{item.label}</Link>
                            </li>
                        ))}
                    </ul>
                </div>
            </div>

            <div className="site-footer-bottom">
                <p className="site-footer-meta">&copy; {new Date().getFullYear()} ReLU Club</p>
                <p className="site-footer-meta">Amaravathi, India</p>
                <a href="#main-content" className="site-footer-top">Back to top</a>
            </div>
        </footer>
        </>
    );
}
