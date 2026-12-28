import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";

const getImagePropsUrl = new URL("../node_modules/next/dist/shared/lib/image-external-get-image-props.js", import.meta.url).href;
const manifestUrl = new URL("../src/lib/bundledImages.json", import.meta.url).href;

// Run against the real Next image-props builder and manifest without a bundler.
registerHooks({
    resolve(specifier, context, nextResolve) {
        if (specifier === "next/image") return { shortCircuit: true, url: getImagePropsUrl };
        if (specifier.endsWith("bundledImages.json")) return { shortCircuit: true, url: manifestUrl };
        return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
        if (url === manifestUrl) {
            return {
                shortCircuit: true,
                format: "module",
                source: `export default ${readFileSync(new URL(url), "utf8")};`,
            };
        }
        return nextLoad(url, context);
    },
});

const { resolvePrefetchCandidate, createImagePrefetcher } = await import("../src/lib/imagePrefetch.ts");

function makeHarness({ concurrency = 2, taskTimeoutMs = 5000 } = {}) {
    const created = [];
    const idle = new Map();
    const timers = new Map();
    const state = { nextId: 1, bgAllowed: true };

    function makeImage() {
        const values = { decoding: "", fetchPriority: "", srcset: "", sizes: "", src: "", onload: null, onerror: null };
        const order = [];
        const target = { order };
        for (const prop of ["decoding", "fetchPriority", "srcset", "sizes", "src", "onload", "onerror"]) {
            Object.defineProperty(target, prop, {
                get() { return values[prop]; },
                set(value) {
                    order.push(prop);
                    values[prop] = value;
                },
            });
        }
        target.completeLoad = () => {
            const handler = target.onload;
            if (handler) handler();
        };
        target.completeError = () => {
            const handler = target.onerror;
            if (handler) handler();
        };
        created.push(target);
        return target;
    }

    const prefetcher = createImagePrefetcher({
        createImage: makeImage,
        scheduleIdle(callback) {
            const id = state.nextId++;
            idle.set(id, callback);
            return () => idle.delete(id);
        },
        setTimer(callback, ms) {
            const id = state.nextId++;
            timers.set(id, { callback, ms });
            return () => timers.delete(id);
        },
        canRunInBackground: () => state.bgAllowed,
        concurrency,
        taskTimeoutMs,
    });

    return {
        created,
        state,
        prefetcher,
        flushIdle() {
            const pending = [...idle.values()];
            idle.clear();
            for (const callback of pending) callback();
        },
        fireTimers() {
            const pending = [...timers.values()];
            timers.clear();
            for (const timer of pending) timer.callback();
        },
        bySrc(src) {
            return created.filter(img => img.src === src);
        },
    };
}

test("resolvePrefetchCandidate matches DeliveryImage prebuilt picture variants and sizes", () => {
    const result = resolvePrefetchCandidate({ src: "/images/hero-logo.png", sizes: "320px" });
    assert.equal(result.src, "/images/hero-logo.png");
    assert.equal(result.sizes, "320px");
    assert.match(result.srcSet, /\/images\/prebuilt\/hero-logo\.\d+\.[a-f0-9]+\.webp \d+w/);
    assert.ok(!result.srcSet.includes("/_next/image"));

    assert.equal(resolvePrefetchCandidate("/images/hero-logo.png").sizes, "100vw");
    assert.equal(resolvePrefetchCandidate({ src: "/images/hero-logo.png", width: 120 }).sizes, "120px");
});

test("resolvePrefetchCandidate leaves dynamic, stash and remote image URLs untouched", () => {
    for (const url of [
        "/api/gallery/media?key=event-covers%2Fabc%2Fmanaged-v1-photo.webp",
        "/api/images/AbCdEfGh12345678",
        "https://firebasestorage.googleapis.com/v0/b/club/o/team.jpg?alt=media&token=t",
        "https://relu.ufs.sh/f/photo.webp",
    ]) {
        assert.deepEqual(resolvePrefetchCandidate(url), { src: url });
        assert.deepEqual(resolvePrefetchCandidate({ src: url, sizes: "200px" }), { src: url });
    }
});

test("resolvePrefetchCandidate skips empty, inline and unsafe URLs", () => {
    for (const input of [
        "", "   ", null, undefined,
        { src: null }, { src: "" },
        "data:image/webp;base64,UklGRg==",
        "blob:https://reluclub.com/1234",
        "//evil.example/photo.png",
        "javascript:alert(1)",
    ]) {
        assert.equal(resolvePrefetchCandidate(input), null, String(input));
    }
});

