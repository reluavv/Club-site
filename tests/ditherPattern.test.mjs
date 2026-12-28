import test from "node:test";
import assert from "node:assert/strict";
import { organicDitherPaths } from "../src/lib/ditherPattern.ts";

test("organic dither patches are deterministic, bounded and split into core/soft densities", () => {
    const opts = {
        width: 300,
        height: 200,
        step: 6,
        seed: 7,
        blobs: [{ x: 0.5, y: 0.5, rx: 0.25, ry: 0.3, weight: 1.2, rot: 0.4 }],
    };
    const a = organicDitherPaths(opts);
    const b = organicDitherPaths(opts);
    assert.deepEqual(a, b, "same seed/config gives identical patch");

    assert.ok(a.count > 200, `expected a substantial patch, got ${a.count} dots`);
    assert.ok(a.core.length > 0 && a.soft.length > 0);
    assert.ok(a.core.includes("M") && a.soft.includes("M"));

    const xs = [...(a.core + a.soft).matchAll(/M(\d+) (\d+)/g)].map(m => Number(m[1]));
    const ys = [...(a.core + a.soft).matchAll(/M(\d+) (\d+)/g)].map(m => Number(m[2]));
    assert.ok(xs.every(x => x > 0 && x <= opts.width));
    assert.ok(ys.every(y => y > 0 && y <= opts.height));

    const empty = organicDitherPaths({ width: 100, height: 100, blobs: [] });
    assert.equal(empty.count, 0);
    assert.equal(empty.core, "");
});
