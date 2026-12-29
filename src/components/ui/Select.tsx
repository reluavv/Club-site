"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { Search } from "lucide-react";
import {
    hidePickerPopover,
    isFocusInside,
    scrollChildIntoView,
    showPickerPopover,
    useAnchoredPopover,
    usePickerFormValidation,
    usePickerIds,
    useEscapeToClose,
    type SharedPickerProps,
} from "./pickerShared";

export interface SelectOption {
    value: string;
    label: string;
    disabled?: boolean;
}

export interface SelectProps extends SharedPickerProps {
    value: string;
    onChange: (value: string) => void;
    options: readonly (string | SelectOption)[];
    searchable?: boolean;
    searchPlaceholder?: string;
    emptyMessage?: string;
    align?: "left" | "right";
}

/**
 * Minima-inspired custom select. Uses a top-layer popover (works inside modal
 * dialogs without clipping) and never renders a native <select> popup.
 */
export default function Select({
    value,
    onChange,
    options,
    placeholder = "Select an option",
    disabled = false,
    required = false,
    size = "md",
    className = "",
    searchable,
    searchPlaceholder = "Filter options…",
    emptyMessage = "No matching options",
    align = "left",
    onBlur,
    ...ariaProps
}: SelectProps) {
    const normalized = useMemo<SelectOption[]>(
        () => options.map(option => typeof option === "string" ? { value: option, label: option } : option),
        [options],
    );
    const isSearchable = searchable ?? normalized.length > 30;
    const ids = usePickerIds(ariaProps.id);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const panelRef = useRef<HTMLDivElement>(null);
    const listRef = useRef<HTMLDivElement>(null);
    const searchRef = useRef<HTMLInputElement>(null);
    const hiddenInputRef = useRef<HTMLInputElement>(null);
    const typeaheadRef = useRef<{ text: string; timer: ReturnType<typeof setTimeout> | null }>({ text: "", timer: null });

    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState("");
    const [activeIndex, setActiveIndex] = useState(0);

    const visibleOptions = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return normalized;
        return normalized.filter(option =>
            option.label.toLowerCase().includes(q) || option.value.toLowerCase().includes(q),
        );
    }, [normalized, query]);

    const firstEnabledIndex = (list: SelectOption[]) => {
        const index = list.findIndex(option => !option.disabled);
        return index >= 0 ? index : 0;
    };

    const safeActiveIndex = visibleOptions.length === 0
        ? -1
        : Math.min(Math.max(activeIndex, 0), visibleOptions.length - 1);
    const activeOption = safeActiveIndex >= 0 ? visibleOptions[safeActiveIndex] : undefined;

    useAnchoredPopover({ triggerRef, panelRef, open, matchWidth: true, align });

    const { formError, setFormError } = usePickerFormValidation({
        hiddenInputRef,
        triggerRef,
        getError: () => {
            if (disabled || !required) return "";
            return value === "" ? "Please select an option." : "";
        },
    });

    const ariaInvalid = formError ? true : ariaProps["aria-invalid"];
    const describedBy = [
        ariaProps["aria-describedby"],
        formError ? ids.errorId : undefined,
    ].filter(Boolean).join(" ") || undefined;

    const selected = normalized.find(option => option.value === value);
    const isPlaceholder = !selected;
    const displayLabel = selected ? selected.label : (value || placeholder);

    useLayoutEffect(() => {
        if (!open) return;
        if (isSearchable) {
            searchRef.current?.focus({ preventScroll: true });
        } else {
            triggerRef.current?.focus({ preventScroll: true });
        }
    }, [open, isSearchable]);

    useLayoutEffect(() => {
        if (!open || safeActiveIndex < 0 || !listRef.current) return;
        const item = listRef.current.querySelector<HTMLElement>(`[data-index="${safeActiveIndex}"]`);
        scrollChildIntoView(listRef.current, item);
    }, [open, safeActiveIndex]);

    useEffect(() => {
        const state = typeaheadRef.current;
        return () => {
            if (state.timer) clearTimeout(state.timer);
        };
    }, []);

    const closeAndFocus = () => {
        hidePickerPopover(panelRef.current);
        setOpen(false);
        triggerRef.current?.focus({ preventScroll: true });
    };

    useEscapeToClose(open, closeAndFocus);

    const choose = (index: number) => {
        const option = visibleOptions[index];
        if (!option || option.disabled || disabled) return;
        // Match native <select>: re-selecting the current value closes without change.
        if (option.value !== value) onChange(option.value);
        setFormError("");
        closeAndFocus();
    };

    const moveActive = (direction: 1 | -1 | "first" | "last") => {
        if (!visibleOptions.length) return;
        const enabled = visibleOptions.map((option, index) => option.disabled ? -1 : index).filter(index => index >= 0);
        if (!enabled.length) return;
        if (direction === "first") {
            setActiveIndex(enabled[0]);
            return;
        }
        if (direction === "last") {
            setActiveIndex(enabled[enabled.length - 1]);
            return;
        }
        const position = enabled.indexOf(safeActiveIndex);
        const nextPosition = position < 0
            ? 0
            : (position + direction + enabled.length) % enabled.length;
        setActiveIndex(enabled[nextPosition]);
    };

    const handleNavigationKey = (event: ReactKeyboardEvent<HTMLElement>, fromSearch: boolean) => {
        switch (event.key) {
            case "ArrowDown":
                event.preventDefault();
                if (!open) showPickerPopover(panelRef.current);
                else moveActive(1);
                return;
            case "ArrowUp":
                event.preventDefault();
                if (!open) showPickerPopover(panelRef.current);
                else moveActive(-1);
                return;
            case "Enter":
                if (open) {
                    event.preventDefault();
                    choose(safeActiveIndex);
                }
                return;
            case " ":
                if (open && !fromSearch) {
                    event.preventDefault();
                    choose(safeActiveIndex);
                }
                return;
            case "Escape":
                if (open) {
                    event.preventDefault();
                    event.stopPropagation();
                    closeAndFocus();
                }
                return;
            case "Tab":
                // Let focus move naturally; wrapper onBlurCapture closes the popover on exit.
                return;
            default:
                break;
        }

        if (fromSearch || !open || event.key.length !== 1 || event.ctrlKey || event.metaKey || event.altKey) return;
        const state = typeaheadRef.current;
        state.text += event.key.toLowerCase();
        if (state.timer) clearTimeout(state.timer);
        state.timer = setTimeout(() => { state.text = ""; }, 600);
        const match = visibleOptions.findIndex(option =>
            !option.disabled && option.label.toLowerCase().startsWith(state.text),
        );
        if (match >= 0) setActiveIndex(match);
    };

    const optionDomId = (index: number) => `${ids.listId}-option-${index}`;

    return (
        <div
            className={`relu-picker relu-select${size === "sm" ? " is-sm" : ""}${open ? " is-open" : ""}${disabled ? " is-disabled" : ""}${className ? ` ${className}` : ""}`}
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
                role="combobox"
                className="relu-trigger"
                popoverTarget={ids.popoverId}
                popoverTargetAction="toggle"
                disabled={disabled}
                aria-haspopup="listbox"
                aria-expanded={open}
                aria-controls={ids.listId}
                aria-activedescendant={open && activeOption ? optionDomId(safeActiveIndex) : undefined}
                aria-label={ariaProps["aria-label"]}
                aria-labelledby={ariaProps["aria-labelledby"]}
                aria-describedby={describedBy}
                aria-invalid={ariaInvalid}
                aria-required={required || ariaProps["aria-required"] || undefined}
                onKeyDown={event => handleNavigationKey(event, false)}
            >
                <span className={`relu-trigger-value${isPlaceholder || value === "" ? " is-muted" : ""}`}>
                    {displayLabel}
                </span>
                <span className="relu-select-affix" aria-hidden="true">
                    <span className="relu-select-arrow" />
                </span>
            </button>

            <div
                ref={panelRef}
                id={ids.popoverId}
                popover="auto"
                className="relu-picker-popover relu-select-panel"
                onToggle={event => {
                    const nextOpen = event.newState === "open";
                    if (nextOpen) {
                        setQuery("");
                        const selectedIndex = normalized.findIndex(option => option.value === value && !option.disabled);
                        const first = firstEnabledIndex(normalized);
                        setActiveIndex(selectedIndex >= 0 ? selectedIndex : first);
                        setOpen(true);
                    } else {
                        setOpen(false);
                        setQuery("");
                    }
                }}
                onKeyDown={event => {
                    if (event.key === "Escape" && open) {
                        event.preventDefault();
                        event.stopPropagation();
                        closeAndFocus();
                    }
                }}
            >
                {isSearchable && (
                    <div className="relu-select-search">
                        <Search size={14} aria-hidden="true" />
                        <input
                            ref={searchRef}
                            type="text"
                            role="combobox"
                            aria-label="Filter options"
                            aria-expanded={open}
                            aria-controls={ids.listId}
                            aria-autocomplete="list"
                            aria-activedescendant={activeOption ? optionDomId(safeActiveIndex) : undefined}
                            autoComplete="off"
                            placeholder={searchPlaceholder}
                            value={query}
                            onChange={event => {
                                const nextQuery = event.target.value;
                                setQuery(nextQuery);
                                const q = nextQuery.trim().toLowerCase();
                                const nextVisible = !q ? normalized : normalized.filter(o =>
                                    o.label.toLowerCase().includes(q) || o.value.toLowerCase().includes(q),
                                );
                                setActiveIndex(firstEnabledIndex(nextVisible));
                            }}
                            onKeyDown={event => handleNavigationKey(event, true)}
                        />
                    </div>
                )}
                <div
                    ref={listRef}
                    id={ids.listId}
                    role="listbox"
                    aria-label={ariaProps["aria-label"] || "Options"}
                    className="relu-select-options"
                >
                    {visibleOptions.map((option, index) => {
                        const selectedOption = option.value === value;
                        const active = index === safeActiveIndex;
                        return (
                            <button
                                key={`${option.value}-${index}`}
                                id={optionDomId(index)}
                                type="button"
                                role="option"
                                aria-selected={selectedOption}
                                disabled={option.disabled}
                                tabIndex={-1}
                                data-index={index}
                                className={`relu-select-option${selectedOption ? " is-selected" : ""}${active ? " is-active" : ""}${option.value === "" ? " is-empty-option" : ""}`}
                                onClick={() => choose(index)}
                                onMouseMove={() => {
                                    if (!option.disabled && activeIndex !== index) setActiveIndex(index);
                                }}
                            >
                                <span className="relu-select-option-label">{option.label}</span>
                            </button>
                        );
                    })}
                    {visibleOptions.length === 0 && (
                        <p className="relu-select-empty">{normalized.length === 0 ? "No options available" : emptyMessage}</p>
                    )}
                </div>
            </div>

            <input ref={hiddenInputRef} type="hidden" name={ariaProps.name} value={value} disabled={disabled} readOnly />
            {formError && (
                <p id={ids.errorId} className="relu-picker-error" role="alert">{formError}</p>
            )}
        </div>
    );
}
