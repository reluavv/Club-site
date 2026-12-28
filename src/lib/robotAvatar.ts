// Deterministic, username-hash geometric bot avatars. Pure functions only: no React, DOM or crypto.

export type RobotTone = "light" | "accent" | "steel";
export type RobotHeadShape = "square" | "rect" | "tall" | "hex" | "chamfer";
export type RobotEyeStyle = "dots" | "bars" | "happy" | "wink" | "dashes" | "ring";
export type RobotMouthStyle = "none" | "smile" | "dash" | "dot";
export type RobotDetailStyle = "none" | "antenna" | "ears";
export type RobotPattern = "grid" | "waves" | "cross";

export interface RobotSpec {
    tone: RobotTone;
    head: RobotHeadShape;
    visor: boolean;
    eyes: RobotEyeStyle;
    mouth: RobotMouthStyle;
    detail: RobotDetailStyle;
    winkLeft: boolean;
    pattern: RobotPattern;
    wavePhase: number;
}

/** Smooth sine curve sampled densely enough for a clean 1px stroke. */
export function sineWavePath(y: number, amplitude: number, wavelength: number, phase: number): string {
    const parts: string[] = [];
    for (let x = 0; x <= 200; x += 4) {
        const py = y + amplitude * Math.sin((x / wavelength) * Math.PI * 2 + phase);
        parts.push(`${x === 0 ? "M" : "L"}${x} ${py.toFixed(1)}`);
    }
    return parts.join(" ");
}

/** FNV-1a 32-bit hash over normalized username text. */
export function hashRobotSeed(seed: string): number {
    const normalized = seed.trim().toLowerCase() || "relu-bot";
    let hash = 0x811c9dc5;
    for (let i = 0; i < normalized.length; i++) {
        hash ^= normalized.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193);
    }
    return hash >>> 0;
}

function mulberry32(state: number) {
    let a = state >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export function robotSpecFromSeed(seed: string): RobotSpec {
    const next = mulberry32(hashRobotSeed(seed));
    const pick = <T>(items: readonly T[]): T => items[Math.floor(next() * items.length) % items.length];

    return {
        tone: pick<RobotTone>(["light", "accent", "steel"]),
        head: pick<RobotHeadShape>(["square", "rect", "tall", "hex", "chamfer"]),
        visor: next() < 0.42,
        eyes: pick<RobotEyeStyle>(["dots", "dots", "bars", "happy", "wink", "dashes", "ring"]),
        mouth: pick<RobotMouthStyle>(["none", "none", "none", "smile", "dash", "dot"]),
        detail: pick<RobotDetailStyle>(["none", "none", "antenna", "ears"]),
        winkLeft: next() < 0.5,
        pattern: pick<RobotPattern>(["grid", "waves", "cross"]),
        wavePhase: Math.round(next() * Math.PI * 2 * 100) / 100,
    };
}
