"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

const motionPreference = "(prefers-reduced-motion: reduce)";
function subscribeMotionPreference(change: () => void) {
    const query = window.matchMedia(motionPreference);
    query.addEventListener("change", change);
    return () => query.removeEventListener("change", change);
}

const WIDTH = 640;
const CENTER_Y = 66;
const HALF_PERIOD = 160; // fundamental wavelength = 320px -> two square steps across the band
const AMPLITUDE = 30;
const MAX_TERMS = 14;
const SAMPLES = 320; // dx = 2px; square-wave jumps at 160/320/480 land on exact samples
const STAGE_TERMS = [1, 2, 4, 8, 14] as const;
const LABELS = STAGE_TERMS.map(n => `k = ${n}`);

const OMEGA = Math.PI / HALF_PERIOD;
const SCALE = (4 * AMPLITUDE) / Math.PI;

// Precomputed odd-harmonic sin tables (no trig calls inside the animation loop).
const SIN_TABLE: Float32Array[] = Array.from({ length: MAX_TERMS }, (_, k) => {
    const n = 2 * k + 1;
    const table = new Float32Array(SAMPLES + 1);
    for (let i = 0; i <= SAMPLES; i++) table[i] = Math.sin(n * OMEGA * (i * 2));
    return table;
});

function easeOutCubic(t: number) {
    return 1 - (1 - t) ** 3;
}

function easeInOutCubic(t: number) {
    return t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
}

function weightsForTerms(terms: number) {
    const w = new Float32Array(MAX_TERMS);
    for (let k = 0; k < terms; k++) w[k] = 1;
    return w;
}

function buildPath(weights: Float32Array, envelope: number) {
    const parts: string[] = [];
    for (let i = 0; i <= SAMPLES; i++) {
        let sum = 0;
        for (let k = 0; k < MAX_TERMS; k++) {
            if (weights[k] !== 0) sum += (weights[k] * SIN_TABLE[k][i]) / (2 * k + 1);
        }
        const y = CENTER_Y - SCALE * sum * envelope;
        parts.push(`${i === 0 ? "M" : "L"}${(i * 2).toFixed(1)} ${y.toFixed(2)}`);
    }
    return parts.join(" ");
}

function valueAt(weights: Float32Array, x: number) {
    let sum = 0;
    for (let k = 0; k < MAX_TERMS; k++) {
        if (weights[k] !== 0) sum += (weights[k] * Math.sin((2 * k + 1) * OMEGA * x)) / (2 * k + 1);
    }
    return CENTER_Y - SCALE * sum;
}

const SQUARE_D = "M0 36L160 36L160 96L320 96L320 36L480 36L480 96L640 96";
const BAR_COUNT = MAX_TERMS;

