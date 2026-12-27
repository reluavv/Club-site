"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { saveMessage } from "@/services/messages";
import { auth } from "@/lib/firebase";
import { onAuthStateChanged } from "firebase/auth";
import { Mail, MapPin, Send, Loader2, CheckCircle, AlertCircle, ArrowRight, ArrowUpRight } from "lucide-react";

export default function ContactPage() {
    // Signed-in visitors have nothing to sign up for, so the prompt is hidden.
    // Only the auth session is observed here — no profile/tenure reads.
    const [signedIn, setSignedIn] = useState(false);
    useEffect(() => onAuthStateChanged(auth, u => setSignedIn(!!u)), []);
    const [formData, setFormData] = useState({
        name: "",
        email: "",
        subject: "",
        message: ""
    });
    const [loading, setLoading] = useState(false);
    const [status, setStatus] = useState<'idle' | 'success' | 'error'>('idle');
    const [errorMessage, setErrorMessage] = useState("Failed to send message. Please try again later.");

    const sendAnother = useRef<HTMLButtonElement>(null);
    const nameField = useRef<HTMLInputElement>(null);
    const sent = useRef(false);
    useEffect(() => {
        if (status === 'success') {
            sent.current = true;
            sendAnother.current?.focus();
        } else if (sent.current) {
            sent.current = false;
            nameField.current?.focus();
        }
    }, [status]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setStatus('idle');

        // Client-side rate limiting: 60-second cooldown between submissions
        let lastSubmission: string | null = null;
        try { lastSubmission = localStorage.getItem('relu_contact_last_sent'); } catch { /* Storage disabled */ }
        if (lastSubmission) {
            const elapsed = Date.now() - parseInt(lastSubmission, 10);
            if (elapsed < 60000) {
                const remaining = Math.ceil((60000 - elapsed) / 1000);
                setErrorMessage(`Please wait ${remaining}s before sending another message.`);
                setStatus('error');
                setLoading(false);
                return;
            }
        }

        // Field length validation
        if (formData.name.length > 100 || formData.subject.length > 200 || formData.message.length > 2000) {
            setErrorMessage("Your message exceeds the allowed length (name ≤ 100, subject ≤ 200, message ≤ 2000 characters).");
            setStatus('error');
            setLoading(false);
            return;
        }

        try {
            await saveMessage(formData);
            try { localStorage.setItem('relu_contact_last_sent', Date.now().toString()); } catch { /* Storage disabled */ }
            setStatus('success');
            setFormData({ name: "", email: "", subject: "", message: "" });
        } catch (error) {
            console.error(error);
            setErrorMessage("Failed to send message. Please try again later.");
            setStatus('error');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="contact-page">
            <div className="contact-shell">
                <header className="contact-header">
                    <p className="eyebrow !text-left">Contact / 01</p>
                    <div className="contact-header-grid">
                        <h1 className="contact-title">Get in touch</h1>
                        <p className="contact-lead">
                            Questions about events, workshops, or joining the club? Send a message
                            or reach us directly by email.
                        </p>
                    </div>
                </header>

                <div className="contact-layout">
                    <div className="contact-aside">
                        <section className="contact-panel" aria-labelledby="contact-email-heading">
                            <div className="contact-panel-head">
                                <span className="contact-panel-icon"><Mail size={18} aria-hidden="true" /></span>
                                <div>
                                    <p className="contact-panel-index">01</p>
                                    <h2 id="contact-email-heading" className="contact-panel-title">Email</h2>
                                </div>
                            </div>
                            <p className="contact-panel-copy">For general inquiries and support.</p>
                            <div className="contact-links">
                                <a href="mailto:reluavv@gmail.com" className="contact-link">
                                    <span>reluavv@gmail.com</span>
                                    <ArrowUpRight size={14} aria-hidden="true" />
                                </a>
                                <a href="mailto:reluclub@av.amrita.edu" className="contact-link">
                                    <span>reluclub@av.amrita.edu</span>
                                    <ArrowUpRight size={14} aria-hidden="true" />
                                </a>
                            </div>
                        </section>

                        <section className="contact-panel" aria-labelledby="contact-location-heading">
                            <div className="contact-panel-head">
                                <span className="contact-panel-icon"><MapPin size={18} aria-hidden="true" /></span>
                                <div>
                                    <p className="contact-panel-index">02</p>
                                    <h2 id="contact-location-heading" className="contact-panel-title">Location</h2>
                                </div>
                            </div>
                            <p className="contact-panel-copy">
                                ReLU, Technical Club<br />
                                Amrita Vishwa Vidyapeetham<br />
                                Amaravathi Campus<br />
                                Andhra Pradesh, India
                            </p>
                        </section>

                        {!signedIn && (
                            <section className="contact-panel contact-panel-accent" aria-labelledby="contact-join-heading">
                                <p className="contact-panel-index">03</p>
                                <h2 id="contact-join-heading" className="contact-panel-title">Join the community</h2>
                                <p className="contact-panel-copy">
                                    Create an account with your college email to register for events and workshops.
                                </p>
                                <Link href="/auth/signup" className="contact-cta">
                                    <span>Get started</span>
                                    <ArrowRight size={16} aria-hidden="true" />
                                </Link>
                            </section>
                        )}
                    </div>

                    <div className="contact-form-wrap">
                        <div className="contact-form-head">
                            <p className="contact-panel-index">Message</p>
                            <h2 className="contact-form-title">Send a message</h2>
                        </div>

                        {status === 'success' && (
                            <div className="contact-success" role="status">
                                <CheckCircle size={40} className="text-[var(--color-success)]" aria-hidden="true" />
                                <h3 className="contact-success-title">Message sent</h3>
                                <p className="contact-success-copy">We&apos;ve received your message and will get back to you shortly.</p>
                                <button
                                    ref={sendAnother}
                                    onClick={() => setStatus('idle')}
                                    className="contact-secondary-btn"
                                >
                                    Send another
                                </button>
                            </div>
                        )}

                        <form hidden={status === 'success'} aria-label="Contact the club" aria-busy={loading} onSubmit={handleSubmit} className="contact-form">
                            <div className="contact-form-grid">
                                <div className="contact-field">
                                    <label htmlFor="contact-name" className="contact-label">Name</label>
                                    <input
                                        id="contact-name" ref={nameField} autoComplete="name"
                                        type="text"
                                        required
                                        maxLength={100}
                                        className="input contact-input"
                                        placeholder="Your full name"
                                        value={formData.name}
                                        onChange={e => setFormData({ ...formData, name: e.target.value })}
                                    />
                                </div>
                                <div className="contact-field">
                                    <label htmlFor="contact-email" className="contact-label">Email</label>
                                    <input
                                        id="contact-email" autoComplete="email"
                                        type="email"
                                        required
                                        className="input contact-input"
                                        placeholder="you@example.com"
                                        value={formData.email}
                                        onChange={e => setFormData({ ...formData, email: e.target.value })}
                                    />
                                </div>
                            </div>

                            <div className="contact-field">
                                <label htmlFor="contact-subject" className="contact-label">Subject</label>
                                <input
                                    id="contact-subject"
                                    type="text"
                                    required
                                    maxLength={200}
                                    className="input contact-input"
                                    placeholder="What&apos;s this about?"
                                    value={formData.subject}
                                    onChange={e => setFormData({ ...formData, subject: e.target.value })}
                                />
                            </div>

                            <div className="contact-field">
                                <label htmlFor="contact-message" className="contact-label">Message</label>
                                <textarea
                                    id="contact-message"
                                    required
                                    rows={6}
                                    maxLength={2000}
                                    className="input contact-input contact-textarea"
                                    placeholder="Tell us about it..."
                                    value={formData.message}
                                    onChange={e => setFormData({ ...formData, message: e.target.value })}
                                />
                            </div>

                            {status === 'error' && (
                                <div role="alert" className="contact-error">
                                    <AlertCircle size={18} className="shrink-0" aria-hidden="true" />
                                    <span>{errorMessage}</span>
                                </div>
                            )}

                            <div className="contact-form-actions">
                                <p className="contact-form-note">Response time varies during events and exams.</p>
                                <button type="submit" disabled={loading} className="contact-submit">
                                    {loading ? (
                                        <><Loader2 aria-hidden="true" className="animate-spin" size={16} /> Sending</>
                                    ) : (
                                        <>Send message <Send size={16} aria-hidden="true" /></>
                                    )}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            </div>
        </div>
    );
}
