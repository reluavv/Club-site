import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import ts from "typescript";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const srcRoot = new URL("../src/", import.meta.url).href;

registerHooks({
    resolve(specifier, context, nextResolve) {
        if (specifier === "@/lib/robotAvatar") {
            return { shortCircuit: true, url: new URL("lib/robotAvatar.ts", srcRoot).href };
        }
        return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
        if (url.endsWith(".tsx")) {
            const source = readFileSync(new URL(url), "utf8");
            const { outputText } = ts.transpileModule(source, {
                fileName: "RobotAvatar.tsx",
                compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX },
            });
            return { shortCircuit: true, format: "module", source: outputText };
        }
        return nextLoad(url, context);
    },
});

const { robotSpecFromSeed, hashRobotSeed, sineWavePath } = await import("../src/lib/robotAvatar.ts");
const { default: RobotAvatar } = await import("../src/components/ui/RobotAvatar.tsx");

test("robot spec is deterministic and normalized by username", () => {
    const a = robotSpecFromSeed("Ada Lovelace");
    assert.deepEqual(a, robotSpecFromSeed("Ada Lovelace"));
    assert.deepEqual(a, robotSpecFromSeed("  ada lovelace  "));
    assert.deepEqual(a, robotSpecFromSeed("ADA LOVELACE"));
    assert.notDeepEqual(a, robotSpecFromSeed("Grace Hopper"));

    for (const empty of ["", "   "]) {
        assert.deepEqual(robotSpecFromSeed(empty), robotSpecFromSeed("relu-bot"));
        assert.equal(hashRobotSeed(empty), hashRobotSeed("relu-bot"));
    }
});

test("specs only contain valid trait values and cover every minimal variant", () => {
    const heads = new Set();
    const eyes = new Set();
    const mouths = new Set();
    const details = new Set();
    const tones = new Set();
    const patterns = new Set();

    for (let i = 0; i < 500; i++) {
        const spec = robotSpecFromSeed(`member-${i}`);
        assert.equal(typeof spec.visor, "boolean");
        assert.equal(typeof spec.winkLeft, "boolean");
        assert.ok(Number.isFinite(spec.wavePhase) && spec.wavePhase >= 0 && spec.wavePhase <= Math.PI * 2 + 0.01);

        heads.add(spec.head);
        eyes.add(spec.eyes);
        mouths.add(spec.mouth);
        details.add(spec.detail);
        tones.add(spec.tone);
        patterns.add(spec.pattern);
    }

    assert.equal(heads.size, 5, "all head shapes appear");
    assert.equal(eyes.size, 6, "all eye styles appear");
    assert.equal(mouths.size, 4, "all mouth styles (including none) appear");
    assert.equal(details.size, 3, "all detail styles (including none) appear");
    assert.deepEqual([...tones].sort(), ["accent", "light", "steel"]);
    assert.deepEqual([...patterns].sort(), ["cross", "grid", "waves"]);
});

test("sineWavePath produces smooth bounded wave paths", () => {
    const d = sineWavePath(100, 18, 120, 0);
    assert.match(d, /^M0 100\.0 L4 /);
    const ys = [...d.matchAll(/[ML][\d.]+ ([\d.]+)/g)].map(m => Number(m[1]));
    assert.ok(Math.max(...ys) <= 118.01 && Math.min(...ys) >= 81.99);
});

test("SVG avatars stay minimal, monochromatic on theme tokens and distinct", () => {
    const names = Array.from({ length: 200 }, (_, i) => `Student Member ${i + 1}`);
    const svgs = names.map(name => renderToStaticMarkup(createElement(RobotAvatar, { seed: name })));
    const unique = new Set(svgs);

    assert.ok(unique.size >= 180, `expected distinct avatars, got ${unique.size}/200`);
    for (const svg of svgs) {
        assert.match(svg, /^<svg /);
        assert.match(svg, /<\/svg>$/);
        assert.ok(svg.includes('preserveAspectRatio="xMidYMid slice"'));
        assert.ok(svg.includes('fill="var(--color-bg)"'), "background matches card background");
        assert.ok(!/#[0-9a-f]{3,8}\b/i.test(svg), "no hardcoded colors; uses theme tokens only");
        assert.ok(svg.includes('opacity="0.18"'), "pattern is visible but stays behind the figure");
        const shapes = svg.match(/<(rect|circle|path|polygon|line|polyline)\b/g) ?? [];
        assert.ok(shapes.length <= 16, `avatar stays simple (${shapes.length} shapes)`);
        assert.ok(!svg.includes("<defs"), "no filters, gradients or heavy defs");
    }

    assert.equal(
        renderToStaticMarkup(createElement(RobotAvatar, { seed: "Student Member 1" })),
        svgs[0],
        "same username renders identical markup",
    );
});