export default function SignalWave() {
    const reduceMotion = useSyncExternalStore(subscribeMotionPreference, () => window.matchMedia(motionPreference).matches, () => false);
    const [stageLabel, setStageLabel] = useState(0);
    const curveRef = useRef<SVGPathElement>(null);
    const glowRef = useRef<SVGPathElement>(null);
    const groupRef = useRef<SVGGElement>(null);
    const probeRef = useRef<SVGGElement>(null);
    const barRefs = useRef<(SVGRectElement | null)[]>([]);

    useEffect(() => {
        const initialStage = reduceMotion ? 2 : 0;
        const weights = weightsForTerms(STAGE_TERMS[initialStage]);

        const renderStatic = () => {
            const d = buildPath(weights, 1);
            curveRef.current?.setAttribute("d", d);
            glowRef.current?.setAttribute("d", d);
            groupRef.current?.setAttribute("opacity", "0.58");
            barRefs.current.forEach((bar, k) => {
                if (!bar) return;
                const h = weights[k] * (18 / Math.sqrt(2 * k + 1));
                bar.setAttribute("height", h.toFixed(2));
                bar.setAttribute("y", (134 - h).toFixed(2));
            });
        };

        if (reduceMotion) {
            renderStatic();
            return;
        }

        let raf = 0;
        const startTime = performance.now();
        let stage = initialStage;
        let fromWeights = new Float32Array(weights);
        let toWeights = new Float32Array(weights);
        let morphStart = -1;
        let nextStageAt = startTime + 2200; // after pageenter settles

        const advance = (now: number) => {
            stage = (stage + 1) % STAGE_TERMS.length;
            fromWeights = new Float32Array(weights);
            toWeights = weightsForTerms(STAGE_TERMS[stage]);
            morphStart = now;
            setStageLabel(stage);
        };

        const tick = (now: number) => {
            const elapsed = now - startTime;
            const enter = easeOutCubic(Math.min(1, elapsed / 1200));

            if (morphStart >= 0) {
                let done = true;
                for (let k = 0; k < MAX_TERMS; k++) {
                    const local = Math.max(0, Math.min(1, (now - morphStart - k * 24) / 780));
                    if (local < 1) done = false;
                    const e = easeInOutCubic(local);
                    weights[k] = fromWeights[k] + (toWeights[k] - fromWeights[k]) * e;
                }
                if (done) {
                    morphStart = -1;
                    nextStageAt = now + 2100; // hold each shape briefly so stages read clearly
                }
            } else if (now >= nextStageAt) {
                advance(now);
            }

            const d = buildPath(weights, enter);
            curveRef.current?.setAttribute("d", d);
            glowRef.current?.setAttribute("d", d);
            groupRef.current?.setAttribute("opacity", (0.58 * Math.min(1, elapsed / 700)).toFixed(3));

            // Left-to-right stroke trace during pageenter, then remove dashes.
            if (curveRef.current) {
                if (elapsed < 1400) {
                    const draw = easeOutCubic(Math.min(1, elapsed / 1300));
                    curveRef.current.setAttribute("stroke-dasharray", "1 1");
                    curveRef.current.setAttribute("stroke-dashoffset", (1 - draw).toFixed(4));
                } else {
                    curveRef.current.setAttribute("stroke-dasharray", "none");
                    curveRef.current.setAttribute("stroke-dashoffset", "0");
                }
            }

            barRefs.current.forEach((bar, k) => {
                if (!bar) return;
                const h = weights[k] * (18 / Math.sqrt(2 * k + 1)) * enter;
                bar.setAttribute("height", h.toFixed(2));
                bar.setAttribute("y", (134 - h).toFixed(2));
            });

            // Probe point glides along the exact morphed curve.
            if (probeRef.current) {
                const px = ((elapsed * 0.042) % (WIDTH + 80)) - 40;
                const py = valueAt(weights, px) * enter + CENTER_Y * (1 - enter);
                probeRef.current.setAttribute("transform", `translate(${px.toFixed(1)} ${py.toFixed(2)})`);
                probeRef.current.setAttribute("opacity", px >= 4 && px <= WIDTH - 4 ? "1" : "0");
            }

            raf = requestAnimationFrame(tick);
        };

        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, [reduceMotion]);

    return (
        <div className="signal-wave" aria-hidden="true">
            <svg viewBox="0 0 640 140" preserveAspectRatio="none" className="signal-wave-svg">
                <defs>
                    <linearGradient id="relu-fourier-fade-x" x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0" stopColor="#ffffff" stopOpacity="0" />
                        <stop offset="0.07" stopColor="#ffffff" stopOpacity="1" />
                        <stop offset="0.93" stopColor="#ffffff" stopOpacity="1" />
                        <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
                    </linearGradient>
                    <mask id="relu-fourier-fade" maskUnits="userSpaceOnUse" x="0" y="0" width="640" height="140">
                        <rect x="0" y="0" width="640" height="140" fill="url(#relu-fourier-fade-x)" />
                    </mask>
                </defs>

                <line x1="0" y1={CENTER_Y} x2={WIDTH} y2={CENTER_Y} stroke="var(--color-border)" strokeWidth="1" strokeDasharray="2 6" opacity="0.5" vectorEffect="non-scaling-stroke" />
                <line x1="0" y1="134" x2={WIDTH} y2="134" stroke="var(--color-border)" strokeWidth="1" opacity="0.35" vectorEffect="non-scaling-stroke" />
                <path d={`M0 56V76M${WIDTH} 56V76`} stroke="var(--color-border)" strokeWidth="1.5" opacity="0.6" vectorEffect="non-scaling-stroke" />

                <g mask="url(#relu-fourier-fade)">
                    {/* Dashed square-wave target */}
                    <path d={SQUARE_D} fill="none" stroke="var(--color-accent)" strokeWidth="1.1" strokeDasharray="3 5" opacity="0.15" vectorEffect="non-scaling-stroke" />

                    {/* Harmonic spectrum bars reflecting current lerped term weights */}
                    <g fill="var(--color-accent)">
                        {Array.from({ length: BAR_COUNT }, (_, k) => {
                            const step = (WIDTH - 48) / BAR_COUNT;
                            return (
                                <rect
                                    key={k}
                                    ref={el => { barRefs.current[k] = el; }}
                                    x={(24 + k * step).toFixed(1)}
                                    width={3}
                                    y={134}
                                    height={0}
                                    rx={1}
                                    opacity={0.42}
                                />
                            );
                        })}
                    </g>

                    <g ref={groupRef} opacity="0">
                        <path ref={glowRef} d="" fill="none" stroke="var(--color-accent)" strokeWidth={5} strokeOpacity={0.12} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                        <path ref={curveRef} d="" pathLength={1} fill="none" stroke="var(--color-accent-hover)" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                    </g>

                    {reduceMotion ? null : (
                        <g ref={probeRef} opacity="0">
                            <circle r={6} fill="var(--color-accent)" opacity={0.2} />
                            <circle r={2.2} fill="var(--color-accent-hover)" />
                        </g>
                    )}
                </g>
            </svg>
            <div className="signal-wave-meta">
                <span>∑ sin(nωx)/n</span>
                <span key={reduceMotion ? "static" : stageLabel} className="signal-wave-stage">{reduceMotion ? "k = 4" : LABELS[stageLabel]}</span>
            </div>
        </div>
    );
}
