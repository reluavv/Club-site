"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

/**
 * Simple pixelated Game of Life footer background.
 * Runs a small Conway simulation on a coarse grid (ping-pong WebGL textures),
 * renders alive cells as muted blue squares over the footer background, and
 * fades out away from the giant ReLU wordmark.
 */

const SIM_FPS = 3;
const CELL_PX = 12; // CSS pixels per GoL cell

const QUAD_VS = /* glsl */ `
attribute vec2 aPosition;
varying vec2 vUv;
void main() {
    vUv = aPosition * 0.5 + 0.5;
    gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

const SIM_FS = /* glsl */ `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D uState;
uniform vec2 uTexel;
uniform float uSeedStep; // >0.5 means reseed this frame
varying vec2 vUv;

float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float cell(vec2 uv) {
    return step(0.5, texture2D(uState, uv).r);
}

void main() {
    vec2 px = floor(vUv / uTexel);

    if (uSeedStep > 0.5) {
        // Sparse random seed.
        float r = hash(px + vec2(17.0, 91.0));
        gl_FragColor = vec4(step(0.72, r), 0.0, 0.0, 1.0);
        return;
    }

    float n = 0.0;
    n += cell(vUv + vec2(-1.0, -1.0) * uTexel);
    n += cell(vUv + vec2( 0.0, -1.0) * uTexel);
    n += cell(vUv + vec2( 1.0, -1.0) * uTexel);
    n += cell(vUv + vec2(-1.0,  0.0) * uTexel);
    n += cell(vUv + vec2( 1.0,  0.0) * uTexel);
    n += cell(vUv + vec2(-1.0,  1.0) * uTexel);
    n += cell(vUv + vec2( 0.0,  1.0) * uTexel);
    n += cell(vUv + vec2( 1.0,  1.0) * uTexel);

    float alive = cell(vUv);
    float next = (alive > 0.5) ? step(1.5, n) * step(n, 3.5) : step(2.5, n) * step(n, 3.5);
    gl_FragColor = vec4(next, 0.0, 0.0, 1.0);
}
`;

const DRAW_FS = /* glsl */ `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D uState;
uniform vec2 uFocus;
uniform vec2 uSpread;
uniform vec2 uResolution;
uniform vec3 uAccent;
varying vec2 vUv;

