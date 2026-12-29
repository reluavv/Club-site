"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import Modal from "@/components/ui/Modal";

export interface ImageCropperProps {
    file: File;
    onCancel: () => void;
    onApply: (croppedFile: File) => void;
    /** Square output by default; width/height ratio. */
    aspectRatio?: number;
    outputSize?: number;
    title?: string;
}

const DEFAULT_SIZE = 320;
const OUTPUT_SIZE = 800;

/**
 * Custom 1:1 image cropper (square, zero-radius, DESIGN.md styling).
 * Preview CSS matrix and export canvas matrix use identical transform order
 * so the exported pixels match the on-screen crop exactly.
 */
export default function ImageCropper({
    file,
    onCancel,
    onApply,
    aspectRatio = 1,
    outputSize = OUTPUT_SIZE,
    title = "Crop profile photo",
}: ImageCropperProps) {
    const [src, setSrc] = useState("");
    const [img, setImg] = useState<HTMLImageElement | null>(null);
    const [boxSize, setBoxSize] = useState(DEFAULT_SIZE);
    const [boxHeight, setBoxHeight] = useState(DEFAULT_SIZE);
    const [zoom, setZoom] = useState(1);
    const [rotation, setRotation] = useState(0); // 0 | 90 | 180 | 270 (clockwise)
    const [offset, setOffset] = useState({ x: 0, y: 0 });
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);

    const viewportRef = useRef<HTMLDivElement>(null);
    const dragRef = useRef<{ pointerId: number; startX: number; startY: number; originX: number; originY: number } | null>(null);

    useEffect(() => {
        // Strict Mode in development runs setup → cleanup → setup; without the
        // `cancelled` guard the revoked first URL's late onerror would set an
        // error overlay on top of the second URL that loads fine.
        let cancelled = false;
        const url = URL.createObjectURL(file);
        setSrc(url);
        setImg(null);
        setError("");
        const image = new window.Image();
        image.onload = () => {
            if (cancelled) return;
            setImg(image);
            setError("");
            setZoom(1);
            setRotation(0);
            setOffset({ x: 0, y: 0 });
        };
        image.onerror = () => {
            if (cancelled) return;
            setError("This image could not be read. Choose a JPG, PNG or WebP file.");
        };
        image.src = url;
        return () => {
            cancelled = true;
            image.onload = null;
            image.onerror = null;
            image.src = "";
            URL.revokeObjectURL(url);
        };
    }, [file]);

    // Track responsive crop frame dimensions.
    useEffect(() => {
        const el = viewportRef.current;
        if (!el) return;
        const measure = () => {
            const width = el.clientWidth || DEFAULT_SIZE;
            const height = el.clientHeight || Math.round(width / aspectRatio);
            setBoxSize(width);
            setBoxHeight(height);
        };
        measure();
        const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
        observer?.observe(el);
        return () => observer?.disconnect();
    }, [aspectRatio]);

    const naturalW = img?.naturalWidth || 1;
    const naturalH = img?.naturalHeight || 1;
    const rotatedW = rotation % 180 === 0 ? naturalW : naturalH;
    const rotatedH = rotation % 180 === 0 ? naturalH : naturalW;
    const baseScale = Math.max(boxSize / rotatedW, boxHeight / rotatedH);
    const scale = baseScale * zoom;

    const maxOffsetX = Math.max(0, (rotatedW * scale - boxSize) / 2);
    const maxOffsetY = Math.max(0, (rotatedH * scale - boxHeight) / 2);

    const clampToBounds = useCallback((x: number, y: number, nextScale: number, nextRotation: number) => {
        const rw = nextRotation % 180 === 0 ? naturalW : naturalH;
        const rh = nextRotation % 180 === 0 ? naturalH : naturalW;
        const base = img ? Math.max(boxSize / rw, boxHeight / rh) : 1;
        const s = base * nextScale;
        const mx = Math.max(0, (rw * s - boxSize) / 2);
        const my = Math.max(0, (rh * s - boxHeight) / 2);
        return { x: Math.max(-mx, Math.min(mx, x)), y: Math.max(-my, Math.min(my, y)) };
    }, [img, naturalW, naturalH, boxSize, boxHeight]);

    // Re-clamp pan on frame resize or image load; handlers clamp zoom/rotation directly.
    useEffect(() => {
        if (!img) return;
        setOffset(current => clampToBounds(current.x, current.y, zoom, rotation));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [boxSize, boxHeight, img, clampToBounds]);

    const applyZoom = useCallback((nextZoom: number) => {
        const z = Math.min(4, Math.max(1, nextZoom));
        setZoom(z);
        setOffset(current => clampToBounds(current.x, current.y, z, rotation));
    }, [clampToBounds, rotation]);

    // Non-passive wheel listener so zooming the image never scrolls the page/modal behind it.
    useEffect(() => {
        const el = viewportRef.current;
        if (!el || !img) return;
        const onWheel = (event: WheelEvent) => {
            event.preventDefault();
            const factor = event.deltaY < 0 ? 1.06 : 1 / 1.06;
            setZoom(currentZoom => {
                const next = Math.min(4, Math.max(1, currentZoom * factor));
                setOffset(current => clampToBounds(current.x, current.y, next, rotation));
                return next;
            });
        };
        el.addEventListener("wheel", onWheel, { passive: false });
        return () => el.removeEventListener("wheel", onWheel);
    }, [img, rotation, clampToBounds]);

    const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
        if (!img || busy) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        dragRef.current = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            originX: offset.x,
            originY: offset.y,
        };
    };

    const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
        const drag = dragRef.current;
        if (!drag || drag.pointerId !== event.pointerId) return;
        const nextX = drag.originX + (event.clientX - drag.startX);
        const nextY = drag.originY + (event.clientY - drag.startY);
        setOffset({
            x: Math.max(-maxOffsetX, Math.min(maxOffsetX, nextX)),
            y: Math.max(-maxOffsetY, Math.min(maxOffsetY, nextY)),
        });
    };

    const endPointer = (event: ReactPointerEvent<HTMLDivElement>) => {
        if (dragRef.current?.pointerId === event.pointerId) {
            dragRef.current = null;
            if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                event.currentTarget.releasePointerCapture(event.pointerId);
            }
        }
    };

    const onViewportKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
        const step = event.shiftKey ? 12 : 2;
        let dx = 0, dy = 0;
        if (event.key === "ArrowLeft") dx = step;
        else if (event.key === "ArrowRight") dx = -step;
        else if (event.key === "ArrowUp") dy = step;
        else if (event.key === "ArrowDown") dy = -step;
        else return;
        event.preventDefault();
        setOffset(current => ({
            x: Math.max(-maxOffsetX, Math.min(maxOffsetX, current.x + dx)),
            y: Math.max(-maxOffsetY, Math.min(maxOffsetY, current.y + dy)),
        }));
    };

    const rotate90 = () => {
        const nextRotation = (rotation + 90) % 360;
        setRotation(nextRotation);
        setOffset(current => clampToBounds(current.x, current.y, zoom, nextRotation));
    };

    const reset = () => {
        setZoom(1);
        setRotation(0);
        setOffset({ x: 0, y: 0 });
    };

    const handleApply = async () => {
        if (!img || busy) return;
        setBusy(true);
        setError("");
        try {
            const outW = outputSize;
            const outH = Math.max(1, Math.round(outputSize / aspectRatio));
            const canvas = document.createElement("canvas");
            canvas.width = outW;
            canvas.height = outH;
            const ctx = canvas.getContext("2d");
            if (!ctx) throw new Error("Canvas is unavailable in this browser.");
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = "high";

            // Fill background in case a rotated non-square source still leaves corner pixels.
            ctx.fillStyle = "#0b0c11";
            ctx.fillRect(0, 0, outW, outH);

            const outScaleX = outW / boxSize;
            const outScaleY = outH / boxHeight;
            ctx.save();
            // Match CSS transform: translate(center + pan) rotate(deg) scale(s) translate(-W/2, -H/2)
            ctx.translate(outW / 2 + offset.x * outScaleX, outH / 2 + offset.y * outScaleY);
            ctx.rotate((rotation * Math.PI) / 180);
            ctx.scale(scale * outScaleX, scale * outScaleY);
            ctx.drawImage(img, -naturalW / 2, -naturalH / 2, naturalW, naturalH);
            ctx.restore();

            const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/webp", 0.92));
            const finalBlob = blob || await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png"));
            if (!finalBlob) throw new Error("Could not encode the cropped image.");
            const isWebp = finalBlob.type === "image/webp";
            const ext = isWebp ? ".webp" : ".png";
            const baseName = file.name.replace(/\.[^.]+$/, "").replace(/[^\w-]+/g, "-") || "profile";
            const cropped = new File([finalBlob], `${baseName}-crop${ext}`, { type: isWebp ? "image/webp" : "image/png" });
            onApply(cropped);
        } catch (e) {
            setError(e instanceof Error ? e.message : "Could not crop this image.");
            setBusy(false);
        }
    };

    return (
        <Modal onDismiss={busy ? () => {} : onCancel} label={title}>
            <div className="w-full max-w-xl border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)]">
                <div className="flex items-center justify-between border-b border-[var(--color-border)] px-5 py-4">
                    <div>
                        <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--color-text-muted)]">Image / Crop</p>
                        <h2 className="mt-0.5 text-lg font-semibold tracking-tight">{title}</h2>
                    </div>
                    <button type="button" onClick={onCancel} disabled={busy} className="border border-[var(--color-border)] px-3 py-1.5 text-xs text-[var(--color-text-secondary)] hover:bg-[var(--color-surface)]">
                        Close
                    </button>
                </div>

                <div className="grid gap-5 p-5 sm:grid-cols-[minmax(0,1fr)_11rem] sm:items-start">
                    <div className="min-w-0">
                        <div
                            ref={viewportRef}
                            role="group"
                            aria-label="Crop frame. Drag to position, use arrow keys to nudge, or scroll to zoom."
                            tabIndex={0}
                            data-initial-focus=""
                            onKeyDown={onViewportKeyDown}
                            onPointerDown={onPointerDown}
                            onPointerMove={onPointerMove}
                            onPointerUp={endPointer}
                            onPointerCancel={endPointer}
                            className="relative aspect-square w-full touch-none select-none overflow-hidden border border-[var(--color-border)] bg-[#07080b] outline-none focus-visible:outline-2 focus-visible:outline-[var(--color-accent-hover)]"
                            style={{ cursor: img ? "grab" : "default", aspectRatio: String(aspectRatio) }}
                        >
                            {src && img && (
                                /* eslint-disable-next-line @next/next/no-img-element */
                                <img
                                    src={src}
                                    alt="Crop preview"
                                    draggable={false}
                                    className="pointer-events-none absolute left-0 top-0 max-w-none select-none"
                                    style={{
                                        width: naturalW,
                                        height: naturalH,
                                        transformOrigin: "0 0",
                                        transform: `translate(${boxSize / 2 + offset.x}px, ${boxHeight / 2 + offset.y}px) rotate(${rotation}deg) scale(${scale}) translate(${-naturalW / 2}px, ${-naturalH / 2}px)`,
                                    }}
                                />
                            )}
                            {!img && !error && (
                                <div className="absolute inset-0 grid place-items-center font-mono text-xs text-[var(--color-text-muted)]">Loading image…</div>
                            )}
                            {!img && error && (
                                <div className="absolute inset-0 grid place-items-center bg-[#07080b] p-4 text-center text-sm text-[var(--color-danger)]">{error}</div>
                            )}
                            {/* Architectural thirds grid + frame border */}
                            <div className="pointer-events-none absolute inset-0" aria-hidden="true">
                                <span className="absolute inset-y-0 left-1/3 w-px bg-white/20" />
                                <span className="absolute inset-y-0 left-2/3 w-px bg-white/20" />
                                <span className="absolute inset-x-0 top-1/3 h-px bg-white/20" />
                                <span className="absolute inset-x-0 top-2/3 h-px bg-white/20" />
                                <span className="absolute left-0 top-0 h-3 w-3 border-l-2 border-t-2 border-[var(--color-accent-hover)]" />
                                <span className="absolute right-0 top-0 h-3 w-3 border-r-2 border-t-2 border-[var(--color-accent-hover)]" />
                                <span className="absolute bottom-0 left-0 h-3 w-3 border-b-2 border-l-2 border-[var(--color-accent-hover)]" />
                                <span className="absolute bottom-0 right-0 h-3 w-3 border-b-2 border-r-2 border-[var(--color-accent-hover)]" />
                            </div>
                        </div>
                        <div className="mt-2 flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[var(--color-text-muted)]">
                            <span>Drag to position · arrows to nudge</span>
                            <span>{outputSize}×{Math.round(outputSize / aspectRatio)} px</span>
                        </div>
                    </div>

                    <div className="space-y-4">
                        <div>
                            <div className="mb-1.5 flex items-center justify-between text-xs">
                                <label htmlFor="crop-zoom" className="font-medium text-[var(--color-text-secondary)]">Zoom</label>
                                <span className="font-mono text-[var(--color-text-muted)]">{Math.round(zoom * 100)}%</span>
                            </div>
                            <input
                                id="crop-zoom"
                                type="range"
                                min={1}
                                max={4}
                                step={0.01}
                                value={zoom}
                                disabled={!img || busy}
                                onChange={e => applyZoom(Number(e.target.value))}
                                className="w-full accent-[var(--color-accent)]"
                            />
                        </div>
                        <div className="grid gap-2">
                            <button
                                type="button"
                                onClick={rotate90}
                                disabled={!img || busy}
                                className="w-full border border-[var(--color-border)] px-3 py-2 text-left text-xs font-medium text-[var(--color-text)] hover:bg-[var(--color-surface)] disabled:opacity-40"
                            >
                                Rotate 90° <span className="float-right font-mono text-[var(--color-text-muted)]">{rotation}°</span>
                            </button>
                            <button
                                type="button"
                                onClick={reset}
                                disabled={!img || busy}
                                className="w-full border border-[var(--color-border)] px-3 py-2 text-left text-xs font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-surface)] disabled:opacity-40"
                            >
                                Reset view
                            </button>
                        </div>
                    </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--color-border)] px-5 py-4">
                    <button
                        type="button"
                        onClick={onCancel}
                        disabled={busy}
                        className="border border-[var(--color-border)] px-4 py-2.5 text-sm font-medium text-[var(--color-text)] hover:bg-[var(--color-surface)]"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={handleApply}
                        disabled={!img || busy}
                        className="border border-[var(--color-accent)] bg-[var(--color-accent)] px-5 py-2.5 text-sm font-semibold text-[#11140b] hover:bg-[var(--color-accent-hover)] disabled:opacity-50"
                    >
                        {busy ? "Applying…" : "Apply crop"}
                    </button>
                </div>
            </div>
        </Modal>
    );
}
