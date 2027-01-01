"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Blue, Bayer-dithered Kerr black hole (inspired by Shadertoy wXdfzj — baopinsui's
 * Kerr-Newman black hole) running as a single-pass WGSL fragment shader on WebGPU.
 * Falls back to nothing (the caller keeps the static image) when WebGPU is missing,
 * adapter/device creation fails, or shader compilation fails.
 */

const SHADER = /* wgsl */ `
struct Uniforms {
    resolution: vec2f,
    time: f32,
    _pad: f32,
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

fn hash31(p: vec3f) -> f32 {
    var q = fract(p * 0.1031);
    q += dot(q, q.zyx + 31.32);
    return fract((q.x + q.y) * q.z);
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
    for (var i = 0; i < 4; i++) {
        sum += amp * noise3(q);
        q = q * 2.03 + vec3f(1.7, 9.2, 3.1);
        amp *= 0.5;
    }
    return sum;
}

// Site palette ramp: bg (#0b0c11) -> border (#283845) -> accent (#6384ce)
// -> accent-hover (#81a2d9) -> pale slate blue.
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
    // Bit-interleave reversed coordinates for the 8x8 Bayer threshold matrix.
    var v: u32 = 0u;
    v |= ((y >> 2u) & 1u) << 5u;
    v |= ((x >> 2u) & 1u) << 4u;
    v |= ((y >> 1u) & 1u) << 3u;
    v |= ((x >> 1u) & 1u) << 2u;
    v |= (y & 1u) << 1u;
    v |= (x & 1u);
    // Scramble index into Bayer order via bit reversal XOR pattern.
    let b = (v ^ (v >> 1u)) & 0x3fu;
    return (f32(b) + 0.5) / 64.0;
}

fn stars(dir: vec3f) -> f32 {
    let cell = floor(dir * 260.0);
    let h = hash31(cell);
    if (h < 0.992) { return 0.0; }
    let center = (cell + 0.5) / 260.0;
    let d = length(normalize(center) - dir);
    return smoothstep(0.0035, 0.0, d) * (0.4 + 0.6 * fract(h * 91.7));
}

fn diskEmission(pos: vec3f, rayDir: vec3f, time: f32) -> vec4f {
    let r = length(pos.xz);
    let inner = 1.35;
    let outer = 8.2;
    if (r < inner || r > outer) { return vec4f(0.0); }

    let rn = (r - inner) / (outer - inner);
    let angle = atan2(pos.z, pos.x);
    let spiral = angle + 5.5 / (r + 0.6) - time * 0.55 / pow(r, 1.2);
    // Sample around a circle so turbulence stays continuous across atan2's ±π seam.
    let wrappedSpiral = vec2f(cos(spiral), sin(spiral)) * 2.4;
    let turb = fbm(vec3f(wrappedSpiral, r * 1.6 + time * 0.08));
    let rings = 0.65 + 0.35 * sin(r * 9.0 + turb * 6.0);

    // Radial emissivity profile (peaks inside, fades to cool outer rim).
    let profile = pow(clamp(1.0 - rn, 0.0, 1.0), 1.5) * smoothstep(0.0, 0.08, rn);
    let density = profile * (0.35 + 1.5 * turb) * rings;

    // Relativistic beaming: material orbits around Y; approaching side is brighter/bluer.
    let orbital = normalize(vec3f(-pos.z, 0.0, pos.x));
    let doppler = clamp(dot(orbital, -rayDir), -1.0, 1.0);
    let beam = pow(clamp(1.0 + 0.65 * doppler, 0.2, 2.0), 2.4);
    let gravRedshift = sqrt(clamp(1.0 - 1.0 / max(r, 1.05), 0.05, 1.0));

    let intensity = density * beam * gravRedshift * 2.1;
    let alpha = clamp(density * 1.35, 0.0, 0.92);
    return vec4f(vec3f(intensity), alpha);
}

@fragment
fn fsMain(in: VsOut) -> @location(0) vec4f {
    let fragCoord = in.pos.xy;
    let res = u.resolution;
    // Match the square fallback PNG under object-fit: cover; object-position: center.
    let uv = (vec2f(fragCoord.x, res.y - fragCoord.y) * 2.0 - res) / max(res.x, res.y);

    // Camera: slightly elevated above the equatorial plane so lensing arches over the shadow.
    let yaw = 0.22 * sin(u.time * 0.07);
    let camPos0 = vec3f(0.0, 2.35, -11.5);
    let cs = cos(yaw);
    let sn = sin(yaw);
    let camPos = vec3f(camPos0.x * cs - camPos0.z * sn, camPos0.y, camPos0.x * sn + camPos0.z * cs);
    let lookAt = vec3f(0.0, 0.15, 0.0);
    let fwd = normalize(lookAt - camPos);
    let right = normalize(cross(fwd, vec3f(0.0, 1.0, 0.0)));
    let up = cross(right, fwd);
    var rayDir = normalize(fwd * 1.45 + right * uv.x + up * uv.y);

    var pos = camPos;
    var vel = rayDir;
    var col = vec3f(0.0);
    var transmittance = 1.0;
    let spin = 0.55;
    var captured = false;

    for (var i = 0; i < 96; i++) {
        let r2 = dot(pos, pos);
        let r = sqrt(r2);
        if (r < 1.0) { captured = true; break; }
        if (r > 32.0 && dot(pos, vel) > 0.0) { break; }

        let dt = clamp(0.14 * (r - 0.85), 0.025, 0.45);
        let prevPos = pos;

        // Schwarzschild null-geodesic bending + Kerr frame-dragging perturbation around Y.
        let L = cross(pos, vel);
        let h2 = dot(L, L);
        let accel = -1.5 * h2 * pos / (r2 * r2 * r);
        let frameDrag = spin / (r2 * r2) * vec3f(pos.z, 0.0, -pos.x) * 1.6;
        vel = normalize(vel + (accel + frameDrag) * dt);
        pos += vel * dt;

        // Equatorial accretion disk crossings (including sub-step interpolation).
        if (prevPos.y * pos.y <= 0.0) {
            let f = abs(prevPos.y) / max(1e-5, abs(prevPos.y) + abs(pos.y));
            let hit = mix(prevPos, pos, f);
            let emission = diskEmission(hit, vel, u.time);
            col += transmittance * emission.rgb;
            transmittance *= (1.0 - emission.a);
        }

        // Thin volumetric glow near the equatorial plane and photon ring.
        let planeGlow = exp(-abs(pos.y) * 7.0) * exp(-max(r - 1.3, 0.0) * 0.65);
        let halo = 0.018 * planeGlow * dt / (r * 0.4 + 0.3);
        col += transmittance * bluePalette(0.45 + 0.35 * (1.0 - clamp((r - 1.3) / 6.0, 0.0, 1.0))) * halo * 4.0;
    }

    if (!captured) {
        // Gravitationally lensed blue-tinted starfield + faint deep-space nebula.
        let star = stars(normalize(vel));
        col += transmittance * (bluePalette(0.18) * 0.35 + vec3f(0.773, 0.831, 0.902) * star * 1.3);
    }

    // Photon-ring rim boost near shadow boundary.
    let impact = length(cross(camPos, normalize(rayDir)));
    let ring = exp(-pow((impact - 1.55) * 5.0, 2.0)) * 0.22;
    col += bluePalette(0.78) * ring * 0.6;

    // Filmic tone map, then strictly blue monochromatic mapping.
    let mapped = 1.0 - exp(-col * 0.95);
    let lum = clamp(dot(mapped, vec3f(0.299, 0.587, 0.114)) * 1.15, 0.0, 1.0);
    let vignette = 1.0 - 0.28 * dot(uv * 0.55, uv * 0.55);
    var shade = pow(clamp(lum * vignette, 0.0, 1.0), 0.88);

    // Ordered 8x8 Bayer dithering quantized into discrete blue tones.
    let levels = 26.0;
    let threshold = bayer8(vec2u(u32(fragCoord.x), u32(fragCoord.y))) - 0.5;
    shade = floor(clamp(shade + threshold / levels * 1.35, 0.0, 1.0) * levels + 0.5) / levels;

    let finalBlue = bluePalette(shade) * 0.9;
    return vec4f(finalBlue, 1.0);
}
`;

