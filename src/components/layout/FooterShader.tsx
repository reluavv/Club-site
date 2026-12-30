"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

/**
 * Footer background shader adapted from "Circuits" by Kali
 * (https://www.shadertoy.com/view/XlX3Rj — MIT License, "This content is under
 * the MIT License.").
 *
 * Keeps the original 2D fractal fold (`abs(z)/clamp(dot(z,z),.1,.5)-c`), its ring /
 * box orbit traps, and the traveling light pulses along circuit branches. The
 * original's music FFT channel and mineral-texture color lookup are replaced by
 * a gentle node beat and a subtle low-opacity accent-blue tint. Rendered on a
 * coarse pixel grid with clean stepped shades, moving very slowly, strongest near
 * `focusRef` and fading as it stretches across the footer bg.
 */

const VERTEX_SHADER = /* glsl */ `
attribute vec2 aPosition;
void main() {
    gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER = /* glsl */ `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

uniform vec2 uResolution;
uniform float uTime;
uniform vec2 uFocus;
uniform vec2 uSpread;
uniform vec3 uAccent;
uniform vec3 uAccentHover;

#define FRACTAL_WIDTH 0.0028

// Returns circuit intensity for one sample, with traveling pulses along traces
// and soft node beats folded in so output maps onto a single monochromatic ramp.
float formula(vec2 z, float c, float time) {
    float minit = 0.0;
    float ot = 1000.0;
    float ot2 = 1000.0;
    // Fewer fold levels than Circuits' 9 leaves open dark cells instead of micro-filigree.
    for (int i = 0; i < 7; i++) {
        z = abs(z) / clamp(dot(z, z), 0.1, 0.5) - c;
        float l = length(z);
        float o = min(max(abs(min(z.x, z.y)), -l + 0.25), abs(l - 0.25));
        ot = min(ot, o);
        ot2 = min(ot2, l * 0.1);
        minit = max(minit, float(i) * (1.0 - abs(sign(ot - o))));
    }
    minit += 1.0;
    float w = FRACTAL_WIDTH * minit * 2.0;
    float circ = pow(max(0.0, w - ot2) / w, 6.0);
    // Defined core with a tight edge so whole pixel blocks snap cleanly onto traces.
    float line = 1.0 - smoothstep(w * 0.2, w * 0.7, ot);

    // Slow, gentle traveling pulse and node beat so pixel blocks rarely flip steps.
    float pulse = 0.78 + mod(minit / 9.0 - time * 10.0 + ot2 * 2.0, 1.0) * 0.45;
    float beat = 0.85 + 0.15 * sin(uTime * 0.2 + minit * 0.9);
    return max(line * pulse, circ * beat * 1.3);
}