test("background prefetch waits for idle, dedups URLs and respects concurrency and errors", async () => {
    const h = makeHarness({ concurrency: 2 });
    h.prefetcher.prefetch(["https://img.test/1.webp", "https://img.test/2.webp", null, "", "https://img.test/1.webp"]);
    h.prefetcher.prefetch(["https://img.test/3.webp", "https://img.test/2.webp"]);

    assert.equal(h.created.length, 0, "nothing downloads before idle");
    h.flushIdle();
    assert.equal(h.created.length, 2, "concurrency caps simultaneous downloads");
    assert.deepEqual(h.created.map(img => img.src), ["https://img.test/1.webp", "https://img.test/2.webp"]);
    for (const img of h.created) {
        assert.equal(img.fetchPriority, "low");
        assert.equal(img.decoding, "async");
    }

    h.created[0].completeError();
    assert.equal(h.created.length, 3, "an error frees its slot for the next queued image");
    assert.equal(h.bySrc("https://img.test/3.webp")[0], h.created[2]);

    h.created[1].completeLoad();
    assert.equal(h.created.length, 3, "no extra images are created once the queue drains");
    h.created[2].completeLoad();

    await h.prefetcher.whenIdle();
    for (const img of h.created) {
        assert.equal(img.onload, null);
        assert.equal(img.onerror, null);
    }

    h.prefetcher.prefetch(["https://img.test/1.webp", "https://img.test/3.webp"]);
    h.flushIdle();
    assert.equal(h.created.length, 3, "already completed URLs are never prefetched again");
});

test("immediate hover prefetch promotes queued background work and never double-fetches", async () => {
    const h = makeHarness({ concurrency: 2 });
    h.prefetcher.prefetch(["https://img.test/a.webp", "https://img.test/b.webp", "https://img.test/c.webp"]);
    assert.equal(h.created.length, 0);

    h.prefetcher.prefetch(["https://img.test/c.webp"], { immediate: true });
    assert.equal(h.bySrc("https://img.test/c.webp").length, 1, "promoted item starts before idle");
    assert.equal(h.bySrc("https://img.test/c.webp")[0].fetchPriority, "auto");
    assert.equal(h.bySrc("https://img.test/a.webp").length, 0, "untouched background items still wait for idle");

    h.prefetcher.prefetch(["https://img.test/c.webp"], { immediate: true });
    assert.equal(h.bySrc("https://img.test/c.webp").length, 1, "in-flight URLs are not fetched again");

    h.flushIdle();
    assert.equal(h.created.length, 2, "concurrency still caps background items");
    for (let i = 0; i < h.created.length; i++) h.created[i].completeLoad();
    await h.prefetcher.whenIdle();
    assert.equal(h.bySrc("https://img.test/c.webp").length, 1);
    assert.equal(h.bySrc("https://img.test/a.webp").length, 1);
    assert.equal(h.bySrc("https://img.test/b.webp").length, 1);
});

test("Save-Data mode skips background warming but still honors user intent", async () => {
    const h = makeHarness({ concurrency: 2 });
    h.state.bgAllowed = false;
    h.prefetcher.prefetch(["https://img.test/save.webp"]);
    h.flushIdle();
    assert.equal(h.created.length, 0);
    await h.prefetcher.whenIdle();

    h.prefetcher.prefetch(["https://img.test/save.webp"], { immediate: true });
    assert.equal(h.created.length, 1);
    h.created[0].completeLoad();

    h.state.bgAllowed = true;
    h.prefetcher.prefetch(["https://img.test/normal.webp"]);
    h.flushIdle();
    assert.equal(h.bySrc("https://img.test/normal.webp").length, 1);
    h.created.at(-1).completeLoad();
    await h.prefetcher.whenIdle();
});

test("srcset candidates assign sizes and srcset before src so only the chosen variant is fetched", () => {
    const h = makeHarness();
    h.prefetcher.prefetch([{ src: "/images/hero-logo.png", sizes: "320px" }], { immediate: true });
    const img = h.created[0];
    const srcIndex = img.order.indexOf("src");
    assert.ok(img.order.indexOf("sizes") < srcIndex);
    assert.ok(img.order.indexOf("srcset") < srcIndex);
    assert.match(img.srcset, /\/images\/prebuilt\/hero-logo\./);
    assert.equal(img.sizes, "320px");
});

test("stuck image timeouts release slots and ignore late events", async () => {
    const h = makeHarness({ concurrency: 1, taskTimeoutMs: 1000 });
    h.prefetcher.prefetch(["https://img.test/stuck.webp", "https://img.test/next.webp"]);
    h.flushIdle();
    assert.equal(h.created.length, 1);

    h.fireTimers();
    assert.equal(h.created.length, 2, "timeout starts the next queued image");

    const stuck = h.bySrc("https://img.test/stuck.webp")[0];
    stuck.completeLoad(); // onload was detached on timeout
    h.created[1].completeLoad();
    await h.prefetcher.whenIdle();
    assert.equal(h.created.length, 2);
});