export default function AuthVisualShader() {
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
                    size: 16,
                    usage: 0x40 /* UNIFORM */ | 0x08 /* COPY_DST */,
                });
                const bindGroup = device.createBindGroup({
                    layout: pipeline.getBindGroupLayout(0),
                    entries: [{ binding: 0, resource: { buffer: uniformBuffer } }],
                });

                const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
                let scale = 0.85;
                const resize = () => {
                    const rect = canvas.getBoundingClientRect();
                    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
                    // Cap pixel count so the raymarcher stays smooth on integrated GPUs.
                    const maxWidth = 900;
                    const width = Math.max(64, Math.min(maxWidth, Math.round(rect.width * dpr * scale)));
                    const height = Math.max(64, Math.round(width * (rect.height / Math.max(rect.width, 1))));
                    canvas.width = width;
                    canvas.height = height;
                };
                resize();
                resizeObserver = new ResizeObserver(resize);
                resizeObserver.observe(canvas);

                const startTime = performance.now();
                let frames = 0;
                let lastFrame = startTime;
                let slowFrames = 0;
                let firstFrameDone = false;

                const render = (now: number) => {
                    if (cancelled) return;
                    const delta = now - lastFrame;
                    lastFrame = now;
                    if (firstFrameDone && !reducedMotion.matches && delta > 42 && ++slowFrames === 12 && scale > 0.6) {
                        scale = 0.6;
                        resize();
                    }

                    const t = (now - startTime) / 1000;
                    device.queue.writeBuffer(uniformBuffer, 0, new Float32Array([canvas.width, canvas.height, reducedMotion.matches ? 0 : t, 0]));
                    const encoder = device.createCommandEncoder();
                    const pass = encoder.beginRenderPass({
                        colorAttachments: [{
                            view: context.getCurrentTexture().createView(),
                            clearValue: { r: 0.012, g: 0.03, b: 0.09, a: 1 },
                            loadOp: "clear",
                            storeOp: "store",
                        }],
                    });
                    pass.setPipeline(pipeline);
                    pass.setBindGroup(0, bindGroup);
                    pass.draw(3);
                    pass.end();
                    device.queue.submit([encoder.finish()]);

                    frames++;
                    if (!firstFrameDone && frames >= 2) {
                        firstFrameDone = true;
                        setReady(true);
                    }
                    if (!reducedMotion.matches) {
                        rafId = requestAnimationFrame(render);
                    }
                };
                rafId = requestAnimationFrame(render);
            } catch {
                // Keep the static fallback image.
            }
        };

        start();

        return () => {
            cancelled = true;
            cancelAnimationFrame(rafId);
            resizeObserver?.disconnect();
            device?.destroy?.();
        };
    }, []);

    return (
        <canvas
            ref={canvasRef}
            aria-hidden="true"
            className="absolute inset-0 h-full w-full transition-opacity duration-700"
            style={{
                opacity: ready ? 1 : 0,
                imageRendering: "pixelated",
            }}
        />
    );
}