void main() {
    // Height-normalized coordinates matching Circuits' fragCoord/res - .5.
    // Canvas is rendered on a coarse pixel grid and upscaled with crisp pixels.
    vec2 pos = (gl_FragCoord.xy - 0.5 * uResolution) / max(uResolution.y, 1.0);

    // Spherical lens warp, clamped so wide footer corners never produce NaNs.
    vec2 luv = pos * 0.85;
    float r = length(luv);
    float sph = sqrt(max(0.08, 1.0 - r * r * 0.55)) * 1.5;
    vec2 uv = normalize(vec3(luv, sph)).xy;

    // Very slow motion: gentle rotation, slow pan and slow pulse drift.
    float time = uTime * 0.004;
    float a = uTime * 0.004;
    float b = uTime * 0.01;
    uv *= mat2(cos(b), sin(b), -sin(b), cos(b));
    uv += vec2(sin(a), cos(a * 0.5)) * 8.0;
    float zoom = 0.16;
    uv *= zoom;

    // Hover near Circuits' c=1.5 square-lattice regime, morphing very slowly.
    float c = 1.5 + 0.05 * sin(uTime * 0.01);
    // Single tap at the coarse pixel center (no cross-pixel AA blur).
    float signal = formula(uv, c, time);

    // Falloff anchored on the giant ReLU wordmark: stronger around the wordmark,
    // fading to zero as it stretches across the footer.
    vec2 d = (gl_FragCoord.xy - uFocus) / max(uSpread, vec2(1.0));
    float wide = smoothstep(1.2, 2.2, uResolution.x / max(uResolution.y, 1.0));
    if (d.x < 0.0) d.x *= mix(1.06, 0.84, wide);
    if (d.y > 0.0) d.y *= mix(1.0, 0.88, wide);
    float falloff = 1.0 - smoothstep(0.0, 1.0, length(d));
    float visibility = pow(falloff, 1.5);

    // Clean discrete geometry levels (4 steps, no Bayer dither -> no dotted grid).
    // Falloff is applied to alpha outside the quantized color so each coarse
    // pixel block remains a uniform solid square with crisp edges.
    float q = floor(clamp(signal * 0.55, 0.0, 1.0) * 4.0 + 0.5) / 4.0;

    vec3 mono = mix(uAccent, uAccentHover, q);
    float alpha = q * visibility * 0.22;
    // Premultiplied lerp: out = bg * (1 - alpha) + mono * alpha.
    gl_FragColor = vec4(mono * alpha, alpha);
}
`;

type Palette = { accent: [number, number, number]; hover: [number, number, number] };

function parseColor(value: string, fallback: [number, number, number]): [number, number, number] {
    const trimmed = value.trim();
    const hex = trimmed.startsWith("#") ? trimmed.slice(1) : "";
    if (hex.length === 6) {
        const n = Number.parseInt(hex, 16);
        if (!Number.isNaN(n)) return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
    }
    const rgb = trimmed.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/);
    if (rgb) return [Number(rgb[1]) / 255, Number(rgb[2]) / 255, Number(rgb[3]) / 255];
    return fallback;
}

function readPalette(): Palette {
    const styles = getComputedStyle(document.documentElement);
    return {
        accent: parseColor(styles.getPropertyValue("--color-accent"), [0.388, 0.518, 0.808]),
        hover: parseColor(styles.getPropertyValue("--color-accent-hover"), [0.506, 0.635, 0.851]),
    };
}

export default function FooterShader({ focusRef }: { focusRef: RefObject<HTMLElement | null> }) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const [ready, setReady] = useState(false);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;

        const options: WebGLContextAttributes = {
            alpha: true,
            premultipliedAlpha: true,
            antialias: false,
            depth: false,
            stencil: false,
            powerPreference: "low-power",
        };
        const gl = (canvas.getContext("webgl", options) || canvas.getContext("experimental-webgl", options)) as WebGLRenderingContext | null;
        if (!gl) return;

        let cancelled = false;
        let contextLost = false;
        let rafId = 0;
        let running = false;
        let inView = false;
        let program: WebGLProgram | null = null;
        let buffer: WebGLBuffer | null = null;
        let uniforms: Record<string, WebGLUniformLocation | null> = {};
        let palette = readPalette();
        let pixelSize = 4; // CSS px per coarse shader pixel.
        let elapsed = 24; // Start on a rich circuit composition rather than a cold start.
        let lastFrame = 0;
        let firstFrameDone = false;
        let slowFrames = 0;

        const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

        const compile = (type: number, source: string) => {
            const shader = gl.createShader(type);
            if (!shader) return null;
            gl.shaderSource(shader, source);
            gl.compileShader(shader);
            if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
                gl.deleteShader(shader);
                return null;
            }
            return shader;
        };

        const setupResources = () => {
            const vs = compile(gl.VERTEX_SHADER, VERTEX_SHADER);
            const fs = compile(gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
            if (!vs || !fs) {
                if (vs) gl.deleteShader(vs);
                if (fs) gl.deleteShader(fs);
                return false;
            }
            const nextProgram = gl.createProgram();
            if (!nextProgram) {
                gl.deleteShader(vs);
                gl.deleteShader(fs);
                return false;
            }
            gl.attachShader(nextProgram, vs);
            gl.attachShader(nextProgram, fs);
            gl.linkProgram(nextProgram);
            gl.deleteShader(vs);
            gl.deleteShader(fs);
            if (!gl.getProgramParameter(nextProgram, gl.LINK_STATUS)) {
                gl.deleteProgram(nextProgram);
                return false;
            }
            const nextBuffer = gl.createBuffer();
            if (!nextBuffer) {
                gl.deleteProgram(nextProgram);
                return false;
            }

            program = nextProgram;
            buffer = nextBuffer;
            gl.useProgram(program);
            gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
            const posLoc = gl.getAttribLocation(program, "aPosition");
            gl.enableVertexAttribArray(posLoc);
            gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
            gl.disable(gl.DEPTH_TEST);
            gl.disable(gl.BLEND);

            uniforms = {};
            for (const name of ["uResolution", "uTime", "uFocus", "uSpread", "uAccent", "uAccentHover"]) {
                uniforms[name] = gl.getUniformLocation(program, name);
            }
            return true;
        };

        const updateFraming = () => {
            const rect = canvas.getBoundingClientRect();
            if (rect.width < 2 || rect.height < 2) return;
            // Fixed CSS-pixel size (independent of DPR): each canvas texel upscales into
            // a sharp square block via image-rendering: pixelated.
            const width = Math.max(64, Math.round(rect.width / pixelSize));
            const height = Math.max(64, Math.round(rect.height / pixelSize));
            if (canvas.width !== width || canvas.height !== height) {
                canvas.width = width;
                canvas.height = height;
            }

            const scaleX = width / rect.width;
            const scaleY = height / rect.height;
            const isMobile = rect.width < 640;
            let focusX = rect.width * 0.78;
            let focusFromTop = rect.height * 0.78;
            const target = focusRef.current;
            if (target) {
                const tr = target.getBoundingClientRect();
                focusX = tr.left - rect.left + tr.width * (isMobile ? 0.56 : 0.55);
                focusFromTop = tr.top - rect.top + tr.height * (isMobile ? 0.38 : 0.34);
            }

            const spreadX = isMobile
                ? Math.max(250, rect.width * 0.72)
                : Math.max(540, rect.width * 0.52);
            const spreadY = isMobile
                ? Math.max(300, rect.height * 0.56)
                : Math.max(320, rect.height * 1.02);

            gl.viewport(0, 0, width, height);
            gl.uniform2f(uniforms.uResolution, width, height);
            gl.uniform2f(uniforms.uFocus, focusX * scaleX, height - focusFromTop * scaleY);
            gl.uniform2f(uniforms.uSpread, spreadX * scaleX, spreadY * scaleY);
        };

        const applyPalette = () => {
            gl.uniform3fv(uniforms.uAccent, palette.accent);
            gl.uniform3fv(uniforms.uAccentHover, palette.hover);
        };

        const drawFrame = (now: number) => {
            if (contextLost || !program) return;
            const dt = lastFrame ? Math.min((now - lastFrame) / 1000, 0.1) : 0;
            lastFrame = now;
            if (!reducedMotion.matches) elapsed += dt;

            // Adaptive pixel size if the GPU is struggling.
            if (firstFrameDone && !reducedMotion.matches && dt > 0.042 && ++slowFrames >= 12 && pixelSize < 6) {
                pixelSize = Math.min(6, pixelSize * 1.25);
                slowFrames = 0;
                updateFraming();
                applyPalette();
            }

            gl.uniform1f(uniforms.uTime, elapsed);
            gl.drawArrays(gl.TRIANGLES, 0, 3);

            if (!firstFrameDone) {
                firstFrameDone = true;
                setReady(true);
            }
        };

        const tick = (now: number) => {
            if (cancelled || contextLost || !running) return;
            drawFrame(now);
            if (reducedMotion.matches) {
                running = false;
                return;
            }
            rafId = requestAnimationFrame(tick);
        };

        const syncLoop = () => {
            if (cancelled || contextLost) return;
            const shouldRun = inView && !document.hidden && !reducedMotion.matches;
            if (shouldRun && !running) {
                running = true;
                lastFrame = 0;
                rafId = requestAnimationFrame(tick);
            } else if (!shouldRun && running) {
                running = false;
                cancelAnimationFrame(rafId);
            }
        };

        const handleResize = () => {
            if (contextLost || !program) return;
            updateFraming();
            applyPalette();
            if (reducedMotion.matches || !running) drawFrame(performance.now());
        };

        const handleContextLost = (event: Event) => {
            event.preventDefault();
            contextLost = true;
            running = false;
            cancelAnimationFrame(rafId);
            setReady(false);
        };
        const handleContextRestored = () => {
            if (cancelled) return;
            contextLost = false;
            program = null;
            buffer = null;
            firstFrameDone = false;
            if (setupResources()) {
                palette = readPalette();
                const rect = canvas.getBoundingClientRect();
                inView = rect.bottom > 0 && rect.top < window.innerHeight;
                handleResize();
                syncLoop();
            }
        };
        // Register context listeners before first setup so loss during init is caught.
        canvas.addEventListener("webglcontextlost", handleContextLost);
        canvas.addEventListener("webglcontextrestored", handleContextRestored);

        const resizeObserver = new ResizeObserver(handleResize);
        resizeObserver.observe(canvas);
        if (focusRef.current) resizeObserver.observe(focusRef.current);

        const intersectionObserver = new IntersectionObserver((entries) => {
            inView = entries.some((entry) => entry.isIntersecting);
            syncLoop();
        });
        intersectionObserver.observe(canvas);

        const handleVisibility = () => syncLoop();
        document.addEventListener("visibilitychange", handleVisibility);
        reducedMotion.addEventListener("change", handleResize);
        reducedMotion.addEventListener("change", syncLoop);

        // Keep shader colors in sync with the site's customizable CSS variables.
        const colorObserver = new MutationObserver(() => {
            if (contextLost || !program) return;
            palette = readPalette();
            applyPalette();
            if (!running) drawFrame(performance.now());
        });
        colorObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["style", "class"] });

        if (gl.isContextLost()) {
            contextLost = true;
            gl.getExtension("WEBGL_lose_context")?.restoreContext();
        } else if (setupResources()) {
            palette = readPalette();
            handleResize();
        }

        document.fonts?.ready.then(() => {
            if (!cancelled && !contextLost) handleResize();
        }).catch(() => {});

        return () => {
            cancelled = true;
            running = false;
            cancelAnimationFrame(rafId);
            resizeObserver.disconnect();
            intersectionObserver.disconnect();
            colorObserver.disconnect();
            document.removeEventListener("visibilitychange", handleVisibility);
            reducedMotion.removeEventListener("change", handleResize);
            reducedMotion.removeEventListener("change", syncLoop);
            canvas.removeEventListener("webglcontextlost", handleContextLost);
            canvas.removeEventListener("webglcontextrestored", handleContextRestored);
            // Do NOT call loseContext() here: React StrictMode remounts effects on the
            // same canvas element and would reuse a permanently lost context.
            if (buffer) gl.deleteBuffer(buffer);
            if (program) gl.deleteProgram(program);
            buffer = null;
            program = null;
        };
    }, [focusRef]);

    return (
        <canvas
            ref={canvasRef}
            aria-hidden="true"
            className="site-footer-shader"
            style={{ opacity: ready ? 1 : 0 }}
        />
    );
}
