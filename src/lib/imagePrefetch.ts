import { getImageProps } from "next/image";
import manifest from "@/lib/bundledImages.json";

const bundled = manifest as Record<string, { width: number; file: string }[]>;
// Keep in sync with DeliveryImage: only these local paths go through next/image.
const optimizableLocal = /^\/(?:images|avatars)\/(?:[\w-]+\/)*[\w.-]+$/;

export type PrefetchImageInput = string | {
    src: string | null | undefined;
    sizes?: string;
    unoptimized?: boolean;
    width?: number;
};

export interface PrefetchImageCandidate {
    src: string;
    srcSet?: string;
    sizes?: string;
}

/**
 * Resolves the exact URL(s) DeliveryImage will put on the wire, so prefetching
 * never warms a different resource (e.g. a raw JPEG instead of prebuilt WebP).
 */
export function resolvePrefetchCandidate(input: PrefetchImageInput | null | undefined): PrefetchImageCandidate | null {
    if (!input) return null;
    const opts = typeof input === "string" ? { src: input } : input;
    const src = typeof opts.src === "string" ? opts.src.trim() : "";
    if (!src || src.startsWith("data:") || src.startsWith("blob:") || src.startsWith("//")) return null;
    if (!src.startsWith("/") && !/^https?:\/\//i.test(src)) return null;

    const variants = !opts.unoptimized && Object.hasOwn(bundled, src) ? bundled[src] : undefined;
    if (variants) {
        // Same picture/source markup as DeliveryImage's prebuilt branch.
        const sizes = opts.sizes ?? (opts.width ? `${opts.width}px` : "100vw");
        const srcSet = variants.map(({ width, file }) => `/images/prebuilt/${file} ${width}w`).join(", ");
        return { src, srcSet, sizes };
    }

    const unoptimized = opts.unoptimized || !optimizableLocal.test(src);
    const { props } = getImageProps({
        src,
        alt: "",
        unoptimized,
        ...(opts.width ? { width: opts.width } : { fill: true }),
        ...(opts.sizes ? { sizes: opts.sizes } : {}),
    });
    if (typeof props.src !== "string" || !props.src) return null;
    return props.srcSet ? { src: props.src, srcSet: props.srcSet, sizes: props.sizes } : { src: props.src };
}

/** Structural subset of HTMLImageElement so tests can drive loads deterministically. */
export interface PrefetchImageHandle {
    decoding: string;
    fetchPriority: string;
    srcset: string;
    sizes: string;
    src: string;
    onload: ((...args: never[]) => void) | null;
    onerror: ((...args: never[]) => void) | null;
}

export interface ImagePrefetcherDeps {
    createImage: () => PrefetchImageHandle;
    /** Schedules background work; returns a cancel function. */
    scheduleIdle: (callback: () => void) => () => void;
    /** Schedules a timeout; returns a cancel function. */
    setTimer: (callback: () => void, ms: number) => () => void;
    /** False when Save-Data or a 2G connection should skip background warming. */
    canRunInBackground: () => boolean;
    concurrency?: number;
    taskTimeoutMs?: number;
}

interface Task {
    key: string;
    candidate: PrefetchImageCandidate;
    immediate: boolean;
}

export function createImagePrefetcher(deps: ImagePrefetcherDeps) {
    const concurrency = Math.max(1, deps.concurrency ?? 4);
    const timeoutMs = deps.taskTimeoutMs ?? 20_000;
    // URLs already started (in flight or finished); never fetched twice.
    const started = new Set<string>();
    const urgentQueue: Task[] = [];
    const backgroundQueue: Task[] = [];
    const backgroundByKey = new Map<string, Task>();
    const active = new Set<() => void>();
    let idleCancel: (() => void) | null = null;
    let backgroundReady = false;
    const idleWaiters: Array<() => void> = [];

    const settleWaiters = () => {
        if (active.size > 0 || urgentQueue.length > 0 || backgroundQueue.length > 0) return;
        while (idleWaiters.length) idleWaiters.shift()!();
    };

    const pump = () => {
        while (active.size < concurrency) {
            let task = urgentQueue.shift();
            if (!task && backgroundReady && backgroundQueue.length) {
                task = backgroundQueue.shift()!;
                backgroundByKey.delete(task.key);
            }
            if (!task) break;
            run(task);
        }
        settleWaiters();
    };

    const run = (task: Task) => {
        started.add(task.key);
        const img = deps.createImage();
        let finished = false;
        let cancelTimer: (() => void) | null = null;
        const finish = () => {
            if (finished) return;
            finished = true;
            cancelTimer?.();
            img.onload = null;
            img.onerror = null;
            active.delete(finish);
            pump();
        };
        active.add(finish);
        img.onload = finish;
        img.onerror = finish;
        cancelTimer = deps.setTimer(finish, timeoutMs);
        try {
            img.decoding = "async";
            img.fetchPriority = task.immediate ? "auto" : "low";
            if (task.candidate.srcSet) {
                img.sizes = task.candidate.sizes || "100vw";
                img.srcset = task.candidate.srcSet;
            }
            img.src = task.candidate.src;
        } catch {
            finish();
        }
    };

    const scheduleBackground = () => {
        if (idleCancel || backgroundReady || backgroundQueue.length === 0) return;
        idleCancel = deps.scheduleIdle(() => {
            idleCancel = null;
            if (!deps.canRunInBackground()) {
                backgroundByKey.clear();
                backgroundQueue.length = 0;
                settleWaiters();
                return;
            }
            backgroundReady = true;
            pump();
        });
    };

    return {
        prefetch(inputs: (PrefetchImageInput | null | undefined)[], options?: { immediate?: boolean }) {
            const immediate = options?.immediate === true;
            let addedBackground = false;
            for (const input of inputs) {
                const candidate = resolvePrefetchCandidate(input);
                if (!candidate) continue;
                const key = candidate.src;
                if (started.has(key)) continue;

                if (immediate) {
                    // Promote a queued background item instead of letting it wait for idle.
                    const queued = backgroundByKey.get(key);
                    if (queued) {
                        const index = backgroundQueue.indexOf(queued);
                        if (index !== -1) backgroundQueue.splice(index, 1);
                        backgroundByKey.delete(key);
                        queued.immediate = true;
                        urgentQueue.push(queued);
                    } else if (!urgentQueue.some(task => task.key === key)) {
                        urgentQueue.push({ key, candidate, immediate: true });
                    }
                } else {
                    if (!deps.canRunInBackground() || backgroundByKey.has(key)) continue;
                    const task: Task = { key, candidate, immediate: false };
                    backgroundByKey.set(key, task);
                    backgroundQueue.push(task);
                    addedBackground = true;
                }
            }
            if (addedBackground) scheduleBackground();
            pump();
            settleWaiters();
        },
        whenIdle(): Promise<void> {
            if (active.size === 0 && urgentQueue.length === 0 && backgroundQueue.length === 0) {
                return Promise.resolve();
            }
            return new Promise(resolve => idleWaiters.push(resolve));
        },
    };
}

let shared: ReturnType<typeof createImagePrefetcher> | undefined;

function getSharedPrefetcher() {
    if (shared) return shared;
    shared = createImagePrefetcher({
        createImage: () => new window.Image(),
        scheduleIdle: callback => {
            if (typeof window.requestIdleCallback === "function") {
                const id = window.requestIdleCallback(() => callback(), { timeout: 1500 });
                return () => window.cancelIdleCallback(id);
            }
            const id = window.setTimeout(callback, 200);
            return () => window.clearTimeout(id);
        },
        setTimer: (callback, ms) => {
            const id = window.setTimeout(callback, ms);
            return () => window.clearTimeout(id);
        },
        canRunInBackground: () => {
            const connection = (navigator as Navigator & {
                connection?: { saveData?: boolean; effectiveType?: string };
            }).connection;
            if (connection?.saveData) return false;
            return connection?.effectiveType !== "slow-2g" && connection?.effectiveType !== "2g";
        },
        concurrency: 4,
    });
    return shared;
}

/**
 * Warms image URLs into the browser cache. Background calls use low-priority
 * idle-time requests; `immediate: true` is for hover/focus intent and runs now.
 */
export function prefetchImages(
    inputs: (PrefetchImageInput | null | undefined)[],
    options?: { immediate?: boolean },
) {
    if (typeof window === "undefined" || inputs.length === 0) return;
    getSharedPrefetcher().prefetch(inputs, options);
}

/** Immediate prefetch for pointer/focus intent on a single image. */
export function prefetchImage(input: PrefetchImageInput | null | undefined) {
    if (input == null) return;
    prefetchImages([input], { immediate: true });
}
