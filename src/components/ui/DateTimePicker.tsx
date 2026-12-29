"use client";

import { useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { CalendarClock } from "lucide-react";
import {
    formatDateTimeDisplay,
    formatTimeOfDay,
    getTodayIso,
    isValidIsoDate,
    isValidTime24,
    joinDateTimeLocal,
    splitDateTimeLocal,
} from "@/lib/pickerUtils";
import CalendarGrid from "./CalendarGrid";
import {
    TimeColumns,
    hidePickerPopover,
    isFocusInside,
    showPickerPopover,
    useAnchoredPopover,
    useEscapeToClose,
    usePickerFormValidation,
    usePickerIds,
    type SharedPickerProps,
} from "./pickerShared";

export interface DateTimePickerProps extends SharedPickerProps {
    value: string;
    onChange: (value: string) => void;
    align?: "left" | "right";
}

/**
 * Combined custom date + time picker. Emits local wall-time strings in the
 * `datetime-local` format (`YYYY-MM-DDTHH:mm`) so callers keep their existing
 * timezone conversion (IST for events, browser-local for form schedules).
 */
export default function DateTimePicker({
    value,
    onChange,
    placeholder = "Select date & time",
    disabled = false,
    required = false,
    min,
    max,
    hour12 = true,
    size = "md",
    className = "",
    align = "left",
    onBlur,
    ...ariaProps
}: DateTimePickerProps) {
    const ids = usePickerIds(ariaProps.id);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const panelRef = useRef<HTMLDivElement>(null);
    const hiddenInputRef = useRef<HTMLInputElement>(null);
    const [open, setOpen] = useState(false);

    useAnchoredPopover({ triggerRef, panelRef, open, align });

    const { date, time } = splitDateTimeLocal(value);
    const calMin = min && isValidIsoDate(min.slice(0, 10)) ? min.slice(0, 10) : undefined;
    const calMax = max && isValidIsoDate(max.slice(0, 10)) ? max.slice(0, 10) : undefined;

    const { formError, setFormError } = usePickerFormValidation({
        hiddenInputRef,
        triggerRef,
        getError: () => {
            if (disabled) return "";
            if (!value) return required ? "Please select a date and time." : "";
            if (!date || !time) return "Choose a valid date and time.";
            const full = `${date}T${time}`;
            const minFull = min ? (min.includes("T") ? min : `${min}T00:00`) : "";
            const maxFull = max ? (max.includes("T") ? max : `${max}T23:59`) : "";
            if (minFull && full < minFull) return `Must be on or after ${formatDateTimeDisplay(minFull, hour12)}.`;
            if (maxFull && full > maxFull) return `Must be on or before ${formatDateTimeDisplay(maxFull, hour12)}.`;
            return "";
        },
    });

    const closeAndFocus = () => {
        hidePickerPopover(panelRef.current);
        setOpen(false);
        triggerRef.current?.focus({ preventScroll: true });
    };

    useEscapeToClose(open, closeAndFocus);

    const describedBy = [
        ariaProps["aria-describedby"],
        formError ? ids.errorId : undefined,
    ].filter(Boolean).join(" ") || undefined;

    const display = value
        ? (formatDateTimeDisplay(value, hour12) || value)
        : placeholder;

    const onTriggerKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
        if (disabled) return;
        if (!open && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
            event.preventDefault();
            showPickerPopover(panelRef.current);
        }
    };

    return (
        <div
            className={`relu-picker relu-datetimepicker${size === "sm" ? " is-sm" : ""}${open ? " is-open" : ""}${disabled ? " is-disabled" : ""}${className ? ` ${className}` : ""}`}
            onBlurCapture={event => {
                if (event.relatedTarget && !isFocusInside(event.currentTarget, event.relatedTarget)) {
                    hidePickerPopover(panelRef.current);
                    setOpen(false);
                }
                if (onBlur && !isFocusInside(event.currentTarget, event.relatedTarget)) onBlur(event);
            }}
        >
            <button
                ref={triggerRef}
                id={ids.triggerId}
                type="button"
                className="relu-trigger"
                popoverTarget={ids.popoverId}
                popoverTargetAction="toggle"
                disabled={disabled}
                aria-haspopup="dialog"
                aria-expanded={open}
                aria-controls={ids.popoverId}
                aria-label={ariaProps["aria-label"]}
                aria-labelledby={ariaProps["aria-labelledby"]}
                aria-describedby={describedBy}
                data-invalid={formError || ariaProps["aria-invalid"] ? "true" : undefined}
                onKeyDown={onTriggerKeyDown}
            >
                <span className={`relu-trigger-value relu-mono-value${!value ? " is-muted" : ""}`}>{display}</span>
                <span className="relu-trigger-affix" aria-hidden="true">
                    <CalendarClock size={15} />
                </span>
            </button>

            <div
                ref={panelRef}
                id={ids.popoverId}
                popover="auto"
                role="dialog"
                aria-label="Choose date and time"
                className="relu-picker-popover relu-datetime-panel"
                onToggle={event => setOpen(event.newState === "open")}
            >
                <div className="relu-datetime-body">
                    <CalendarGrid
                        value={date}
                        onSelect={iso => {
                            setFormError("");
                            onChange(joinDateTimeLocal(iso, isValidTime24(time) ? time : "00:00"));
                        }}
                        min={calMin}
                        max={calMax}
                        open={open}
                        idPrefix={ids.listId}
                        autoFocusOnOpen
                    />
                    <div className="relu-datetime-time">
                        <TimeColumns
                            value={time}
                            onChange={nextTime => {
                                setFormError("");
                                onChange(joinDateTimeLocal(date || getTodayIso(), nextTime));
                            }}
                            hour12={hour12}
                            open={open}
                            idPrefix={`${ids.listId}-time`}
                            labelPrefix="Schedule"
                            autoFocusOnOpen={false}
                        />
                    </div>
                </div>
                <div className="relu-picker-footer">
                    <button
                        type="button"
                        className="relu-picker-text-btn"
                        onClick={() => {
                            setFormError("");
                            onChange(joinDateTimeLocal(getTodayIso(), formatTimeOfDay()));
                            closeAndFocus();
                        }}
                    >
                        Now
                    </button>
                    <div className="flex items-center gap-1">
                        <button
                            type="button"
                            className="relu-picker-text-btn"
                            disabled={!value}
                            onClick={() => {
                                setFormError("");
                                onChange("");
                            }}
                        >
                            Clear
                        </button>
                        <button
                            type="button"
                            className="relu-picker-text-btn is-primary"
                            onClick={closeAndFocus}
                        >
                            Done
                        </button>
                    </div>
                </div>
            </div>

            <input ref={hiddenInputRef} type="hidden" name={ariaProps.name} value={value} disabled={disabled} readOnly />
            {formError && (
                <p id={ids.errorId} className="relu-picker-error" role="alert">{formError}</p>
            )}
        </div>
    );
}
