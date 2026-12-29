"use client";

import {
    useCallback,
    useEffect,
    useId,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
    type AriaAttributes,
    type FocusEventHandler,
    type RefObject,
} from "react";
import {
    formatTimeDisplay,
    isValidTime24,
    pad2,
    partsToTime24,
    time24ToParts,
    type TimeParts,
} from "@/lib/pickerUtils";

export interface SharedPickerProps {
    id?: string;
    name?: string;
    className?: string;
    size?: "sm" | "md";
    disabled?: boolean;
    required?: boolean;
    min?: string;
    max?: string;
    placeholder?: string;
    hour12?: boolean;
    onBlur?: FocusEventHandler<HTMLElement>;
    "aria-label"?: string;
    "aria-labelledby"?: string;
    "aria-describedby"?: string;
    "aria-invalid"?: AriaAttributes["aria-invalid"];
    "aria-required"?: AriaAttributes["aria-required"];
}

export function usePickerIds(idProp?: string) {
    const reactId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
    const base = idProp || `relu-p-${reactId}`;
    return useMemo(() => ({
        triggerId: base,
        popoverId: `${base}-popover`,
        listId: `${base}-list`,
        errorId: `${base}-picker-error`,
    }), [base]);
}

function isPopoverOpen(panel: HTMLElement | null): boolean {
    if (!panel) return false;
    try {
        return panel.matches(":popover-open");
    } catch {
        return false;
    }
}

export function showPickerPopover(panel: HTMLElement | null) {
    if (!panel || isPopoverOpen(panel)) return;
    try {
        panel.showPopover();
    } catch {
        // Popover unsupported or already detached; ignore gracefully.
    }
}

export function hidePickerPopover(panel: HTMLElement | null) {
    if (!panel || !isPopoverOpen(panel)) return;
    try {
        panel.hidePopover();
    } catch {
        // Ignore teardown races.
    }
}

/** Scrolls an item inside its own scroll container without moving the page/modal. */
export function scrollChildIntoView(container: HTMLElement | null, child: HTMLElement | null | undefined, center = false) {
    if (!container || !child) return;
    const cRect = container.getBoundingClientRect();
    const elRect = child.getBoundingClientRect();
    if (center) {
        container.scrollTop += (elRect.top - cRect.top) - (container.clientHeight - elRect.height) / 2;
        return;
    }
    if (elRect.top < cRect.top) {
        container.scrollTop += elRect.top - cRect.top;
    } else if (elRect.bottom > cRect.bottom) {
        container.scrollTop += elRect.bottom - cRect.bottom;
    }
}

export function isFocusInside(root: HTMLElement, target: EventTarget | null): boolean {
    return target instanceof Node && root.contains(target);
}

/**
 * Handles Escape in the capture phase while a picker popover is open so neither
 * an enclosing <dialog> nor document-level modal listeners close underneath it.
 */
export function useEscapeToClose(open: boolean, onClose: () => void) {
    const handlerRef = useRef(onClose);
    useEffect(() => {
        handlerRef.current = onClose;
    }, [onClose]);
    useEffect(() => {
        if (!open) return;
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation();
            handlerRef.current();
        };
        window.addEventListener("keydown", onKeyDown, true);
        return () => window.removeEventListener("keydown", onKeyDown, true);
    }, [open]);
}

interface AnchoredOptions {
    triggerRef: RefObject<HTMLElement | null>;
    panelRef: RefObject<HTMLDivElement | null>;
    open: boolean;
    matchWidth?: boolean;
    align?: "left" | "right";
}

