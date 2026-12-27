export const DESIGN_COLORS = {
    '--color-bg': '#0b0c11',
    '--color-bg-raised': '#14171f',
    '--color-surface': '#141a23',
    '--color-surface-hover': '#1e252d',
    '--color-surface-strong': '#202a33',
    '--color-border': '#283845',
    '--color-border-strong': '#22282e',
    '--color-text': '#f1f2ee',
    '--color-text-secondary': '#b0b5ae',
    '--color-text-muted': '#7e899c',
    '--color-accent': '#6384ce',
    '--color-accent-hover': '#81a2d9',
    '--color-accent-ink': '#11140b',
    '--color-success': '#9be4a5',
    '--color-warning': '#f2c879',
    '--color-danger': '#f18484',
    '--color-info': '#91bdeb',
} as const;

export type DesignColor = keyof typeof DESIGN_COLORS;
export type DesignColors = Record<DesignColor, string>;

export function isHexColor(value: unknown): value is string {
    return typeof value === 'string' && /^#[\da-f]{6}$/i.test(value);
}

export function parseDesignColors(raw: string | null): DesignColors {
    const colors: DesignColors = { ...DESIGN_COLORS };
    if (!raw) return colors;
    try {
        const saved: unknown = JSON.parse(raw);
        if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return colors;
        for (const name of Object.keys(colors) as DesignColor[]) {
            const value = (saved as Record<string, unknown>)[name];
            if (isHexColor(value)) colors[name] = value.toLowerCase();
        }
    } catch { /* Ignore malformed or unavailable local preferences. */ }
    return colors;
}
