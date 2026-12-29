import type { ReactNode } from "react";
import { robotSpecFromSeed, sineWavePath, type RobotEyeStyle, type RobotMouthStyle, type RobotSpec } from "@/lib/robotAvatar";

const GRID_PATH = Array.from({ length: 9 }, (_, i) => {
    const p = (i + 1) * 20;
    return `M${p} 0V200M0 ${p}H200`;
}).join("");

const CROSS_PATH = Array.from({ length: 10 }, (_, row) =>
    Array.from({ length: 10 }, (__, col) => {
        const x = col * 20 + 10;
        const y = row * 20 + 10;
        return `M${x - 2} ${y}H${x + 2}M${x} ${y - 2}V${y + 2}`;
    }).join(""),
).join("");

function renderPattern(spec: RobotSpec): ReactNode {
    const common = { fill: "none", stroke: "var(--color-accent)", opacity: 0.18 } as const;
    if (spec.pattern === "grid") {
        return <path {...common} strokeWidth={1.2} d={GRID_PATH} />;
    }
    if (spec.pattern === "cross") {
        return <path {...common} strokeWidth={1.3} d={CROSS_PATH} />;
    }
    return <>
        {[62, 92, 122, 152].map((y, i) => (
            <path
                key={y}
                {...common}
                strokeWidth={1.3}
                d={sineWavePath(y, 18, 116 + i * 14, spec.wavePhase + i * 1.35)}
            />
        ))}
    </>;
}

function singleEye(style: Exclude<RobotEyeStyle, "wink">, cx: number, ey: number, ink: string): ReactNode {
    switch (style) {
        case "bars":
            return <rect x={cx - 2.5} y={ey - 6.5} width={5} height={13} rx={2.5} fill={ink} />;
        case "happy":
            return <path d={`M ${cx - 6} ${ey + 2} Q ${cx} ${ey - 5.5} ${cx + 6} ${ey + 2}`} fill="none" stroke={ink} strokeWidth={3.4} strokeLinecap="round" />;
        case "dashes":
            return <rect x={cx - 6} y={ey - 2} width={12} height={4} rx={2} fill={ink} />;
        case "ring":
            return <circle cx={cx} cy={ey} r={5.5} fill="none" stroke={ink} strokeWidth={3} />;
        default:
            return <circle cx={cx} cy={ey} r={5.2} fill={ink} />;
    }
}

function renderEyes(style: RobotEyeStyle, lx: number, rx: number, ey: number, ink: string, winkLeft: boolean): ReactNode {
    if (style === "wink") {
        const arcX = winkLeft ? lx : rx;
        const dotX = winkLeft ? rx : lx;
        return <>
            {singleEye("happy", arcX, ey, ink)}
            {singleEye("dots", dotX, ey, ink)}
        </>;
    }
    return <>
        {singleEye(style, lx, ey, ink)}
        {singleEye(style, rx, ey, ink)}
    </>;
}

function renderMouth(style: RobotMouthStyle, my: number, ink: string): ReactNode {
    switch (style) {
        case "smile":
            return <path d={`M 94 ${my - 1} Q 100 ${my + 5} 106 ${my - 1}`} fill="none" stroke={ink} strokeWidth={3.2} strokeLinecap="round" />;
        case "dash":
            return <rect x={94} y={my - 1.6} width={12} height={3.2} rx={1.6} fill={ink} />;
        case "dot":
            return <circle cx={100} cy={my + 1} r={2.8} fill={ink} />;
        default:
            return null;
    }
}

export default function RobotAvatar({ seed, className = "" }: { seed: string; className?: string }) {
    const spec = robotSpecFromSeed(seed);
    // Strictly monochromatic blue/slate tones taken from the live theme tokens.
    const body = spec.tone === "light"
        ? "var(--color-text)"
        : spec.tone === "accent"
            ? "var(--color-accent)"
            : "var(--color-surface-strong)";
    const onShellInk = spec.tone === "steel" ? "var(--color-accent-hover)" : "var(--color-bg)";
    const onVisorInk = spec.tone === "accent" ? "var(--color-accent-hover)" : "var(--color-accent)";

    const headNode = (() => {
        switch (spec.head) {
            case "rect": return <rect x={56} y={70} width={88} height={68} rx={3} fill={body} />;
            case "tall": return <rect x={62} y={60} width={76} height={86} rx={3} fill={body} />;
            case "hex": return <polygon points="72,62 128,62 144,104 128,146 72,146 56,104" fill={body} />;
            case "chamfer": return <polygon points="72,62 128,62 142,76 142,132 128,146 72,146 58,132 58,76" fill={body} />;
            default: return <rect x={60} y={62} width={80} height={82} fill={body} />;
        }
    })();

    return (
        <svg
            viewBox="0 0 200 200"
            width="100%"
            height="100%"
            preserveAspectRatio="xMidYMid slice"
            className={`robot-avatar ${className}`.trim()}
            aria-hidden="true"
            focusable="false"
        >
            {/* Same fill as the card background so the faint pattern barely registers */}
            <rect width="200" height="200" fill="var(--color-bg)" />
            {renderPattern(spec)}

            {spec.detail === "antenna" && <>
                <rect x={98.5} y={48} width={3} height={20} fill={body} />
                <rect x={96} y={42} width={8} height={8} fill={body} />
            </>}
            {spec.detail === "ears" && <>
                <rect x={48} y={96} width={14} height={18} rx={2} fill={body} />
                <rect x={138} y={96} width={14} height={18} rx={2} fill={body} />
            </>}

            {headNode}
            {spec.visor && <rect x={69} y={81} width={62} height={44} rx={5} fill="var(--color-bg)" />}

            {spec.visor
                ? <>
                    {renderEyes(spec.eyes, 86, 114, 100, onVisorInk, spec.winkLeft)}
                    {renderMouth(spec.mouth, 113, onVisorInk)}
                </>
                : <>
                    {renderEyes(spec.eyes, 86, 114, 102, onShellInk, spec.winkLeft)}
                    {renderMouth(spec.mouth, 121, onShellInk)}
                </>}
        </svg>
    );
}
