// Decorative sci-fi waveform separator for the masthead. Pure server-rendered SVG + CSS motion.
function sinePath(centerY: number, amplitude: number, wavelength: number, phase: number, startX: number, endX: number) {
    const parts: string[] = [];
    for (let x = startX; x <= endX; x += 5) {
        const y = centerY + amplitude * Math.sin(((x - startX) / wavelength) * Math.PI * 2 + phase);
        parts.push(`${x === startX ? "M" : "L"}${x} ${y.toFixed(1)}`);
    }
    return parts.join(" ");
}

const TICKS_PATH = Array.from({ length: 19 }, (_, i) => {
    const x = 16 + i * 32;
    return `M${x} 12V18M${x} 142V148`;
}).join("");

// Each path is extended past the viewBox by one full wavelength for seamless looping.
const WAVE_A = sinePath(80, 44, 220, 0, 0, 860);
const WAVE_B = sinePath(80, 30, 180, 1.2, -180, 820);
const WAVE_C = sinePath(80, 34, 140, 0.5, 0, 780);

export default function SignalWave() {
    return (
        <div className="signal-wave" aria-hidden="true">
            <svg viewBox="0 0 640 160" preserveAspectRatio="none" className="signal-wave-svg">
                <defs>
                    <clipPath id="relu-signal-clip">
                        <rect x="0" y="0" width="640" height="160" />
                    </clipPath>
                    <linearGradient id="relu-signal-fade-x" x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0" stopColor="#ffffff" stopOpacity="0" />
                        <stop offset="0.08" stopColor="#ffffff" stopOpacity="1" />
                        <stop offset="0.92" stopColor="#ffffff" stopOpacity="1" />
                        <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
                    </linearGradient>
                    <mask id="relu-signal-fade" maskUnits="userSpaceOnUse" x="0" y="0" width="640" height="160">
                        <rect x="0" y="0" width="640" height="160" fill="url(#relu-signal-fade-x)" />
                    </mask>
                    <linearGradient id="relu-signal-scan-trail" x1="1" y1="0" x2="0" y2="0">
                        <stop offset="0" stopColor="var(--color-accent)" stopOpacity="0.16" />
                        <stop offset="1" stopColor="var(--color-accent)" stopOpacity="0" />
                    </linearGradient>
                </defs>

                {/* Framing rails, tick ruler and center axis */}
                <path d="M0 12H640M0 148H640" stroke="var(--color-border)" strokeWidth="1" opacity="0.65" vectorEffect="non-scaling-stroke" fill="none" />
                <path d={TICKS_PATH} stroke="var(--color-border)" strokeWidth="1" opacity="0.7" vectorEffect="non-scaling-stroke" fill="none" />
                <line x1="0" y1="80" x2="640" y2="80" stroke="var(--color-border)" strokeWidth="1" strokeDasharray="3 6" opacity="0.85" vectorEffect="non-scaling-stroke" />

                {/* Layered overlapping sine harmonics */}
                <g clipPath="url(#relu-signal-clip)" mask="url(#relu-signal-fade)">
                    <g className="signal-drift-a">
                        <path d={WAVE_A} fill="none" stroke="var(--color-accent)" strokeWidth="1.5" opacity="0.28" vectorEffect="non-scaling-stroke" />
                    </g>
                    <g className="signal-drift-b">
                        <path d={WAVE_B} fill="none" stroke="var(--color-accent)" strokeWidth="1.4" opacity="0.4" vectorEffect="non-scaling-stroke" />
                    </g>
                    <g className="signal-drift-c">
                        <path d={WAVE_C} fill="none" stroke="var(--color-accent)" strokeWidth="7" opacity="0.14" vectorEffect="non-scaling-stroke" />
                        <path d={WAVE_C} fill="none" stroke="var(--color-accent-hover)" strokeWidth="2" opacity="0.95" vectorEffect="non-scaling-stroke" />
                    </g>
                </g>

                {/* Sweeping oscilloscope scan cursor */}
                <g className="signal-scan">
                    <rect x="0" y="12" width="42" height="136" fill="url(#relu-signal-scan-trail)" />
                    <line x1="42" y1="12" x2="42" y2="148" stroke="var(--color-accent-hover)" strokeWidth="1.2" opacity="0.45" vectorEffect="non-scaling-stroke" />
                    <rect x="38.5" y="76.5" width="7" height="7" fill="var(--color-accent-hover)" />
                </g>

                {/* Terminal ports */}
                <rect x="0" y="71" width="9" height="18" fill="var(--color-accent)" />
                <rect x="631" y="71" width="9" height="18" fill="var(--color-accent)" />
            </svg>
        </div>
    );
}
