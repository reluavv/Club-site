"use client";

import { useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { Clock } from "lucide-react";
import { formatTimeDisplay, formatTimeOfDay, getTimeValidationError, isValidTime24 } from "@/lib/pickerUtils";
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

export interface TimePickerProps extends SharedPickerProps {
    value: string;
    onChange: (value: string) => void;
    align?: "left" | "right";
}

/** Minima-inspired time picker with hour/minute/AM-PM columns; emits `HH:mm`. */
export default function TimePicker({
    value,
    onChange,
    placeholder = "Select time",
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
}: TimePickerProps) {
    const ids = usePickerIds(ariaProps.id);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const panelRef = useRef<HTMLDivElement>(null);
    const hiddenInputRef = useRef<HTMLInputElement>(null);
    const [open, setOpen] = useState(false);

    useAnchoredPopover({ triggerRef, panelRef, open, align });

    const { formError, setFormError } = usePickerFormValidation({
        hiddenInputRef,
        triggerRef,
        getError: () => disabled ? "" : getTimeValidationError(value, {
            required,
            min,
            max,
            requiredMessage: "Please select a time.",
        }),
    });

    const closeAndFocus = () => {
        hidePickerPopover(panelRef.current);
        setOpen(false);
        triggerRef.current?.focus({ preventScroll: true });
    };

    useEscapeToClose(open, closeAndFocus);

    const display = isValidTime24(value) ? formatTimeDisplay(value, hour12) : (value || placeholder);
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
            className={`relu-picker relu-timepicker${size === "sm" ? " is-sm" : ""}${open ? " is-open" : ""}${disabled ? " is-disabled" : ""}${className ? ` ${className}` : ""}`}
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
                    <Clock size={14} />
                </span>
            </button>

            <div
                ref={panelRef}
                id={ids.popoverId}
                popover="auto"
                role="dialog"
                aria-label="Choose time"
                className="relu-picker-popover relu-time-panel"
                onToggle={event => setOpen(event.newState === "open")}
            >
                <TimeColumns
                    value={value}
                    onChange={next => {
                        setFormError("");
                        onChange(next);
                    }}
                    hour12={hour12}
                    open={open}
                    idPrefix={ids.listId}
                    autoFocusOnOpen
                />
                <div className="relu-picker-footer">
                    <button
                        type="button"
                        className="relu-picker-text-btn"
                        onClick={() => {
                            setFormError("");
                            onChange(formatTimeOfDay());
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
