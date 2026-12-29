"use client";

import { useState, useEffect } from "react";
import Image from "@/components/ui/DeliveryImage";
import Modal from "@/components/ui/Modal";

interface AvatarSelectorProps {
    currentAvatar?: string;
    onSelect: (url: string) => void;
    onClose: () => void;
}

/** Square, neutral preset avatar picker inside a native top-layer <dialog>. */
export default function AvatarSelector({ currentAvatar, onSelect, onClose }: AvatarSelectorProps) {
    const [avatarsMap, setAvatarsMap] = useState<Record<string, string[]>>({});
    const [loading, setLoading] = useState(true);
    const [activeCategory, setActiveCategory] = useState<string>("");

    useEffect(() => {
        let cancelled = false;
        const fetchAvatars = async () => {
            try {
                const res = await fetch("/api/avatars");
                if (res.ok) {
                    const data = await res.json();
                    if (cancelled) return;
                    setAvatarsMap(data);
                    const categories = Object.keys(data);
                    if (categories.length > 0) {
                        let initialCategory = categories[0];
                        if (currentAvatar) {
                            const parts = currentAvatar.split("/");
                            if (parts.length > 3 && categories.includes(parts[2])) initialCategory = parts[2];
                        }
                        setActiveCategory(initialCategory);
                    }
                }
            } catch (error) {
                console.error("Failed to fetch avatars", error);
            } finally {
                if (!cancelled) setLoading(false);
            }
        };
        fetchAvatars();
        return () => { cancelled = true; };
    }, [currentAvatar]);

    const categories = Object.keys(avatarsMap);
    const list = avatarsMap[activeCategory] || [];

    return (
        <Modal onDismiss={onClose} label="Choose an avatar">
            <div className="flex max-h-[85dvh] w-full max-w-4xl flex-col overflow-hidden border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]">
                <div className="flex shrink-0 items-center justify-between border-b border-[var(--color-border)] px-5 py-4">
                    <div>
                        <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--color-text-muted)]">Avatar library</p>
                        <h2 className="mt-0.5 text-lg font-semibold tracking-tight">Choose avatar</h2>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        data-initial-focus=""
                        className="border border-[var(--color-border)] px-3 py-1.5 text-xs font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-surface)] hover:text-[var(--color-text)]"
                    >
                        Close
                    </button>
                </div>

                {loading ? (
                    <div className="grid min-h-[280px] place-items-center font-mono text-xs text-[var(--color-text-muted)]" role="status">
                        Loading avatars…
                    </div>
                ) : (
                    <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:h-[64dvh] md:flex-row">
                        <div
                            role="tablist"
                            aria-label="Avatar categories"
                            className="flex shrink-0 gap-px overflow-x-auto border-b border-[var(--color-border)] bg-[var(--color-border)] md:w-44 md:flex-col md:overflow-y-auto md:border-b-0 md:border-r"
                        >
                            {categories.map(cat => {
                                const active = activeCategory === cat;
                                return (
                                    <button
                                        key={cat}
                                        type="button"
                                        role="tab"
                                        aria-selected={active}
                                        onClick={() => setActiveCategory(cat)}
                                        className={`min-h-11 shrink-0 whitespace-nowrap px-3.5 py-2.5 text-left text-xs font-medium capitalize transition-colors md:w-full ${
                                            active
                                                ? "bg-[var(--color-surface-strong)] text-[var(--color-text)] shadow-[inset_2px_0_0_var(--color-accent)]"
                                                : "bg-[var(--color-bg)] text-[var(--color-text-muted)] hover:bg-[var(--color-surface)] hover:text-[var(--color-text)]"
                                        }`}
                                    >
                                        {cat}
                                    </button>
                                );
                            })}
                        </div>

                        <div className="flex-1 overflow-y-auto bg-[var(--color-bg)] p-4 custom-scrollbar">
                            {list.length === 0 ? (
                                <p className="py-16 text-center text-sm text-[var(--color-text-muted)]">No avatars in this category.</p>
                            ) : (
                                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5">
                                    {list.map((url, index) => {
                                        const selected = currentAvatar === url;
                                        return (
                                            <button
                                                key={url}
                                                type="button"
                                                aria-pressed={selected}
                                                aria-label={`Select ${activeCategory} avatar ${index + 1}${selected ? " (current)" : ""}`}
                                                onClick={() => { onSelect(url); onClose(); }}
                                                className={`group relative aspect-square overflow-hidden border transition-colors focus-visible:outline-2 focus-visible:outline-[var(--color-accent-hover)] ${
                                                    selected
                                                        ? "border-[var(--color-accent)] ring-1 ring-[var(--color-accent)]"
                                                        : "border-[var(--color-border)] hover:border-[var(--color-border-strong)]"
                                                }`}
                                            >
                                                <Image
                                                    src={url}
                                                    alt=""
                                                    fill
                                                    className="object-cover"
                                                    sizes="(max-width: 640px) 33vw, (max-width: 768px) 25vw, (max-width: 1024px) 20vw, 140px"
                                                />
                                                {selected && (
                                                    <span className="absolute right-0 top-0 bg-[var(--color-accent)] px-1.5 py-0.5 font-mono text-[9px] font-bold text-[#11140b]">
                                                        CURRENT
                                                    </span>
                                                )}
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    </div>
                )}
            </div>
        </Modal>
    );
}