/** Positions a top-layer popover against its trigger and flips above when short on space. */
export function useAnchoredPopover({ triggerRef, panelRef, open, matchWidth = false, align = "left" }: AnchoredOptions) {
    const positionPanel = useCallback(() => {
        const trigger = triggerRef.current;
        const panel = panelRef.current;
        if (!trigger || !panel || !isPopoverOpen(panel)) return;

        const rect = trigger.getBoundingClientRect();
        const margin = 8;
        const gap = 4;
        const vw = window.innerWidth;
        const vh = window.innerHeight;

        panel.style.maxHeight = "";
        if (matchWidth) {
            panel.style.width = `${Math.round(rect.width)}px`;
        } else {
            panel.style.width = "";
        }

        const naturalHeight = panel.offsetHeight;
        const spaceBelow = vh - rect.bottom - gap - margin;
        const spaceAbove = rect.top - gap - margin;
        const openUp = naturalHeight > spaceBelow && spaceAbove > spaceBelow;
        const available = openUp ? spaceAbove : spaceBelow;

        if (available > 0 && naturalHeight > available) {
            panel.style.maxHeight = `${Math.max(120, Math.floor(available))}px`;
        }

        const height = panel.offsetHeight || naturalHeight;
        let top = openUp ? rect.top - gap - height : rect.bottom + gap;
        if (available <= 0) top = Math.max(margin, (vh - height) / 2);
        top = Math.max(margin, Math.min(top, vh - height - margin));

        const width = panel.offsetWidth;
        const rawLeft = align === "right" ? rect.right - width : rect.left;
        const left = Math.max(margin, Math.min(rawLeft, vw - width - margin));

        panel.style.top = `${Math.round(top)}px`;
        panel.style.left = `${Math.round(left)}px`;
        panel.dataset.placement = openUp ? "top" : "bottom";
        panel.dataset.positioned = "true";
    }, [triggerRef, panelRef, matchWidth, align]);

    useLayoutEffect(() => {
        if (!open) return;
        const panel = panelRef.current;
        positionPanel();

        let frame = 0;
        const schedulePosition = () => {
            if (frame) cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => {
                frame = 0;
                positionPanel();
            });
        };

        window.addEventListener("resize", schedulePosition);
        window.addEventListener("scroll", schedulePosition, true);
        let observer: ResizeObserver | null = null;
        if (typeof ResizeObserver !== "undefined" && triggerRef.current) {
            observer = new ResizeObserver(schedulePosition);
            observer.observe(triggerRef.current);
        }

        return () => {
            if (frame) cancelAnimationFrame(frame);
            window.removeEventListener("resize", schedulePosition);
            window.removeEventListener("scroll", schedulePosition, true);
            observer?.disconnect();
            if (panel) delete panel.dataset.positioned;
        };
    }, [open, positionPanel, triggerRef, panelRef]);

    return positionPanel;
}

interface FormValidatorEntry {
    validate: () => string;
    onInvalid: (message: string) => void;
    focus: () => void;
    trigger: HTMLElement | null;
}

interface FormRegistry {
    entries: Map<symbol, FormValidatorEntry>;
    dispose: () => void;
}

const formRegistries = new WeakMap<HTMLFormElement, FormRegistry>();

/**
 * Native `required` validation for a custom trigger button. A hidden input is
 * barred from constraint validation, so a single capture-phase submit listener
 * per form blocks invalid submissions before React's onSubmit runs, surfaces
 * every invalid picker's message, focuses the first one in DOM order, and
 * respects `noValidate` forms (which run their own JS validation).
 */