void main() {
    float alive = step(0.5, texture2D(uState, vUv).r);

    // Falloff anchored on the giant ReLU wordmark (canvas pixel coords, y-up).
    vec2 frag = vUv * uResolution;
    vec2 d = (frag - uFocus) / max(uSpread, vec2(1.0));
    if (d.x < 0.0) d.x *= 0.82;
    if (d.y > 0.0) d.y *= 0.9;
    float dist = length(d);
    float visibility = 1.0 - smoothstep(0.05, 1.0, dist);
    visibility *= visibility;

    // Muted blue cells, blended softly over footer bg.
    float alpha = alive * visibility * 0.28;
    vec3 color = mix(uAccent, vec3(0.62, 0.72, 0.88), 0.35);
    gl_FragColor = vec4(color * alpha, alpha);
}
`;

function parseColor(value: string, fallback: [number, number, number]): [number, number, number] {
    const trimmed = value.trim();
    const hex = trimmed.startsWith("#") ? trimmed.slice(1) : "";
    if (hex.length === 6) {
        const n = Number.parseInt(hex, 16);
        if (!Number.isNaN(n)) return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
    }
    return fallback;
}

function readAccent(): [number, number, number] {
    const styles = getComputedStyle(document.documentElement);
    return parseColor(styles.getPropertyValue("--color-accent"), [0.388, 0.518, 0.808]);
}

export default function FooterShader({ focusRef }: { focusRef: RefObject<HTMLElement | null> }) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const [ready, setReady] = useState(false);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;

        const gl = (canvas.getContext("webgl", {
            alpha: true,
            premultipliedAlpha: true,
            antialias: false,
            depth: false,
            stencil: false,
            powerPreference: "low-power",
        }) || canvas.getContext("experimental-webgl")) as WebGLRenderingContext | null;
        if (!gl) return;

        let cancelled = false;
        let rafId = 0;
        let stepTimer = 0;
        let simW = 0;
        let simH = 0;
        let accent = readAccent();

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

        const makeProgram = (fsSource: string) => {
            const vs = compile(gl.VERTEX_SHADER, QUAD_VS);
            const fs = compile(gl.FRAGMENT_SHADER, fsSource);
            if (!vs || !fs) {
                if (vs) gl.deleteShader(vs);
                if (fs) gl.deleteShader(fs);
                return null;
            }
            const program = gl.createProgram();
            if (!program) {
                gl.deleteShader(vs);
                gl.deleteShader(fs);
                return null;
            }
            gl.attachShader(program, vs);
            gl.attachShader(program, fs);
            gl.linkProgram(program);
            gl.deleteShader(vs);
            gl.deleteShader(fs);
            if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
                gl.deleteProgram(program);
                return null;
            }
            return program;
        };

        const simProgram = makeProgram(SIM_FS);
        const drawProgram = makeProgram(DRAW_FS);
        if (!simProgram || !drawProgram) return;

        const quad = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, quad);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

        const bindQuad = (program: WebGLProgram) => {
            const loc = gl.getAttribLocation(program, "aPosition");
            gl.bindBuffer(gl.ARRAY_BUFFER, quad);
            gl.enableVertexAttribArray(loc);
            gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
        };

        const makeTex = (w: number, h: number) => {
            const tex = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
            return tex;
        };

        const makeFb = (tex: WebGLTexture) => {
            const fb = gl.createFramebuffer();
            gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
            return fb;
        };

        let texA: WebGLTexture | null = null;
        let texB: WebGLTexture | null = null;
        let fbA: WebGLFramebuffer | null = null;
        let fbB: WebGLFramebuffer | null = null;
        let ping = true;

        const simUniforms = {
            uState: gl.getUniformLocation(simProgram, "uState"),
            uTexel: gl.getUniformLocation(simProgram, "uTexel"),
            uSeedStep: gl.getUniformLocation(simProgram, "uSeedStep"),
        };
        const drawUniforms = {
            uState: gl.getUniformLocation(drawProgram, "uState"),
            uFocus: gl.getUniformLocation(drawProgram, "uFocus"),
            uSpread: gl.getUniformLocation(drawProgram, "uSpread"),
            uResolution: gl.getUniformLocation(drawProgram, "uResolution"),
            uAccent: gl.getUniformLocation(drawProgram, "uAccent"),
        };

        const resize = () => {
            const rect = canvas.getBoundingClientRect();
            if (rect.width < 2 || rect.height < 2) return;
            const w = Math.max(16, Math.round(rect.width / CELL_PX));
            const h = Math.max(16, Math.round(rect.height / CELL_PX));
            if (canvas.width === w && canvas.height === h && texA) return;

            canvas.width = w;
            canvas.height = h;
            simW = w;
            simH = h;

            if (texA) gl.deleteTexture(texA);
            if (texB) gl.deleteTexture(texB);
            if (fbA) gl.deleteFramebuffer(fbA);
            if (fbB) gl.deleteFramebuffer(fbB);
            texA = makeTex(w, h);
            texB = makeTex(w, h);
            fbA = makeFb(texA);
            fbB = makeFb(texB);
            ping = true;

            // Seed initial state into A.
            gl.useProgram(simProgram);
            bindQuad(simProgram);
            gl.bindFramebuffer(gl.FRAMEBUFFER, fbA);
            gl.viewport(0, 0, w, h);
            gl.uniform1i(simUniforms.uState, 0);
            gl.uniform2f(simUniforms.uTexel, 1 / w, 1 / h);
            gl.uniform1f(simUniforms.uSeedStep, 1.0);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, texB); // doesn't matter; seed ignores it
            gl.drawArrays(gl.TRIANGLES, 0, 3);
            ping = true;
        };

        const stepSimulation = () => {
            if (!texA || !texB || !fbA || !fbB) return;
            const srcTex = ping ? texA : texB;
            const dstFb = ping ? fbB : fbA;
            gl.useProgram(simProgram);
            bindQuad(simProgram);
            gl.bindFramebuffer(gl.FRAMEBUFFER, dstFb);
            gl.viewport(0, 0, simW, simH);
            gl.uniform1i(simUniforms.uState, 0);
            gl.uniform2f(simUniforms.uTexel, 1 / simW, 1 / simH);
            gl.uniform1f(simUniforms.uSeedStep, 0.0);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, srcTex);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
            ping = !ping;
        };

        const draw = () => {
            const srcTex = ping ? texA : texB;
            if (!srcTex) return;
            const rect = canvas.getBoundingClientRect();
            const isMobile = rect.width < 640;
            let focusX = canvas.width * 0.78;
            let focusY = canvas.height * 0.28;
            const target = focusRef.current;
            if (target) {
                const tr = target.getBoundingClientRect();
                focusX = ((tr.left - rect.left + tr.width * (isMobile ? 0.56 : 0.55)) / rect.width) * canvas.width;
                focusY = (1 - (tr.top - rect.top + tr.height * 0.34) / rect.height) * canvas.height;
            }
            const spreadX = (isMobile ? Math.max(250, rect.width * 0.72) : Math.max(540, rect.width * 0.52)) / CELL_PX;
            const spreadY = (isMobile ? Math.max(260, rect.height * 0.56) : Math.max(320, rect.height * 1.02)) / CELL_PX;

            gl.useProgram(drawProgram);
            bindQuad(drawProgram);
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.viewport(0, 0, canvas.width, canvas.height);
            gl.uniform1i(drawUniforms.uState, 0);
            gl.uniform2f(drawUniforms.uFocus, focusX, focusY);
            gl.uniform2f(drawUniforms.uSpread, spreadX, spreadY);
            gl.uniform2f(drawUniforms.uResolution, canvas.width, canvas.height);
            gl.uniform3fv(drawUniforms.uAccent, accent);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, srcTex);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
        };

        const frame = () => {
            if (cancelled) return;
            draw();
            rafId = requestAnimationFrame(frame);
        };

        resize();
        // A few warm-up steps so first paint isn't a sparse seed field.
        for (let i = 0; i < 18; i++) stepSimulation();
        draw();
        setReady(true);

        const resizeObserver = new ResizeObserver(() => {
            resize();
            draw();
        });
        resizeObserver.observe(canvas);

        const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
        if (!reducedMotion.matches) {
            stepTimer = window.setInterval(stepSimulation, 1000 / SIM_FPS);
            rafId = requestAnimationFrame(frame);
        }

        const handleMotion = () => {
            window.clearInterval(stepTimer);
            cancelAnimationFrame(rafId);
            if (reducedMotion.matches) {
                draw();
            } else {
                stepTimer = window.setInterval(stepSimulation, 1000 / SIM_FPS);
                rafId = requestAnimationFrame(frame);
            }
        };
        reducedMotion.addEventListener("change", handleMotion);

        const colorObserver = new MutationObserver(() => {
            accent = readAccent();
            draw();
        });
        colorObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["style", "class"] });

        return () => {
            cancelled = true;
            window.clearInterval(stepTimer);
            cancelAnimationFrame(rafId);
            resizeObserver.disconnect();
            reducedMotion.removeEventListener("change", handleMotion);
            colorObserver.disconnect();
            if (texA) gl.deleteTexture(texA);
            if (texB) gl.deleteTexture(texB);
            if (fbA) gl.deleteFramebuffer(fbA);
            if (fbB) gl.deleteFramebuffer(fbB);
            gl.deleteBuffer(quad);
            gl.deleteProgram(simProgram);
            gl.deleteProgram(drawProgram);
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
