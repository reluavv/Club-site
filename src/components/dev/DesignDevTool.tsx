"use client";

import { useEffect, useRef, useState } from 'react';
import { Palette, RotateCcw, X } from 'lucide-react';
import {
    DESIGN_COLORS, isHexColor, parseDesignColors,
    type DesignColor, type DesignColors,
} from '@/lib/designColors';

const STORAGE_KEY = 'relu.design-colors.v1';
const groups: { label: string; names: DesignColor[] }[] = [
    { label: 'Foundation', names: [
        '--color-bg', '--color-bg-raised', '--color-surface', '--color-surface-hover',
        '--color-surface-strong', '--color-border', '--color-border-strong', '--color-text',
        '--color-text-secondary', '--color-text-muted', '--color-accent', '--color-accent-hover',
        '--color-accent-ink',
    ] },
    { label: 'Semantic', names: ['--color-success', '--color-warning', '--color-danger', '--color-info'] },
];
const labels: Record<DesignColor, string> = {
    '--color-bg': 'Background',
    '--color-bg-raised': 'Raised background',
    '--color-surface': 'Surface',
    '--color-surface-hover': 'Surface hover',
    '--color-surface-strong': 'Strong surface',
    '--color-border': 'Border',
    '--color-border-strong': 'Strong border',
    '--color-text': 'Text',
    '--color-text-secondary': 'Secondary text',
    '--color-text-muted': 'Muted text',
    '--color-accent': 'Accent',
    '--color-accent-hover': 'Accent hover',
    '--color-accent-ink': 'Accent ink',
    '--color-success': 'Success',
    '--color-warning': 'Warning',
    '--color-danger': 'Danger',
    '--color-info': 'Info',
};

function applyColors(colors: DesignColors) {
    for (const [name, value] of Object.entries(colors)) {
        document.documentElement.style.setProperty(name, value);
    }
}

function ColorField({ name, value, onChange }: {
    name: DesignColor;
    value: string;
    onChange: (name: DesignColor, value: string) => void;
}) {
    const id = `design-${name.slice(8)}`;
    const commit = (input: HTMLInputElement) => {
        const next = input.value.trim();
        if (isHexColor(next)) onChange(name, next.toLowerCase());
        else input.value = value;
    };
    return (
        <div className="flex items-center justify-between gap-3 border-t border-[var(--color-border)] py-3 first:border-t-0 first:pt-0 last:pb-0">
            <div className="min-w-0">
                <label htmlFor={id} className="block text-sm text-[var(--color-text)]">{labels[name]}</label>
                <code className="block truncate text-[10px] leading-5 text-[var(--color-text-muted)]">{name}</code>
            </div>
            <div className="flex shrink-0 items-center gap-2">
                <input
                    type="color"
                    aria-label={`${labels[name]} color picker`}
                    value={value}
                    onChange={event => onChange(name, event.currentTarget.value)}
                    className="size-9 cursor-pointer border border-[var(--color-border-strong)] bg-transparent p-0 [&::-moz-color-swatch]:rounded-none [&::-moz-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0 [&::-webkit-color-swatch]:rounded-none [&::-webkit-color-swatch]:border-0"
                />
                <input
                    key={value}
                    id={id}
                    defaultValue={value}
                    maxLength={7}
                    spellCheck={false}
                    autoComplete="off"
                    aria-label={`${labels[name]} hex value`}
                    onBlur={event => commit(event.currentTarget)}
                    onKeyDown={event => {
                        if (event.key === 'Enter' || event.key === 'Escape') {
                            if (event.key === 'Escape') event.currentTarget.value = value;
                            event.currentTarget.blur();
                        }
                    }}
                    className="h-9 w-24 border border-[var(--color-border)] bg-[var(--color-bg)] px-2 font-mono text-xs text-[var(--color-text)]"
                />
            </div>
        </div>
    );
}

export default function DesignDevTool() {
    const [open, setOpen] = useState(false);
    const [colors, setColors] = useState<DesignColors>({ ...DESIGN_COLORS });
    const [storageError, setStorageError] = useState(false);
    const toggle = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        let saved: string | null = null;
        try { saved = localStorage.getItem(STORAGE_KEY); }
        catch { setStorageError(true); }
        const initial = parseDesignColors(saved);
        setColors(initial);
        applyColors(initial);
    }, []);

    const update = (name: DesignColor, value: string) => {
        const next = { ...colors, [name]: value };
        setColors(next);
        applyColors(next);
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
            setStorageError(false);
        } catch { setStorageError(true); }
    };

    const reset = () => {
        const defaults = { ...DESIGN_COLORS };
        setColors(defaults);
        applyColors(defaults);
        try {
            localStorage.removeItem(STORAGE_KEY);
            setStorageError(false);
        } catch { setStorageError(true); }
    };

    return (
        <div className="fixed bottom-4 right-4 z-[70]" onKeyDown={event => {
            if (event.key === 'Escape' && open) {
                setOpen(false);
                toggle.current?.focus();
            }
        }}>
            <button
                ref={toggle}
                type="button"
                aria-expanded={open}
                aria-controls="design-color-tool"
                onClick={() => setOpen(value => !value)}
                className="inline-flex min-h-11 items-center gap-2 border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-3 font-mono text-xs font-medium uppercase tracking-wider text-[var(--color-text)] transition-colors hover:bg-[var(--color-surface-hover)]"
            >
                <Palette size={15} aria-hidden="true" /> Colors
            </button>
            {open && (
                <section
                    id="design-color-tool"
                    aria-label="Design color tools"
                    className="absolute bottom-[calc(100%+0.75rem)] right-0 max-h-[75dvh] w-[calc(100vw-2rem)] max-w-md overflow-y-auto border border-[var(--color-border)] bg-[var(--color-surface)] p-4 shadow-xl shadow-black/30 sm:p-5"
                >
                    <div className="mb-5 flex items-start justify-between gap-4">
                        <div>
                            <p className="font-mono text-[10px] uppercase tracking-widest text-[var(--color-accent-hover)]">Local development</p>
                            <h2 className="mt-1 text-lg font-medium text-[var(--color-text)]">Color system</h2>
                        </div>
                        <button
                            type="button"
                            aria-label="Close color tools"
                            onClick={() => { setOpen(false); toggle.current?.focus(); }}
                            className="grid size-9 shrink-0 place-items-center border border-[var(--color-border)] text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text)]"
                        >
                            <X size={16} aria-hidden="true" />
                        </button>
                    </div>
                    {groups.map(group => (
                        <fieldset key={group.label} className="mb-5 last:mb-4">
                            <legend className="mb-3 font-mono text-[10px] uppercase tracking-widest text-[var(--color-text-muted)]">{group.label}</legend>
                            {group.names.map(name => (
                                <ColorField key={name} name={name} value={colors[name]} onChange={update} />
                            ))}
                        </fieldset>
                    ))}
                    <div className="flex items-center justify-between gap-3 border-t border-[var(--color-border)] pt-4">
                        <p aria-live="polite" className="text-xs leading-4 text-[var(--color-text-muted)]">
                            {storageError ? 'Storage unavailable. Changes last for this session.' : 'Changes save automatically in this browser.'}
                        </p>
                        <button
                            type="button"
                            onClick={reset}
                            className="inline-flex min-h-9 shrink-0 items-center gap-2 border border-[var(--color-border)] px-3 text-xs text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text)]"
                        >
                            <RotateCcw size={13} aria-hidden="true" /> Reset
                        </button>
                    </div>
                </section>
            )}
        </div>
    );
}