export function usePickerFormValidation({
    hiddenInputRef,
    triggerRef,
    getError,
}: {
    hiddenInputRef: RefObject<HTMLInputElement | null>;
    triggerRef: RefObject<HTMLElement | null>;
    getError: () => string;
}) {
    const [formError, setFormError] = useState("");
    const getErrorRef = useRef(getError);
    useEffect(() => {
        getErrorRef.current = getError;
    });
    const currentError = getError();

    useEffect(() => {
        if (!currentError) setFormError("");
    }, [currentError]);

    useEffect(() => {
        const form = hiddenInputRef.current?.form;
        if (!form) return;

        let registry = formRegistries.get(form);
        if (!registry) {
            const entries = new Map<symbol, FormValidatorEntry>();
            const onSubmit = (event: Event) => {
                if (form.noValidate) return;
                const ordered = [...entries.values()].sort((a, b) => {
                    if (!a.trigger || !b.trigger || a.trigger === b.trigger) return 0;
                    return a.trigger.compareDocumentPosition(b.trigger) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
                });
                const failures = ordered
                    .map(entry => ({ entry, message: entry.validate() }))
                    .filter(item => Boolean(item.message));
                if (!failures.length) return;
                event.preventDefault();
                event.stopPropagation();
                for (const failure of failures) failure.entry.onInvalid(failure.message);
                failures[0].entry.focus();
            };
            registry = {
                entries,
                dispose: () => form.removeEventListener("submit", onSubmit, true),
            };
            formRegistries.set(form, registry);
            form.addEventListener("submit", onSubmit, true);
        }

        const key = Symbol("picker-validator");
        registry.entries.set(key, {
            validate: () => getErrorRef.current(),
            onInvalid: message => setFormError(message),
            focus: () => triggerRef.current?.focus(),
            trigger: triggerRef.current,
        });

        return () => {
            const current = formRegistries.get(form);
            if (!current) return;
            current.entries.delete(key);
            if (current.entries.size === 0) {
                current.dispose();
                formRegistries.delete(form);
            }
        };
    }, [hiddenInputRef, triggerRef]);

    return { formError, setFormError };
}

interface TimeColumnsProps {
    value: string;
    onChange: (time24: string) => void;
    hour12?: boolean;
    open: boolean;
    idPrefix: string;
    labelPrefix?: string;
    autoFocusOnOpen?: boolean;
}

const HOURS_12 = Array.from({ length: 12 }, (_, i) => pad2(i + 1));
const HOURS_24 = Array.from({ length: 24 }, (_, i) => pad2(i));
const MINUTES = Array.from({ length: 60 }, (_, i) => pad2(i));

