"use client";

import { useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { CalendarDays } from "lucide-react";
import { getDateValidationError, getTodayIso, isDateDisabled } from "@/lib/pickerUtils";
import CalendarGrid from "./CalendarGrid";
import {
    hidePickerPopover,
    isFocusInside,
    showPickerPopover,
    useAnchoredPopover,
    useEscapeToClose,
    usePickerFormValidation,
    usePickerIds,
    type SharedPickerProps,
} from "./pickerShared";

export interface DatePickerProps extends SharedPickerProps {
    value: string;
    onChange: (value: string) => void;
    formatDisplay?: (value: string) => string;
    align?: "left" | "right";
}

/** Minima-inspired calendar picker emitting `YYYY-MM-DD` strings. */
export default function DatePicker({
    value,
    onChange,
    placeholder = "Select date",
    disabled = false,
    required = false,
    min,
    max,
    size = "md",
    className = "",
    formatDisplay,
    align = "left",
    onBlur,
    ...ariaProps
}: DatePickerProps) {
    const ids = usePickerIds(ariaProps.id);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const panelRef = useRef<HTMLDivElement>(null);
    const hiddenInputRef = useRef<HTMLInputElement>(null);
    const [open, setOpen] = useState(false);

    useAnchoredPopover({ triggerRef, panelRef, open, align });

    const { formError, setFormError } = usePickerFormValidation({
        hiddenInputRef,
        triggerRef,
        getError: () => disabled ? "" : getDateValidationError(value, {
            required,
            min,
            max,
            requiredMessage: "Please select a date.",
        }),
    });

    const closeAndFocus = () => {
        hidePickerPopover(panelRef.current);
        setOpen(false);
        triggerRef.current?.focus({ preventScroll: true });
    };

    useEscapeToClose(open, closeAndFocus);

    const chooseDate = (iso: string) => {
        if (disabled || isDateDisabled(iso, min, max)) return;
        setFormError("");
        onChange(iso);
        closeAndFocus();
    };

    const todayIso = getTodayIso();
    const todayDisabled = disabled || isDateDisabled(todayIso, min, max);
    const describedBy = [
        ariaProps["aria-describedby"],
        formError ? ids.errorId : undefined,
    ].filter(Boolean).join(" ") || undefined;

    const onTriggerKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
        if (disabled) return;
        if (!open && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
            event.preventDefault();
            showPickerPopover(panelRef.current);
        }
    };

    return (
        <div
            className={`relu-picker relu-datepicker${size === "sm" ? " is-sm" : ""}${open ? " is-open" : ""}${disabled ? " is-disabled" : ""}${className ? ` ${className}` : ""}`}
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
                <span className={`relu-trigger-value relu-mono-value${!value ? " is-muted" : ""}`}>
                    {value ? (formatDisplay ? formatDisplay(value) : value) : placeholder}
                </span>
                <span className="relu-trigger-affix" aria-hidden="true">
                    <CalendarDays size={15} />
                </span>
            </button>

            <div
                ref={panelRef}
                id={ids.popoverId}
                popover="auto"
                role="dialog"
                aria-label="Choose date"
                className="relu-picker-popover relu-date-panel"
                onToggle={event => setOpen(event.newState === "open")}
            >
                <CalendarGrid
                    value={value}
                    onSelect={chooseDate}
                    min={min}
                    max={max}
                    open={open}
                    idPrefix={ids.popoverId}
                />
                <div className="relu-picker-footer">
                    <button
                        type="button"
                        className="relu-picker-text-btn"
                        disabled={todayDisabled}
                        onClick={() => chooseDate(todayIso)}
                    >
                        Today
                    </button>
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
                </div>
            </div>

            <input ref={hiddenInputRef} type="hidden" name={ariaProps.name} value={value} disabled={disabled} readOnly />
            {formError && (
                <p id={ids.errorId} className="relu-picker-error" role="alert">{formError}</p>
            )}
        </div>
    );
}
