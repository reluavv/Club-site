"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
    MONTH_NAMES,
    MONTH_NAMES_SHORT,
    WEEKDAY_LABELS,
    addMonths,
    buildCalendarCells,
    formatDateLong,
    formatIsoDate,
    getTodayIso,
    isDateDisabled,
    isMonthOutOfRange,
    daysInMonth,
    isValidIsoDate,
    parseIsoDate,
    shiftIsoDate,
} from "@/lib/pickerUtils";

interface CalendarGridProps {
    value: string;
    onSelect: (iso: string) => void;
    min?: string;
    max?: string;
    open: boolean;
    idPrefix: string;
    autoFocusOnOpen?: boolean;
}

type ViewMode = "days" | "months" | "years";

function resolveView(value: string, min?: string, max?: string) {
    const parsed = parseIsoDate(value);
    if (parsed) return { year: parsed.year, month: parsed.month };
    let today = getTodayIso();
    if (min && isValidIsoDate(min) && today < min) today = min;
    if (max && isValidIsoDate(max) && today > max) today = max;
    const p = parseIsoDate(today)!;
    return { year: p.year, month: p.month };
}

export default function CalendarGrid({
    value,
    onSelect,
    min,
    max,
    open,
    idPrefix,
    autoFocusOnOpen = true,
}: CalendarGridProps) {
    const initial = useMemo(() => resolveView(value, min, max), [value, min, max]);
    const [viewYear, setViewYear] = useState(initial.year);
    const [viewMonth, setViewMonth] = useState(initial.month);
    const [viewMode, setViewMode] = useState<ViewMode>("days");
    const [focusIso, setFocusIso] = useState(() => value && isValidIsoDate(value) ? value : formatIsoDate(initial.year, initial.month, 1));
    const gridRef = useRef<HTMLDivElement>(null);
    const titleRef = useRef<HTMLButtonElement>(null);
    const focusAfterRenderRef = useRef<string | null>(null);
    const focusTitleAfterRenderRef = useRef(false);
    const wasOpenRef = useRef(false);
    const prevValueRef = useRef(value);

    const todayIso = getTodayIso();

    // Reset view each time the popover opens.
    useLayoutEffect(() => {
        if (open && !wasOpenRef.current) {
            const next = resolveView(value, min, max);
            setViewYear(next.year);
            setViewMonth(next.month);
            setViewMode("days");
            const targetIso = value && isValidIsoDate(value) ? value : formatIsoDate(next.year, next.month, 1);
            setFocusIso(targetIso);
            focusAfterRenderRef.current = targetIso;
        }
        wasOpenRef.current = open;
    }, [open, value, min, max]);

    // External value updates (e.g. "Today"/"Now") move the visible month, without stealing focus.
    useEffect(() => {
        if (open && prevValueRef.current !== value && value && isValidIsoDate(value)) {
            const next = parseIsoDate(value)!;
            setViewYear(next.year);
            setViewMonth(next.month);
            setViewMode("days");
            setFocusIso(value);
        }
        prevValueRef.current = value;
    }, [open, value]);

    // Keep focusIso inside the visible calendar month when changing months via nav buttons.
    useEffect(() => {
        if (!open || viewMode !== "days") return;
        const p = parseIsoDate(focusIso);
        if (!p || p.year !== viewYear || p.month !== viewMonth) {
            const selected = parseIsoDate(value);
            const nextIso = selected && selected.year === viewYear && selected.month === viewMonth
                ? value
                : formatIsoDate(viewYear, viewMonth, 1);
            setFocusIso(nextIso);
            focusAfterRenderRef.current = nextIso;
        }
    }, [open, viewMode, viewYear, viewMonth, focusIso, value]);

    useLayoutEffect(() => {
        if (!open) return;
        if (focusTitleAfterRenderRef.current) {
            focusTitleAfterRenderRef.current = false;
            titleRef.current?.focus({ preventScroll: true });
            return;
        }
        const targetIso = focusAfterRenderRef.current;
        if (!targetIso) return;
        focusAfterRenderRef.current = null;
        if (autoFocusOnOpen || document.activeElement?.closest(`[data-calendar-grid="${idPrefix}"]`)) {
            gridRef.current?.querySelector<HTMLButtonElement>(`[data-iso="${targetIso}"]`)?.focus({ preventScroll: true });
        }
    }, [open, viewMode, viewYear, viewMonth, focusIso, autoFocusOnOpen, idPrefix]);

    const cells = useMemo(() => buildCalendarCells(viewYear, viewMonth), [viewYear, viewMonth]);
    const minParts = min && isValidIsoDate(min) ? parseIsoDate(min) : null;
    const maxParts = max && isValidIsoDate(max) ? parseIsoDate(max) : null;
    const decadeStart = Math.floor(viewYear / 12) * 12;

    const prevDisabled = viewMode === "days"
        ? (viewYear <= 1 && viewMonth <= 1) || isMonthOutOfRange(...(() => { const n = addMonths(viewYear, viewMonth, -1); return [n.year, n.month] as const; })(), min, max)
        : viewMode === "months"
            ? Boolean(minParts && viewYear - 1 < minParts.year)
            : Boolean(minParts && decadeStart - 12 < minParts.year);

    const nextDisabled = viewMode === "days"
        ? isMonthOutOfRange(...(() => { const n = addMonths(viewYear, viewMonth, 1); return [n.year, n.month] as const; })(), min, max)
        : viewMode === "months"
            ? Boolean(maxParts && viewYear + 1 > maxParts.year)
            : Boolean(maxParts && decadeStart + 12 > maxParts.year);

    const navigate = (direction: -1 | 1) => {
        if (viewMode === "days") {
            const next = addMonths(viewYear, viewMonth, direction);
            setViewYear(next.year);
            setViewMonth(next.month);
        } else if (viewMode === "months") {
            setViewYear(y => Math.max(1, y + direction));
        } else {
            setViewYear(y => Math.max(1, y + direction * 12));
        }
    };

    const onDaysKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
        const current = parseIsoDate(focusIso) || { year: viewYear, month: viewMonth, day: 1 };
        let nextIso: string | null = null;
        if (event.key === "ArrowRight") nextIso = shiftIsoDate(focusIso, 1);
        else if (event.key === "ArrowLeft") nextIso = shiftIsoDate(focusIso, -1);
        else if (event.key === "ArrowDown") nextIso = shiftIsoDate(focusIso, 7);
        else if (event.key === "ArrowUp") nextIso = shiftIsoDate(focusIso, -7);
        else if (event.key === "Home" || event.key === "End") {
            const weekday = new Date(Date.UTC(current.year, current.month - 1, current.day)).getUTCDay();
            nextIso = shiftIsoDate(focusIso, event.key === "Home" ? -weekday : 6 - weekday);
        } else if (event.key === "PageUp" || event.key === "PageDown") {
            const direction = event.key === "PageUp" ? -1 : 1;
            const step = event.shiftKey ? direction * 12 : direction;
            const nextMonth = addMonths(current.year, current.month, step);
            const day = Math.min(current.day, daysInMonth(nextMonth.year, nextMonth.month));
            nextIso = formatIsoDate(nextMonth.year, nextMonth.month, day);
        }

        if (nextIso) {
            event.preventDefault();
            event.stopPropagation();
            const nextParsed = parseIsoDate(nextIso)!;
            setFocusIso(nextIso);
            if (nextParsed.year !== viewYear || nextParsed.month !== viewMonth) {
                focusAfterRenderRef.current = nextIso;
                setViewYear(nextParsed.year);
                setViewMonth(nextParsed.month);
            } else {
                const dayButton = Array.from(gridRef.current?.querySelectorAll<HTMLButtonElement>("[data-iso]") || [])
                    .find(button => button.dataset.iso === nextIso);
                dayButton?.focus({ preventScroll: true });
            }
        }
    };

    const titleLabel = viewMode === "days"
        ? `${MONTH_NAMES[viewMonth - 1]} ${viewYear}`
        : viewMode === "months"
            ? String(viewYear)
            : `${decadeStart} – ${decadeStart + 11}`;

    return (
        <div className="relu-calendar" data-calendar-grid={idPrefix}>
            <div className="relu-cal-header">
                <button
                    type="button"
                    className="relu-cal-nav"
                    onClick={() => navigate(-1)}
                    disabled={prevDisabled}
                    aria-label={viewMode === "days" ? "Previous month" : viewMode === "months" ? "Previous year" : "Previous years"}
                >
                    <ChevronLeft size={15} aria-hidden="true" />
                </button>
                {viewMode === "years" ? (
                    <span className="relu-cal-title is-static">{titleLabel}</span>
                ) : (
                    <button
                        ref={titleRef}
                        type="button"
                        className="relu-cal-title"
                        onClick={() => setViewMode(mode => mode === "days" ? "months" : "years")}
                        aria-label={`${titleLabel}. Change ${viewMode === "days" ? "month" : "year"}`}
                        title={viewMode === "days" ? "Choose month" : "Choose year"}
                    >
                        {titleLabel}
                    </button>
                )}
                <button
                    type="button"
                    className="relu-cal-nav"
                    onClick={() => navigate(1)}
                    disabled={nextDisabled}
                    aria-label={viewMode === "days" ? "Next month" : viewMode === "months" ? "Next year" : "Next years"}
                >
                    <ChevronRight size={15} aria-hidden="true" />
                </button>
            </div>

            {viewMode === "days" && (
                <>
                    <div className="relu-cal-weekdays" aria-hidden="true">
                        {WEEKDAY_LABELS.map(label => <span key={label}>{label}</span>)}
                    </div>
                    <div ref={gridRef} className="relu-cal-days" onKeyDown={onDaysKeyDown}>
                        {cells.map(cell => {
                            const disabledDay = isDateDisabled(cell.iso, min, max);
                            const isSelected = cell.iso === value;
                            const isToday = cell.iso === todayIso;
                            return (
                                <button
                                    key={cell.iso}
                                    type="button"
                                    data-iso={cell.iso}
                                    className={`relu-cal-day${!cell.inMonth ? " is-outside" : ""}${isToday ? " is-today" : ""}${isSelected ? " is-selected" : ""}`}
                                    disabled={disabledDay}
                                    tabIndex={cell.iso === focusIso ? 0 : -1}
                                    aria-label={`${formatDateLong(cell.iso)}${isToday ? ", today" : ""}`}
                                    aria-pressed={isSelected}
                                    aria-current={isToday ? "date" : undefined}
                                    onClick={() => {
                                        setFocusIso(cell.iso);
                                        if (!cell.inMonth) {
                                            focusAfterRenderRef.current = cell.iso;
                                            setViewYear(cell.year);
                                            setViewMonth(cell.month);
                                        }
                                        onSelect(cell.iso);
                                    }}
                                >
                                    {cell.day}
                                </button>
                            );
                        })}
                    </div>
                </>
            )}

            {viewMode === "months" && (
                <div className="relu-cal-months" role="group" aria-label={`Month in ${viewYear}`}>
                    {MONTH_NAMES_SHORT.map((label, index) => {
                        const month = index + 1;
                        const disabledMonth = isMonthOutOfRange(viewYear, month, min, max);
                        const isCurrent = month === viewMonth;
                        const isChosen = Boolean(value && parseIsoDate(value)?.year === viewYear && parseIsoDate(value)?.month === month);
                        return (
                            <button
                                key={label}
                                type="button"
                                className={`relu-cal-cell-btn${isCurrent ? " is-current" : ""}${isChosen ? " is-selected" : ""}`}
                                disabled={disabledMonth}
                                aria-label={`${MONTH_NAMES[index]} ${viewYear}`}
                                onClick={() => {
                                    setViewMonth(month);
                                    setViewMode("days");
                                    const nextFocus = value && parseIsoDate(value)?.year === viewYear && parseIsoDate(value)?.month === month
                                        ? value
                                        : formatIsoDate(viewYear, month, 1);
                                    setFocusIso(nextFocus);
                                    focusAfterRenderRef.current = nextFocus;
                                }}
                            >
                                {label}
                            </button>
                        );
                    })}
                </div>
            )}

            {viewMode === "years" && (
                <div className="relu-cal-months" role="group" aria-label="Choose year">
                    {Array.from({ length: 12 }, (_, i) => decadeStart + i).map(year => {
                        const disabledYear = Boolean((minParts && year < minParts.year) || (maxParts && year > maxParts.year));
                        const isCurrent = year === viewYear;
                        const isChosen = Boolean(value && parseIsoDate(value)?.year === year);
                        return (
                            <button
                                key={year}
                                type="button"
                                className={`relu-cal-cell-btn${isCurrent ? " is-current" : ""}${isChosen ? " is-selected" : ""}`}
                                disabled={disabledYear}
                                aria-label={`Year ${year}`}
                                onClick={() => {
                                    setViewYear(year);
                                    setViewMode("months");
                                    focusTitleAfterRenderRef.current = true;
                                }}
                            >
                                {year}
                            </button>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