/** Minima-inspired hour / minute / meridiem column picker. Emits 24-hour "HH:mm". */
export function TimeColumns({ value, onChange, hour12 = true, open, idPrefix, labelPrefix, autoFocusOnOpen = false }: TimeColumnsProps) {
    const columnRefs = useRef<(HTMLDivElement | null)[]>([]);
    const hasValue = isValidTime24(value);
    const now = useMemo(() => new Date(), [open]); // eslint-disable-line react-hooks/exhaustive-deps
    const parts = time24ToParts(value, { hour: now.getHours(), minute: 0 }, hour12);
    const partsRef = useRef(parts);
    useEffect(() => {
        partsRef.current = parts;
    }, [parts]);
    const fallback = time24ToParts("", { hour: now.getHours(), minute: 0 }, hour12);
    const hours = hour12 ? HOURS_12 : HOURS_24;

    useLayoutEffect(() => {
        if (!open) return;
        columnRefs.current.forEach((col, index) => {
            if (!col) return;
            const selected = col.querySelector<HTMLElement>('[data-selected="true"]');
            const fallbackEl = col.querySelector<HTMLElement>('[data-fallback="true"]');
            const target = hasValue ? (selected || fallbackEl) : fallbackEl;
            scrollChildIntoView(col, target || col.querySelector<HTMLElement>('[role="option"]'), true);
            // Only center on initial open; column keyboard movement handles its own scrolling.
            void index;
        });
        if (autoFocusOnOpen) {
            const firstCol = columnRefs.current[0];
            const target = firstCol?.querySelector<HTMLElement>('[data-selected="true"]')
                || firstCol?.querySelector<HTMLElement>('[data-fallback="true"]');
            target?.focus({ preventScroll: true });
        }
    }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

    const pick = (key: keyof TimeParts, itemValue: string) => {
        const nextParts = { ...partsRef.current, [key]: itemValue };
        partsRef.current = nextParts;
        onChange(partsToTime24(nextParts, hour12));
    };

    const onColumnKeyDown = (event: React.KeyboardEvent<HTMLDivElement>, key: keyof TimeParts, items: string[]) => {
        if (event.key === "Escape" || event.key === "Tab") return;
        const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button[role="option"]:not(:disabled)'));
        if (!buttons.length) return;
        const focusedIndex = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const currentIndex = focusedIndex >= 0 ? focusedIndex : items.indexOf(parts[key]);
        let nextIndex: number | null = null;
        if (event.key === "ArrowDown") nextIndex = Math.min(items.length - 1, (currentIndex < 0 ? -1 : currentIndex) + 1);
        else if (event.key === "ArrowUp") nextIndex = Math.max(0, currentIndex < 0 ? 0 : currentIndex - 1);
        else if (event.key === "Home") nextIndex = 0;
        else if (event.key === "End") nextIndex = items.length - 1;
        else if (event.key === "PageDown") nextIndex = Math.min(items.length - 1, Math.max(0, currentIndex) + 5);
        else if (event.key === "PageUp") nextIndex = Math.max(0, (currentIndex < 0 ? 0 : currentIndex) - 5);

        if (nextIndex !== null) {
            event.preventDefault();
            const nextButton = buttons[nextIndex];
            nextButton?.focus({ preventScroll: true });
            scrollChildIntoView(event.currentTarget, nextButton, true);
            if (nextButton?.dataset.value) pick(key, nextButton.dataset.value);
        } else if (event.key === "Enter" || event.key === " ") {
            // Prevent implicit form submission from within a picker panel.
            event.preventDefault();
            const focused = buttons[focusedIndex >= 0 ? focusedIndex : 0];
            if (focused?.dataset.value) pick(key, focused.dataset.value);
        }
    };

    const columns: { key: keyof TimeParts; label: string; heading: string; items: string[]; current: string }[] = [
        { key: "hour", label: "Hour", heading: hour12 ? "Hr" : "Hour", items: hours, current: parts.hour },
        { key: "minute", label: "Minute", heading: "Min", items: MINUTES, current: parts.minute },
        ...(hour12 ? [{ key: "period" as const, label: "AM or PM", heading: "AM/PM", items: ["AM", "PM"], current: parts.period }] : []),
    ];

    return (
        <div className={`relu-timepanel${hour12 ? "" : " is-24h"}`} role="group" aria-label={labelPrefix ? `${labelPrefix} time` : "Time"}>
            <div className="relu-time-head" aria-hidden="true">
                {columns.map(col => <span key={col.key}>{col.heading}</span>)}
            </div>
            <div className="relu-time-cols">
                {columns.map((col, colIndex) => (
                    <div
                        key={col.key}
                        id={`${idPrefix}-${col.key}`}
                        ref={el => { columnRefs.current[colIndex] = el; }}
                        role="listbox"
                        aria-label={col.label}
                        className="relu-time-col"
                        onKeyDown={e => onColumnKeyDown(e, col.key, col.items)}
                    >
                        {col.items.map(item => {
                            const selected = hasValue && col.current === item;
                            const fallbackItem = item === fallback[col.key];
                            return (
                                <button
                                    key={item}
                                    id={`${idPrefix}-${col.key}-${item}`}
                                    type="button"
                                    role="option"
                                    aria-selected={selected}
                                    aria-label={`${col.label} ${item}`}
                                    data-value={item}
                                    data-selected={selected ? "true" : undefined}
                                    data-fallback={fallbackItem ? "true" : undefined}
                                    tabIndex={selected || (!hasValue && item === col.current) ? 0 : -1}
                                    className="relu-time-item"
                                    onClick={() => pick(col.key, item)}
                                >
                                    {item}
                                </button>
                            );
                        })}
                    </div>
                ))}
            </div>
            <div className="sr-only" aria-live="polite">
                {hasValue ? formatTimeDisplay(value, hour12) : "No time selected"}
            </div>
        </div>
    );
}
