"use client";

import Link from "next/link";
import { ArrowLeft, Pause, Play, RotateCcw, StepForward } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

const GLYPHS: Record<string, string[]> = {
    "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
    "4": ["10010", "10010", "10010", "11111", "00010", "00010", "00010"],
};

const STEP_MS = 135;

export default function NotFoundLife() {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const engineRef = useRef<{
        grid: Uint8Array;
        next: Uint8Array;
        heat: Float32Array;
        cols: number;
        rows: number;
        cell: number;
        offsetX: number;
        offsetY: number;
        generation: number;
        population: number;
    } | null>(null);
    const drawRef = useRef<(() => void) | null>(null);
    const stepRef = useRef<(() => void) | null>(null);

    const [running, setRunning] = useState(true);
    const runningRef = useRef(true);
    const [stats, setStats] = useState({ generation: 0, population: 0 });

    const syncStats = useCallback(() => {
        const e = engineRef.current;
        if (e) setStats({ generation: e.generation, population: e.population });
    }, []);

    const seed404 = useCallback(() => {
        const e = engineRef.current;
        if (!e) return;
        e.grid.fill(0);
        e.heat.fill(0);
        e.generation = 0;

        const text = "404";
        const gap = 2;
        const patternW = text.length * 5 + (text.length - 1) * gap;
        const patternH = 7;
        const scale = Math.max(2, Math.floor(Math.min((e.cols * 0.78) / patternW, (e.rows * 0.52) / patternH)));
        const startCol = Math.floor((e.cols - patternW * scale) / 2);
        const startRow = Math.floor((e.rows - patternH * scale) / 2) - Math.floor(e.rows * 0.05);

        let cursorX = startCol;
        for (const char of text) {
            const glyph = GLYPHS[char];
            for (let gy = 0; gy < patternH; gy++) {
                for (let gx = 0; gx < 5; gx++) {
                    if (glyph[gy][gx] !== "1") continue;
                    for (let sy = 0; sy < scale; sy++) {
                        for (let sx = 0; sx < scale; sx++) {
                            const x = cursorX + gx * scale + sx;
                            const y = startRow + gy * scale + sy;
                            if (x >= 0 && x < e.cols && y >= 0 && y < e.rows) {
                                e.grid[y * e.cols + x] = 1;
                                e.heat[y * e.cols + x] = 1;
                            }
                        }
                    }
                }
            }
            cursorX += (5 + gap) * scale;
        }

        e.population = e.grid.reduce((sum, v) => sum + v, 0);
        syncStats();
        drawRef.current?.();
    }, [syncStats]);

    const stepSimulation = useCallback(() => {
        const e = engineRef.current;
        if (!e) return;
        const { grid, next, heat, cols, rows } = e;
        let population = 0;

        for (let y = 0; y < rows; y++) {
            const up = (y === 0 ? rows - 1 : y - 1) * cols;
            const mid = y * cols;
            const down = (y === rows - 1 ? 0 : y + 1) * cols;
            for (let x = 0; x < cols; x++) {
                const left = x === 0 ? cols - 1 : x - 1;
                const right = x === cols - 1 ? 0 : x + 1;
                const neighbors =
                    grid[up + left] + grid[up + x] + grid[up + right] +
                    grid[mid + left] + grid[mid + right] +
                    grid[down + left] + grid[down + x] + grid[down + right];
                const alive = grid[mid + x] === 1;
                const nextAlive = alive ? neighbors === 2 || neighbors === 3 : neighbors === 3;
                const idx = mid + x;
                next[idx] = nextAlive ? 1 : 0;
                heat[idx] = nextAlive ? Math.min(1, heat[idx] * 0.4 + 0.6) : heat[idx] * 0.78;
                if (nextAlive) population++;
            }
        }

        e.grid = next;
        e.next = grid;
        e.population = population;
        e.generation += 1;
        syncStats();
        drawRef.current?.();
    }, [syncStats]);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        if (reducedMotion) {
            runningRef.current = false;
            setRunning(false);
        }

        const resize = () => {
            const width = window.innerWidth;
            const height = window.innerHeight;
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            const cell = width < 640 ? 9 : 12;
            const cols = Math.ceil(width / cell);
            const rows = Math.ceil(height / cell);
            const prev = engineRef.current;

            canvas.width = Math.floor(cols * cell * dpr);
            canvas.height = Math.floor(rows * cell * dpr);
            canvas.style.width = `${cols * cell}px`;
            canvas.style.height = `${rows * cell}px`;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

            engineRef.current = {
                grid: new Uint8Array(cols * rows),
                next: new Uint8Array(cols * rows),
                heat: new Float32Array(cols * rows),
                cols,
                rows,
                cell,
                offsetX: 0,
                offsetY: 0,
                generation: prev?.generation ?? 0,
                population: prev?.population ?? 0,
            };
            seed404();
        };

        drawRef.current = () => {
            const e = engineRef.current;
            if (!e) return;
            const { grid, heat, cols, rows, cell } = e;
            const w = cols * cell;
            const h = rows * cell;

            ctx.fillStyle = "#0b0c11";
            ctx.fillRect(0, 0, w, h);

            ctx.strokeStyle = "rgba(40, 56, 69, 0.38)";
            ctx.lineWidth = 1;
            ctx.beginPath();
            for (let x = 0; x <= cols; x++) {
                ctx.moveTo(x * cell + 0.5, 0);
                ctx.lineTo(x * cell + 0.5, h);
            }
            for (let y = 0; y <= rows; y++) {
                ctx.moveTo(0, y * cell + 0.5);
                ctx.lineTo(w, y * cell + 0.5);
            }
            ctx.stroke();

            const inset = 1.5;
            const size = cell - inset * 2;
            for (let i = 0; i < grid.length; i++) {
                const x = (i % cols) * cell + inset;
                const y = Math.floor(i / cols) * cell + inset;
                if (grid[i]) {
                    const t = heat[i];
                    ctx.fillStyle = t > 0.92 ? "#81a2d9" : t > 0.5 ? "#6384ce" : "#4d6aa8";
                    ctx.fillRect(x, y, size, size);
                } else if (heat[i] > 0.04) {
                    ctx.fillStyle = `rgba(99, 132, 206, ${heat[i] * 0.24})`;
                    ctx.fillRect(x + 2, y + 2, size - 4, size - 4);
                }
            }
        };

        stepRef.current = stepSimulation;
        resize();
        window.addEventListener("resize", resize);
        return () => {
            window.removeEventListener("resize", resize);
            drawRef.current = null;
            stepRef.current = null;
        };
    }, [seed404, stepSimulation]);

    useEffect(() => {
        runningRef.current = running;
        if (!running) return;
        let last = performance.now();
        let frame = 0;
        const loop = (now: number) => {
            if (now - last >= STEP_MS) {
                stepRef.current?.();
                last = now;
            }
            frame = requestAnimationFrame(loop);
        };
        frame = requestAnimationFrame(loop);
        return () => cancelAnimationFrame(frame);
    }, [running]);

    const paintFromEvent = (clientX: number, clientY: number, erase: boolean) => {
        const canvas = canvasRef.current;
        const e = engineRef.current;
        if (!canvas || !e) return;
        const rect = canvas.getBoundingClientRect();
        const col = Math.floor((clientX - rect.left) / e.cell);
        const row = Math.floor((clientY - rect.top) / e.cell);
        for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
                const x = col + dx;
                const y = row + dy;
                if (x < 0 || x >= e.cols || y < 0 || y >= e.rows) continue;
                const idx = y * e.cols + x;
                if (erase || (dx === 0 && dy === 0)) {
                    const val = erase ? 0 : 1;
                    if (e.grid[idx] !== val) e.population += val ? 1 : -1;
                    e.grid[idx] = val;
                    e.heat[idx] = val;
                }
            }
        }
        syncStats();
        drawRef.current?.();
    };

    const drawingRef = useRef<{ active: boolean; erase: boolean }>({ active: false, erase: false });

    return (
        <div className="relative min-h-svh w-full overflow-hidden bg-[var(--color-bg)] text-[var(--color-text)]">
            <canvas
                ref={canvasRef}
                aria-hidden="true"
                className="fixed inset-0 block cursor-crosshair touch-none"
                onPointerDown={(ev) => {
                    ev.currentTarget.setPointerCapture(ev.pointerId);
                    drawingRef.current = { active: true, erase: ev.button === 2 || ev.shiftKey };
                    paintFromEvent(ev.clientX, ev.clientY, drawingRef.current.erase);
                }}
                onPointerMove={(ev) => {
                    if (drawingRef.current.active) paintFromEvent(ev.clientX, ev.clientY, drawingRef.current.erase);
                }}
                onPointerUp={() => { drawingRef.current.active = false; }}
                onPointerCancel={() => { drawingRef.current.active = false; }}
                onContextMenu={(ev) => ev.preventDefault()}
            />

            {/* Soft vignette keeps overlay copy legible without hiding the grid. */}
            <div
                aria-hidden="true"
                className="pointer-events-none fixed inset-0 bg-[linear-gradient(to_top,rgba(11,12,17,0.94),rgba(11,12,17,0.55)_26%,transparent_52%,transparent_85%,rgba(11,12,17,0.6))]"
            />

            <div className="pointer-events-none relative z-10 flex min-h-svh flex-col justify-between p-5 sm:p-8 lg:p-12">
                <div className="flex items-start justify-end">
                    <div className="flex items-center gap-6 font-mono text-xs">
                        <div>
                            <span className="block text-[10px] uppercase tracking-[0.16em] text-[var(--color-text-muted)]">Generation</span>
                            <span className="mt-1 block text-xl tabular-nums text-[var(--color-text)]">
                                {String(stats.generation).padStart(4, "0")}
                            </span>
                        </div>
                        <div className="border-l border-[var(--color-border)] pl-6">
                            <span className="block text-[10px] uppercase tracking-[0.16em] text-[var(--color-text-muted)]">Population</span>
                            <span className="mt-1 block text-xl tabular-nums text-[var(--color-accent-hover)]">{stats.population}</span>
                        </div>
                    </div>
                </div>

                <div className="mt-auto flex flex-col justify-between gap-6 pt-16 sm:flex-row sm:items-end">
                    <div>
                        <h1 className="text-[clamp(2.25rem,5vw,4rem)] font-medium leading-none tracking-[-0.04em] text-[var(--color-text)] drop-shadow-[0_2px_18px_rgba(11,12,17,0.95)]">
                            Page not found
                        </h1>
                        <Link
                            href="/"
                            className="pointer-events-auto mt-6 inline-flex h-11 items-center gap-2.5 bg-[var(--color-accent)] px-5 text-sm font-medium text-[var(--color-accent-ink)] transition-colors duration-150 hover:bg-[var(--color-accent-hover)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--color-accent)]"
                        >
                            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                            Back to home
                        </Link>
                    </div>

                    <div className="pointer-events-auto flex items-center gap-2">
                        <button
                            type="button"
                            aria-label={running ? "Pause simulation" : "Play simulation"}
                            title={running ? "Pause" : "Play"}
                            onClick={() => setRunning((v) => !v)}
                            className="inline-flex h-10 w-10 items-center justify-center border border-[var(--color-border)] bg-[rgba(20,23,31,0.9)] text-[var(--color-text)] transition-colors hover:border-[var(--color-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
                        >
                            {running ? <Pause className="h-3.5 w-3.5" aria-hidden="true" /> : <Play className="h-3.5 w-3.5" aria-hidden="true" />}
                        </button>
                        <button
                            type="button"
                            aria-label="Step simulation"
                            title="Step"
                            onClick={() => {
                                setRunning(false);
                                stepSimulation();
                            }}
                            className="inline-flex h-10 w-10 items-center justify-center border border-[var(--color-border)] bg-[rgba(20,23,31,0.9)] text-[var(--color-text)] transition-colors hover:border-[var(--color-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
                        >
                            <StepForward className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                            type="button"
                            aria-label="Reseed 404"
                            title="Reseed 404"
                            onClick={() => {
                                seed404();
                                setRunning(true);
                            }}
                            className="inline-flex h-10 w-10 items-center justify-center border border-[var(--color-border)] bg-[rgba(20,23,31,0.9)] text-[var(--color-text)] transition-colors hover:border-[var(--color-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
                        >
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
