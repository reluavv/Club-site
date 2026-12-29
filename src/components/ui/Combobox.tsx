"use client";

import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { ChevronDown } from "lucide-react";
import {
    hidePickerPopover,
    isFocusInside,
    scrollChildIntoView,
    showPickerPopover,
    useAnchoredPopover,
    useEscapeToClose,
    usePickerIds,
} from "./pickerShared";

export interface ComboboxProps {
    id?: string;
    name?: string;
    value: string;
    onChange: (value: string) => void;
    options: readonly string[];
    placeholder?: string;
    disabled?: boolean;
    size?: "sm" | "md";
    className?: string;
    "aria-label"?: string;
}

/**
 * Free-text input with a custom Minima-styled suggestion popover. Replaces
 * native `<input list> + <datalist>` so arbitrary values stay allowed without
 * the browser's built-in suggestion prompt.
 */
export default function Combobox({
    value,
    onChange,
    options,
    placeholder,
    disabled = false,
    size = "md",
    className = "",
    id,
    ...ariaProps
}: ComboboxProps) {
    const ids = usePickerIds(id);
    const inputRef = useRef<HTMLInputElement>(null);
    const panelRef = useRef<HTMLDivElement>(null);
    const listRef = useRef<HTMLDivElement>(null);
    const [open, setOpen] = useState(false);
    const [activeIndex, setActiveIndex] = useState(-1);

    const filtered = useMemo(() => {
        const q = value.trim().toLowerCase();
        if (!q) return options;
        return options.filter(option => option.toLowerCase().includes(q));
    }, [options, value]);

    useAnchoredPopover({ triggerRef: inputRef, panelRef, open, matchWidth: true });

    useLayoutEffect(() => {
        if (!open || activeIndex < 0 || !listRef.current) return;
        const item = listRef.current.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`);
        scrollChildIntoView(listRef.current, item);
    }, [open, activeIndex, ids.listId]);

    const close = () => {
        hidePickerPopover(panelRef.current);
        setOpen(false);
        setActiveIndex(-1);
    };

    useEscapeToClose(open, () => {
        close();
        inputRef.current?.focus({ preventScroll: true });
    });

    const choose = (option: string) => {
        if (option !== value) onChange(option);
        close();
        inputRef.current?.focus({ preventScroll: true });
    };

    const onInputKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
        if (disabled) return;
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            if (!open) {
                showPickerPopover(panelRef.current);
                setActiveIndex(filtered.length ? 0 : -1);
                return;
            }
            if (!filtered.length) return;
            setActiveIndex(current => {
                if (current < 0) return event.key === "ArrowDown" ? 0 : filtered.length - 1;
                const delta = event.key === "ArrowDown" ? 1 : -1;
                return (current + delta + filtered.length) % filtered.length;
            });
            return;
        }
        if (event.key === "Enter" && open) {
            event.preventDefault();
            if (activeIndex >= 0 && filtered[activeIndex]) {
                choose(filtered[activeIndex]);
            }
            else close();
            return;
        }
    };

    return (
        <div
            className={`relu-picker relu-combobox${size === "sm" ? " is-sm" : ""}${open ? " is-open" : ""}${disabled ? " is-disabled" : ""}${className ? ` ${className}` : ""}`}
            onBlurCapture={event => {
                if (event.relatedTarget && !isFocusInside(event.currentTarget, event.relatedTarget)) close();
            }}
        >
            <div className="relu-combobox-field">
                <input
                    ref={inputRef}
                    id={ids.triggerId}
                    type="text"
                    role="combobox"
                    autoComplete="off"
                    aria-autocomplete="list"
                    aria-expanded={open}
                    aria-controls={ids.listId}
                    aria-activedescendant={open && activeIndex >= 0 && filtered[activeIndex] ? `${ids.listId}-${activeIndex}` : undefined}
                    aria-label={ariaProps["aria-label"]}
                    placeholder={placeholder}
                    value={value}
                    disabled={disabled}
                    onChange={event => {
                        onChange(event.target.value);
                        setActiveIndex(-1);
                        if (!open && options.length > 0) showPickerPopover(panelRef.current);
                    }}
                    onKeyDown={onInputKeyDown}
                />
                <button
                    type="button"
                    className="relu-combobox-toggle"
                    disabled={disabled || options.length === 0}
                    tabIndex={-1}
                    aria-label="Show suggestions"
                    aria-expanded={open}
                    onClick={() => {
                        if (open) {
                            close();
                            inputRef.current?.focus({ preventScroll: true });
                        } else {
                            setActiveIndex(-1);
                            showPickerPopover(panelRef.current);
                            inputRef.current?.focus({ preventScroll: true });
                        }
                    }}
                >
                    <ChevronDown size={14} aria-hidden="true" />
                </button>
            </div>

            <div
                ref={panelRef}
                id={ids.popoverId}
                popover="auto"
                className="relu-picker-popover relu-select-panel"
                onToggle={event => {
                    const nextOpen = event.newState === "open";
                    setOpen(nextOpen);
                    if (!nextOpen) setActiveIndex(-1);
                }}
            >
                <div ref={listRef} id={ids.listId} role="listbox" aria-label="Suggestions" className="relu-select-options">
                    {filtered.map((option, index) => (
                        <button
                            key={option}
                            id={`${ids.listId}-${index}`}
                            type="button"
                            role="option"
                            aria-selected={option === value}
                            tabIndex={-1}
                            data-index={index}
                            className={`relu-select-option${option === value ? " is-selected" : ""}${index === activeIndex ? " is-active" : ""}`}
                            onMouseDown={event => event.preventDefault()}
                            onClick={() => choose(option)}
                            onMouseMove={() => setActiveIndex(index)}
                        >
                            <span className="relu-select-option-label">{option}</span>
                        </button>
                    ))}
                    {filtered.length === 0 && (
                        <p className="relu-select-empty">No preset matches — press Tab to keep “{value.trim()}”.</p>
                    )}
                </div>
            </div>
            {ariaProps.name && <input type="hidden" name={ariaProps.name} value={value} disabled={disabled} readOnly />}
        </div>
    );
}
