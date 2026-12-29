"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { canOpen } from "@/lib/accessPolicy";
import {
    getAllowedAdminTools,
    highlightToolLabel,
    resolveAdminToolTarget,
    searchAdminTools,
    suggestedAdminTools,
    type AdminTool,
} from "@/lib/adminTools";
import { useAccess, useWorkspace } from "./Workspace";
import {
    hidePickerPopover,
    isFocusInside,
    scrollChildIntoView,
    showPickerPopover,
    useAnchoredPopover,
    useEscapeToClose,
    usePickerIds,
} from "@/components/ui/pickerShared";

const RECENT_KEY = "relu-admin-recent-tools-v1";

interface DisplaySection {
    label: string;
    items: AdminTool[];
}

export default function AdminSearch({ isExCore = false, onNavigate }: { isExCore?: boolean; onNavigate?: () => void }) {
    const router = useRouter();
    const base = useWorkspace();
    const account = useAccess();
    const ids = usePickerIds("admin-tool-search");

    const rootRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const panelRef = useRef<HTMLDivElement>(null);
    const listRef = useRef<HTMLDivElement>(null);

    const [query, setQuery] = useState("");
    const [open, setOpen] = useState(false);
    const [activeIndex, setActiveIndex] = useState(0);
    const [recentPaths, setRecentPaths] = useState<string[]>([]);
    const [isMac, setIsMac] = useState(true);

    const allowed = useMemo(
        () => getAllowedAdminTools({ scope: account.scope, isCTO: account.isCTO, permissions: account.permissions }, isExCore)
            // Double-check with the same route policy Workspace links enforce.
            .filter(tool => isExCore
                ? tool.path === "/ex-core/settings" || tool.path === "/profile"
                : canOpen(account, tool.path)),
        [account, isExCore],
    );

    const sections = useMemo<DisplaySection[]>(() => {
        const q = query.trim();
        if (!q) {
            const recent = recentPaths
                .map(path => allowed.find(tool => tool.path === path))
                .filter((tool): tool is AdminTool => Boolean(tool))
                .slice(0, 5);
            const recentSet = new Set(recent.map(t => t.path));
            const suggested = suggestedAdminTools(allowed, 8).filter(tool => !recentSet.has(tool.path)).slice(0, recent.length ? 5 : 7);
            const out: DisplaySection[] = [];
            if (recent.length) out.push({ label: "Recent", items: recent });
            if (suggested.length) out.push({ label: "Suggested", items: suggested });
            return out;
        }

        const ranked = searchAdminTools(q, allowed, 20).map(r => r.tool);
        const order: string[] = [];
        const byGroup = new Map<string, AdminTool[]>();
        for (const tool of ranked) {
            if (!byGroup.has(tool.group)) {
                order.push(tool.group);
                byGroup.set(tool.group, []);
            }
            byGroup.get(tool.group)!.push(tool);
        }
        return order.map(label => ({ label, items: byGroup.get(label)! }));
    }, [query, allowed, recentPaths]);

    const flatItems = useMemo(() => sections.flatMap(section => section.items), [sections]);
    const safeActive = flatItems.length ? Math.min(Math.max(activeIndex, 0), flatItems.length - 1) : -1;
    const activeOptionId = safeActive >= 0 ? `${ids.listId}-opt-${safeActive}` : undefined;

    useAnchoredPopover({ triggerRef: rootRef, panelRef, open, matchWidth: true });

    useEffect(() => {
        setIsMac(typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent));
        try {
            const raw = localStorage.getItem(RECENT_KEY);
            const parsed: unknown = raw ? JSON.parse(raw) : [];
            if (Array.isArray(parsed)) {
                setRecentPaths(parsed.filter((p): p is string => typeof p === "string").slice(0, 5));
            }
        } catch {
            // Storage unavailable (private mode) — recent tools are optional.
        }
    }, []);

    useLayoutScroll(activeIndex, open, listRef);

    const openPanel = () => {
        if (isExCore && allowed.length === 0) return;
        showPickerPopover(panelRef.current);
    };

    const closePanel = () => {
        hidePickerPopover(panelRef.current);
        setOpen(false);
    };

    useEscapeToClose(open, () => {
        closePanel();
        inputRef.current?.focus({ preventScroll: true });
    });

    // Global Cmd/Ctrl+K (and "/" on empty body focus) jumps straight to tool search.
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            const target = event.target as HTMLElement | null;
            const inEditable = Boolean(target?.closest('input, textarea, select, [contenteditable="true"]'));
            if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
                event.preventDefault();
                inputRef.current?.focus();
                inputRef.current?.select();
                openPanel();
            } else if (event.key === "/" && !inEditable && !event.metaKey && !event.ctrlKey && !event.altKey) {
                event.preventDefault();
                inputRef.current?.focus();
                openPanel();
            }
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    const navigate = (tool: AdminTool) => {
        const nextRecent = [tool.path, ...recentPaths.filter(p => p !== tool.path)].slice(0, 5);
        setRecentPaths(nextRecent);
        try {
            localStorage.setItem(RECENT_KEY, JSON.stringify(nextRecent));
        } catch {
            // Ignore storage write failures.
        }
        closePanel();
        setQuery("");
        onNavigate?.();
        router.push(resolveAdminToolTarget(base, tool.path));
    };

    const onInputKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
        switch (event.key) {
            case "ArrowDown":
                event.preventDefault();
                if (!open) {
                    openPanel();
                    setActiveIndex(0);
                } else if (flatItems.length) {
                    setActiveIndex(current => (current + 1) % flatItems.length);
                }
                return;
            case "ArrowUp":
                event.preventDefault();
                if (!open) {
                    openPanel();
                    setActiveIndex(Math.max(0, flatItems.length - 1));
                } else if (flatItems.length) {
                    setActiveIndex(current => (current - 1 + flatItems.length) % flatItems.length);
                }
                return;
            case "Enter":
                event.preventDefault();
                if (!open) {
                    openPanel();
                    return;
                }
                if (flatItems[safeActive >= 0 ? safeActive : 0]) {
                    navigate(flatItems[safeActive >= 0 ? safeActive : 0]);
                }
                return;
            case "Escape":
                if (!open && query) {
                    event.preventDefault();
                    event.stopPropagation();
                    setQuery("");
                }
                return;
            default:
                return;
        }
    };

    let runningIndex = -1;

    return (
        <div
            ref={rootRef}
            className={`admin-search${open ? " is-open" : ""}`}
            onBlurCapture={event => {
                if (event.relatedTarget && !isFocusInside(event.currentTarget, event.relatedTarget)) closePanel();
            }}
        >
            <div className="admin-search-field">
                <input
                    ref={inputRef}
                    id={ids.triggerId}
                    type="text"
                    role="combobox"
                    aria-label="Find an admin tool"
                    aria-autocomplete="list"
                    aria-expanded={open}
                    aria-controls={ids.listId}
                    aria-activedescendant={open ? activeOptionId : undefined}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="Find a tool…"
                    value={query}
                    onFocus={() => {
                        setActiveIndex(0);
                        openPanel();
                    }}
                    onChange={event => {
                        setQuery(event.target.value);
                        setActiveIndex(0);
                        if (!open) openPanel();
                    }}
                    onKeyDown={onInputKeyDown}
                />
                {query ? (
                    <button
                        type="button"
                        className="admin-search-clear"
                        aria-label="Clear tool search"
                        onClick={() => {
                            setQuery("");
                            setActiveIndex(0);
                            inputRef.current?.focus();
                            openPanel();
                        }}
                    >
                        <X size={14} aria-hidden="true" />
                    </button>
                ) : (
                    <kbd className="admin-search-kbd" aria-hidden="true">{isMac ? "⌘K" : "Ctrl K"}</kbd>
                )}
            </div>

            <div
                ref={panelRef}
                id={ids.popoverId}
                popover="auto"
                className="relu-picker-popover admin-search-popover"
                onToggle={event => {
                    const nextOpen = event.newState === "open";
                    setOpen(nextOpen);
                    if (nextOpen) setActiveIndex(current => (current >= 0 ? current : 0));
                }}
            >
                <div ref={listRef} id={ids.listId} role="listbox" aria-label="Matching admin tools" className="admin-search-results">
                    {sections.map(section => (
                        <div key={section.label} className="admin-search-section">
                            <p className="admin-search-group-label" aria-hidden="true">{section.label}</p>
                            {section.items.map(tool => {
                                runningIndex += 1;
                                const index = runningIndex;
                                const active = index === safeActive;
                                return (
                                    <button
                                        key={`${section.label}-${tool.path}`}
                                        id={`${ids.listId}-opt-${index}`}
                                        type="button"
                                        role="option"
                                        aria-selected={active}
                                        tabIndex={-1}
                                        data-index={index}
                                        className={`admin-search-option${active ? " is-active" : ""}`}
                                        onMouseDown={event => event.preventDefault()}
                                        onMouseMove={() => { if (activeIndex !== index) setActiveIndex(index); }}
                                        onClick={() => navigate(tool)}
                                    >
                                        <span className="admin-search-option-label">
                                            {highlightToolLabel(tool.label, query).map((segment, i) =>
                                                segment.match
                                                    ? <mark key={i}>{segment.text}</mark>
                                                    : <span key={i}>{segment.text}</span>,
                                            )}
                                        </span>
                                        <span className="admin-search-option-meta">{tool.path}</span>
                                    </button>
                                );
                            })}
                        </div>
                    ))}
                    {flatItems.length === 0 && (
                        <p className="admin-search-empty">No tool matches “{query.trim()}”.</p>
                    )}
                </div>
                <div className="admin-search-footer" aria-hidden="true">
                    <span>{flatItems.length} {flatItems.length === 1 ? "tool" : "tools"}</span>
                    <span className="admin-search-keys"><kbd>↑↓</kbd> <kbd>↵</kbd> <kbd>esc</kbd></span>
                </div>
            </div>
        </div>
    );
}

function useLayoutScroll(activeIndex: number, open: boolean, listRef: React.RefObject<HTMLDivElement | null>) {
    useEffect(() => {
        if (!open || activeIndex < 0 || !listRef.current) return;
        const item = listRef.current.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`);
        scrollChildIntoView(listRef.current, item);
    }, [activeIndex, open, listRef]);
}
