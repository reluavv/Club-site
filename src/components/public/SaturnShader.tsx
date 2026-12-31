"use client";

import { useEffect, useRef, useState } from "react";
import { getSaturnUniforms } from "./saturnScene";

/**
 * Full-screen blue, Bayer-dithered Saturn background on WebGPU (WGSL), sharing
 * AuthVisualShader's blue palette and 8x8 Bayer matrix. Renders a turbulent gas
 * giant (half poking out of the right screen edge), Keplerian-spinning rings with
 * whiter glowing bands, three cratered moons, stars and random-time shooting
 * stars inside the shader. Static square <picture> fallbacks (wide/portrait)
 * align 1:1 via max-dimension UVs and crossfade away completely when ready.
 */

const SHADER = /* wgsl */ `
struct Uniforms {
    resolution: vec2f,
    time: f32,
    focal: f32,
    center: vec2f,
    roll: f32,
    _pad: f32,
    camPos: vec4f,
    mA: vec4f,
    mB: vec4f,
};

@group(0) @binding(0) var<uniform> u: Uniforms;

struct VsOut {
    @builtin(position) pos: vec4f,
};

@vertex
fn vsMain(@builtin(vertex_index) vid: u32) -> VsOut {
    var positions = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
    var out: VsOut;
    out.pos = vec4f(positions[vid], 0.0, 1.0);
    return out;
}

fn hash11(n: f32) -> f32 {
    var x = fract(n * 0.1031);
    x *= x + 33.33;
    x *= x + x;
    return fract(x);
}

fn hash31(p: vec3f) -> f32 {
    var q = fract(p * 0.1031);
    q += dot(q, q.zyx + 31.32);
    return fract((q.x + q.y) * q.z);
}

fn hash33(p: vec3f) -> vec3f {
    var q = fract(p * vec3f(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yxz + 33.33);
    return fract((q.xxy + q.yxx) * q.zyx);
}

fn noise3(p: vec3f) -> f32 {
    let i = floor(p);
    let f = fract(p);
    let w = f * f * (3.0 - 2.0 * f);
    let n000 = hash31(i);
    let n100 = hash31(i + vec3f(1.0, 0.0, 0.0));
    let n010 = hash31(i + vec3f(0.0, 1.0, 0.0));
    let n110 = hash31(i + vec3f(1.0, 1.0, 0.0));
    let n001 = hash31(i + vec3f(0.0, 0.0, 1.0));
    let n101 = hash31(i + vec3f(1.0, 0.0, 1.0));
    let n011 = hash31(i + vec3f(0.0, 1.0, 1.0));
    let n111 = hash31(i + vec3f(1.0, 1.0, 1.0));
    return mix(
        mix(mix(n000, n100, w.x), mix(n010, n110, w.x), w.y),
        mix(mix(n001, n101, w.x), mix(n011, n111, w.x), w.y),
        w.z
    );
}

fn fbm(p: vec3f) -> f32 {
    var sum = 0.0;
    var amp = 0.5;
    var q = p;
    for (var i = 0; i < 5; i++) {
        sum += amp * noise3(q);
        q = q * 2.07 + vec3f(1.7, 9.2, 3.1);
        amp *= 0.5;
    }
    return sum;
}

// Same blue ramp as AuthVisualShader: bg (#0b0c11) -> border (#283845) ->
// accent (#6384ce) -> accent-hover (#81a2d9) -> pale slate blue.
fn bluePalette(t: f32) -> vec3f {
    let x = clamp(t, 0.0, 1.0);
    let c0 = vec3f(0.043, 0.047, 0.067);
    let c1 = vec3f(0.157, 0.220, 0.271);
    let c2 = vec3f(0.388, 0.518, 0.808);
    let c3 = vec3f(0.506, 0.635, 0.851);
    let c4 = vec3f(0.773, 0.831, 0.902);
    if (x < 0.28) { return mix(c0, c1, x / 0.28); }
    if (x < 0.58) { return mix(c1, c2, (x - 0.28) / 0.30); }
    if (x < 0.84) { return mix(c2, c3, (x - 0.58) / 0.26); }
    return mix(c3, c4, (x - 0.84) / 0.16);
}

fn bayer8(p: vec2u) -> f32 {
    let x = p.x;
    let y = p.y;
    var v: u32 = 0u;
    v |= ((y >> 2u) & 1u) << 5u;
    v |= ((x >> 2u) & 1u) << 4u;
    v |= ((y >> 1u) & 1u) << 3u;
    v |= ((x >> 1u) & 1u) << 2u;
    v |= (y & 1u) << 1u;
    v |= (x & 1u);
    let b = (v ^ (v >> 1u)) & 0x3fu;
    return (f32(b) + 0.5) / 64.0;
}

const POLAR: f32 = 0.902;
const R_IN: f32 = 1.24;
const R_OUT: f32 = 2.32;

fn hitSpheroid(ro: vec3f, rd: vec3f, center: vec3f, polar: f32) -> f32 {
    let rel = ro - center;
    let o = vec3f(rel.x, rel.y / polar, rel.z);
    let d = vec3f(rd.x, rd.y / polar, rd.z);
    let a = dot(d, d);
    let b = dot(o, d);
    let c = dot(o, o) - 1.0;
    let disc = b * b - a * c;
    if (disc < 0.0) { return -1.0; }
    let s = sqrt(disc);
    let t0 = (-b - s) / a;
    if (t0 > 0.0) { return t0; }
    let t1 = (-b + s) / a;
    if (t1 > 0.0) { return t1; }
    return -1.0;
}

fn hitSphere(ro: vec3f, rd: vec3f, center: vec3f, radius: f32) -> f32 {
    let oc = ro - center;
    let b = dot(oc, rd);
    let c = dot(oc, oc) - radius * radius;
    let disc = b * b - c;
    if (disc < 0.0) { return -1.0; }
    let s = sqrt(disc);
    let t0 = -b - s;
    if (t0 > 0.0) { return t0; }
    let t1 = -b + s;
    if (t1 > 0.0) { return t1; }
    return -1.0;
}

fn saturnShadow(pos: vec3f, sunDir: vec3f) -> f32 {
    let o = vec3f(pos.x, pos.y / POLAR, pos.z);
    let d = normalize(vec3f(sunDir.x, sunDir.y / POLAR, sunDir.z));
    let tca = max(-dot(o, d), 0.0);
    if (tca <= 0.001) { return 1.0; }
    return smoothstep(0.92, 1.1, length(o + d * tca));
}

fn ringEnvelope(r: f32) -> f32 {
    if (r < R_IN || r > R_OUT) { return 0.0; }
    var d = 0.0;
    if (r < 1.52) {
        d = 0.24 + 0.14 * ((r - R_IN) / (1.52 - R_IN));
        d *= smoothstep(R_IN, R_IN + 0.03, r);
    } else if (r < 1.95) {
        d = 0.86 * smoothstep(1.52, 1.55, r);
    } else if (r < 2.03) {
        d = 0.05;
    } else {
        d = 0.55 * smoothstep(2.03, 2.045, r);
        if (r > 2.2 && r < 2.225) { d *= 0.3; }
    }
    d *= smoothstep(R_OUT, R_OUT - 0.02, r);
    return clamp(d, 0.0, 1.0);
}

fn ringProfile(r: f32, rc: vec2f) -> vec2f {
    var density = ringEnvelope(r);
    if (density <= 0.0) { return vec2f(0.0); }
    let ringlets = 0.84 + 0.16 * sin(r * 175.0 + 2.5 * sin(r * 43.0));
    let clumpNoise = noise3(vec3f(rc.x * 5.0 + r * 3.0, rc.y * 5.0, r * 18.0));
    let clumpFine = noise3(vec3f(rc.x * 11.0, rc.y * 11.0 + r * 5.0, r * 40.0));
    let clumps = 0.8 + 0.3 * clumpNoise + 0.1 * (clumpFine - 0.5);
    density = clamp(density * ringlets * clumps, 0.0, 1.0);
    let albedo = clamp(0.42 + 0.58 * ringEnvelope(r), 0.0, 1.0);
    return vec2f(density, albedo);
}

fn ringShadowOnPlanet(p: vec3f, sunDir: vec3f) -> f32 {
    if (abs(sunDir.y) < 1e-3) { return 1.0; }
    let tPlane = -p.y / sunDir.y;
    if (tPlane <= 0.0) { return 1.0; }
    let hp = p + sunDir * tPlane;
    let d = 0.5 * (ringEnvelope(length(hp.xz)) + ringEnvelope(length((hp + sunDir * 0.08).xz)));
    return 1.0 - d * 0.78;
}

fn planetShade(p: vec3f, sunDir: vec3f, camPos: vec3f, time: f32) -> f32 {
    let n = normalize(vec3f(p.x, p.y / (POLAR * POLAR), p.z));
    let viewDir = normalize(camPos - p);
    let spin = time * 0.035;
    let cs = cos(spin);
    let sn = sin(spin);
    let rp = vec3f(p.x * cs - p.z * sn, p.y, p.x * sn + p.z * cs);
    let lat = rp.y / POLAR;

    let q = vec3f(rp.x * 2.3, lat * 15.0, rp.z * 2.3);
    let w1 = fbm(q + vec3f(0.0, time * 0.01, 0.0));
    let w2 = fbm(q * 1.6 + vec3f(w1 * 2.8, w1 * 2.1, -w1 * 2.4));
    let grain = noise3(rp * 34.0) - 0.5;
    let band = 0.58
        + 0.19 * sin(lat * 21.0 + w2 * 4.6)
        + 0.10 * sin(lat * 47.0 + w1 * 5.5)
        + 0.22 * (w2 - 0.45)
        + 0.05 * grain;
    let equator = exp(-lat * lat * 8.0) * 0.14;
    let polar = 1.0 - smoothstep(0.55, 0.98, abs(lat)) * 0.36;

    let ndl = dot(n, sunDir);
    let diffuse = smoothstep(-0.16, 0.78, ndl);
    let tnd = ndl / 0.2;
    let twilight = exp(-tnd * tnd) * 0.1;
    let rShadow = ringShadowOnPlanet(p, sunDir);
    let fresnel = pow(1.0 - max(dot(n, viewDir), 0.0), 2.6);
    let haze = fresnel * (0.16 + 0.34 * smoothstep(-0.2, 0.6, ndl));

    return clamp(((band * polar + equator) * (diffuse * mix(0.3, 1.0, rShadow)) + 0.03 + twilight + haze) * 1.1, 0.0, 1.0);
}

fn craterLayer(dir: vec3f, scale: f32) -> f32 {
    let p = dir * scale;
    let base = floor(p);
    var bestD = 1e9;
    var bestRnd = vec3f(0.0);
    for (var dz = -1; dz <= 1; dz++) {
        for (var dy = -1; dy <= 1; dy++) {
            for (var dx = -1; dx <= 1; dx++) {
                let cell = base + vec3f(f32(dx), f32(dy), f32(dz));
                let rnd = hash33(cell);
                let center = cell + 0.32 + rnd * 0.36;
                let d = length(p - center);
                if (d < bestD) {
                    bestD = d;
                    bestRnd = rnd;
                }
            }
        }
    }
    if (bestRnd.z < 0.12) { return 0.0; }
    let cr = 0.31 + 0.07 * bestRnd.y;
    let x = bestD / cr;
    if (x > 1.8) { return 0.0; }
    let crAng = cr / scale;
    let depth = crAng * 0.28;
    let bowl = select(0.0, -depth * (1.0 - x * x), x < 1.0);
    let xr = (x - 1.02) / 0.19;
    let rim = depth * 0.85 * exp(-xr * xr);
    return bowl + rim;
}

fn moonHeight(dir: vec3f) -> f32 {
    // Larger relative craters so they stay visible on the small moons.
    return craterLayer(dir, 2.2) + craterLayer(dir, 4.6);
}

fn moonShade(p: vec3f, center: vec3f, radius: f32, seed: f32, sunDir: vec3f) -> f32 {
    let local = (p - center) / radius;
    let sp = u.time * 0.03 + seed;
    let cs = cos(sp);
    let sn = sin(sp);
    let rot = vec3f(local.x * cs - local.z * sn, local.y, local.x * sn + local.z * cs);
    let n0 = normalize(rot);

    let t1 = normalize(cross(n0, vec3f(0.0, 1.0, 0.017)));
    let t2 = cross(n0, t1);
    let eps = 0.0035;
    let h0 = moonHeight(n0);
    let hx = moonHeight(normalize(n0 + t1 * eps));
    let hy = moonHeight(normalize(n0 + t2 * eps));
    let gx = (hx - h0) / eps;
    let gy = (hy - h0) / eps;
    let n = normalize(n0 - (t1 * gx + t2 * gy) * 0.85);

    let sunLocal = normalize(vec3f(sunDir.x * cs + sunDir.z * sn, sunDir.y, -sunDir.x * sn + sunDir.z * cs));
    let maria = fbm(n0 * 3.0 + vec3f(seed, 0.0, 0.0));
    let albedo = clamp(0.68 + 0.14 * (maria - 0.5) + h0 * 8.0, 0.2, 1.0);

    let ndl = dot(n, sunLocal);
    let diffuse = smoothstep(-0.03, 0.5, ndl);
    return clamp(albedo * (0.04 + diffuse * 1.15), 0.0, 1.0);
}

fn stars(rd: vec3f) -> f32 {
    // Two star layers: sparse bright stars and finer dust-like stars.
    var sum = 0.0;
    let c1 = floor(rd * 170.0);
    let h1 = hash31(c1);
    if (h1 > 0.993) {
        let center = (c1 + 0.5) / 170.0;
        let d = length(normalize(center) - rd);
        sum += smoothstep(0.0055, 0.0, d) * (0.5 + 0.5 * fract(h1 * 73.1));
    }
    let c2 = floor(rd * 320.0);
    let h2 = hash31(c2 + vec3f(7.1, 3.3, 1.7));
    if (h2 > 0.994) {
        let center = (c2 + 0.5) / 320.0;
        let d = length(normalize(center) - rd);
        sum += smoothstep(0.004, 0.0, d) * 0.45;
    }
    return sum;
}

fn toUv(fx: f32, fyTop: f32) -> vec2f {
    let m = max(u.resolution.x, u.resolution.y);
    return vec2f((fx - 0.5) * u.resolution.x / m, (0.5 - fyTop) * u.resolution.y / m);
}

// Shooting stars triggered at pseudo-random times and along random sky paths,
// integrated in the shader (replaces the DOM shooting-star component).
fn shootingStars(time: f32, uv: vec2f) -> f32 {
    var total = 0.0;
    for (var s = 0; s < 2; s++) {
        let fs = f32(s);
        let period = 6.9 + fs * 4.3; // Irregular overlapping schedules
        let shifted = max(time + fs * 2.9, 0.0);
        let win = floor(shifted / period);
        let local = shifted - win * period;
        let r1 = hash11(win * 1.37 + fs * 19.1 + 1.0);
        let r2 = hash11(win * 2.91 + fs * 7.7 + 5.0);
        let r3 = hash11(win * 4.13 + fs * 3.1 + 11.0);
        let start = 0.6 + r1 * (period - 2.8);
        let dur = 0.9 + 0.7 * r2;
        let p = (local - start) / dur;
        if (p > 0.0 && p < 1.0) {
            let fxA = 0.2 + r2 * 0.72;
            let fyA = 0.05 + r3 * 0.30;
            let travel = 0.20 + 0.16 * r3;
            let startP = toUv(fxA, fyA);
            let endP = toUv(min(fxA + travel, 1.05), fyA + 0.14 + 0.1 * r2);
            let dirV = endP - startP;
            let dirN = dirV / max(length(dirV), 1e-5);
            let head = startP + dirV * p;
            let tailLen = min(0.13, length(dirV) * p);
            let tail = head - dirN * tailLen;
            let seg = head - tail;
            let segLen2 = max(dot(seg, seg), 1e-8);
            let tProj = clamp(dot(uv - tail, seg) / segLen2, 0.0, 1.0);
            let closest = tail + seg * tProj;
            let d = length(uv - closest);
            let fade = sin(p * 3.14159265);
            let core = exp(-d * d / 0.0000045) * (0.35 + 0.65 * tProj);
            let halo = exp(-d / 0.0045) * 0.3 * tProj;
            total += (core + halo) * fade;
        }
    }
    return total;
}

@fragment
fn fsMain(in: VsOut) -> @location(0) vec4f {
    let res = u.resolution;
    // Height-consistent UV normalized by max dimension so square cover fallback matches 1:1.
    let frag = vec2f(in.pos.x, res.y - in.pos.y);
    let uv = (frag - 0.5 * res) / max(res.x, res.y);

    let ro = u.camPos.xyz;
    let fwd = normalize(-ro);
    let right0 = normalize(cross(fwd, vec3f(0.0, 1.0, 0.0)));
    let up0 = cross(right0, fwd);
    let cr = cos(u.roll);
    let sr = sin(u.roll);
    let rightR = right0 * cr + up0 * sr;
    let upR = up0 * cr - right0 * sr;

    let rd = normalize(fwd * u.focal + rightR * (uv.x - u.center.x) + upR * (uv.y - u.center.y));
    let sunDir = normalize(vec3f(-0.72, 0.35, -0.62));
    let t = u.time;

    let tS = hitSpheroid(ro, rd, vec3f(0.0), POLAR);
    let tA = hitSphere(ro, rd, u.mA.xyz, u.mA.w);
    let tB = hitSphere(ro, rd, u.mB.xyz, u.mB.w);

    var tOpaque = 1e9;
    var kind = 0;
    if (tS > 0.0) { tOpaque = tS; kind = 1; }
    if (tA > 0.0 && tA < tOpaque) { tOpaque = tA; kind = 2; }
    if (tB > 0.0 && tB < tOpaque) { tOpaque = tB; kind = 3; }

    // Scalar luminance pipeline (like AuthVisualShader): composite in luminance,
    // then apply Bayer 8x8 dithering + bluePalette once at the end. No hard steps.
    var lumVal = 0.0;
    var whiteGlow = 0.0;

    let star = stars(rd);
    let shoot = shootingStars(t, uv) * smoothstep(0.0, 0.6, t); // none on initial t=0 frame
    lumVal = star * 0.8 + shoot * 1.3;


    if (kind == 1) {
        let p = ro + rd * tS;
        lumVal = planetShade(p, sunDir, ro, t);
    } else if (kind == 2 || kind == 3) {
        var mc = u.mA.xyz;
        var mr = u.mA.w;
        var seed = 1.7;
        if (kind == 3) { mc = u.mB.xyz; mr = u.mB.w; seed = 5.3; }
        let p = ro + rd * tOpaque;
        lumVal = moonShade(p, mc, mr, seed, sunDir);
    }

    if (abs(rd.y) > 1e-4) {
        let tp = -ro.y / rd.y;
        if (tp > 0.0 && tp < tOpaque) {
            let hp = ro + rd * tp;
            let r = length(hp.xz);
            if (r >= R_IN && r <= R_OUT) {
                let ang = atan2(hp.z, hp.x);
                let omega = 0.68 / pow(r, 1.5);
                let angRot = ang - t * omega;
                let rc = vec2f(cos(angRot), sin(angRot));
                let rp = ringProfile(r, rc);
                if (rp.x > 0.001) {
                    let shadow = saturnShadow(hp, sunDir);
                    let wb1 = smoothstep(1.6, 1.63, r) * (1.0 - smoothstep(1.72, 1.75, r));
                    let wb2 = smoothstep(2.07, 2.08, r) * (1.0 - smoothstep(2.11, 2.12, r));
                    let whiteBand = max(wb1, wb2 * 0.85) * shadow;
                    let ringLum = clamp((0.2 + 0.75 * rp.y) * (0.62 + 0.38 * shadow) + whiteBand * 0.3, 0.0, 1.0);
                    let ra = clamp(rp.x * mix(0.7, 0.94, shadow), 0.0, 0.96);
                    lumVal = ringLum * ra + lumVal * (1.0 - ra);
                    whiteGlow = whiteBand * ra;
                }
            }
        }
    }

    // Bayer 8x8 dithering into discrete blue tones via bluePalette (AuthVisualShader style).
    let levels = 26.0;
    let threshold = bayer8(vec2u(u32(in.pos.x), u32(in.pos.y))) - 0.5;
    let dLum = floor(clamp(lumVal + threshold / levels * 1.3, 0.0, 1.0) * levels + 0.5) / levels;
    var finalRgb = bluePalette(dLum);
    // Smoothly tint glowing ring bands toward brighter white-blue (continuous factor, no seams).
    finalRgb = mix(finalRgb, vec3f(0.93, 0.97, 1.0), clamp(whiteGlow * 0.65, 0.0, 0.6));
    return vec4f(finalRgb, 1.0);
}
`;

export default function SaturnShader() {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const [ready, setReady] = useState(false);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const gpu = (navigator as Navigator & { gpu?: any }).gpu;
        if (!gpu) return;

        let cancelled = false;
        let rafId = 0;
        let device: any = null;
        let resizeObserver: ResizeObserver | null = null;
        let animating = false;

        const start = async () => {
            try {
                const adapter = await gpu.requestAdapter({ powerPreference: "high-performance" });
                if (!adapter || cancelled) return;
                device = await adapter.requestDevice();
                if (cancelled || !device) return;

                const context = canvas.getContext("webgpu") as any;
                if (!context) return;
                const format = gpu.getPreferredCanvasFormat();
                context.configure({ device, format, alphaMode: "opaque" });

                const shaderModule = device.createShaderModule({ code: SHADER });
                const info = await shaderModule.getCompilationInfo?.();
                if (info?.messages?.some((m: any) => m.type === "error")) {
                    device.destroy?.();
                    return;
                }
                if (cancelled) return;

                const pipeline = device.createRenderPipeline({
                    layout: "auto",
                    vertex: { module: shaderModule, entryPoint: "vsMain" },
                    fragment: { module: shaderModule, entryPoint: "fsMain", targets: [{ format }] },
                    primitive: { topology: "triangle-list" },
                });
                const uniformBuffer = device.createBuffer({
                    size: 80,
                    usage: 0x40 /* UNIFORM */ | 0x08 /* COPY_DST */,
                });
                const bindGroup = device.createBindGroup({
                    layout: pipeline.getBindGroupLayout(0),
                    entries: [{ binding: 0, resource: { buffer: uniformBuffer } }],
                });

                const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
                let scale = 0.85;
                let firstFrameDone = false;
                let slowFrames = 0;
                let startTime = 0;
                let lastFrame = 0;

                const drawScene = (now: number) => {
                    if (cancelled) return;
                    const delta = lastFrame ? now - lastFrame : 16;
                    lastFrame = now;
                    if (firstFrameDone && !reducedMotion.matches && delta > 42 && ++slowFrames === 12 && scale > 0.6) {
                        scale = 0.6;
                        resize();
                    }

                    const t = reducedMotion.matches ? 0 : (now - startTime) / 1000;
                    const data = getSaturnUniforms(canvas.width / Math.max(canvas.height, 1), canvas.width, canvas.height, t);
                    device.queue.writeBuffer(uniformBuffer, 0, data);
                    const encoder = device.createCommandEncoder();
                    const pass = encoder.beginRenderPass({
                        colorAttachments: [{
                            view: context.getCurrentTexture().createView(),
                            clearValue: { r: 0.043, g: 0.047, b: 0.067, a: 1 },
                            loadOp: "clear",
                            storeOp: "store",
                        }],
                    });
                    pass.setPipeline(pipeline);
                    pass.setBindGroup(0, bindGroup);
                    pass.draw(3);
                    pass.end();
                    device.queue.submit([encoder.finish()]);

                    if (!firstFrameDone) {
                        firstFrameDone = true;
                        setReady(true);
                    }
                    if (!reducedMotion.matches && animating) {
                        rafId = requestAnimationFrame(drawScene);
                    } else {
                        animating = false;
                    }
                };

                const resize = () => {
                    const rect = canvas.getBoundingClientRect();
                    if (rect.width < 2 || rect.height < 2) return;
                    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
                    const maxWidth = 1280;
                    const width = Math.max(64, Math.min(maxWidth, Math.round(rect.width * dpr * scale)));
                    const height = Math.max(64, Math.round(width * (rect.height / Math.max(rect.width, 1))));
                    const changed = canvas.width !== width || canvas.height !== height;
                    if (changed) {
                        canvas.width = width;
                        canvas.height = height;
                        if (firstFrameDone && !animating) drawScene(performance.now());
                    }
                };
                resize();
                resizeObserver = new ResizeObserver(resize);
                resizeObserver.observe(canvas);

                startTime = performance.now();
                lastFrame = startTime;
                animating = !reducedMotion.matches;
                drawScene(performance.now());
            } catch {
                // Keep the static fallback image underneath.
            }
        };

        start();

        return () => {
            cancelled = true;
            animating = false;
            cancelAnimationFrame(rafId);
            resizeObserver?.disconnect();
            device?.destroy?.();
        };
    }, []);

    return (
        <>
            <picture
                style={{
                    opacity: ready ? 0 : 1,
                    visibility: ready ? "hidden" : "visible",
                    transition: "opacity 420ms ease, visibility 0s linear 420ms",
                }}
                className="absolute inset-0 block"
            >
                <source media="(orientation: portrait)" srcSet="/images/saturn-blue-dither-portrait.png" />
                <img
                    src="/images/saturn-blue-dither.png"
                    alt=""
                    fetchPriority="high"
                    decoding="async"
                    className="hero-saturn-fallback"
                />
            </picture>
            <canvas
                ref={canvasRef}
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 h-full w-full"
                style={{
                    opacity: ready ? 1 : 0,
                    transition: "opacity 420ms ease",
                    imageRendering: "pixelated",
                }}
            />
        </>
    );
}
