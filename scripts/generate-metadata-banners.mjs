/**
 * Programmatic metadata banner generator for every ReLU route.
 *
 * Renders pure code (React-element trees via Satori/resvg in `next/og` plus
 * supersampled SVG computational diagrams via `sharp`) using the palette and
 * typography rules from DESIGN.md. No AI image generation is involved.
 *
 * Outputs:
 *   - public/images/banner.png          (homepage OG image)
 *   - public/images/og/<route>.png      (every public, private, and admin route)
 *
 * Run: npm run og:generate
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { adminPages, appPages, publicBanners, OG_IMAGE_SIZE } from '../src/lib/seo.ts';
import { DESIGN_COLORS } from '../src/lib/designColors.ts';

const require = createRequire(import.meta.url);
const { ImageResponse } = require('next/dist/compiled/@vercel/og');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = path.join(root, 'public');
const ogDir = path.join(publicDir, 'images', 'og');

const C = {
    bg: DESIGN_COLORS['--color-bg'],
    bgRaised: DESIGN_COLORS['--color-bg-raised'],
    surface: DESIGN_COLORS['--color-surface'],
    surfaceStrong: DESIGN_COLORS['--color-surface-strong'],
    stage: '#0c0f16',
    border: DESIGN_COLORS['--color-border'],
    borderStrong: DESIGN_COLORS['--color-border-strong'],
    text: DESIGN_COLORS['--color-text'],
    textSec: DESIGN_COLORS['--color-text-secondary'],
    textMuted: DESIGN_COLORS['--color-text-muted'],
    accent: DESIGN_COLORS['--color-accent'],
    accentHover: DESIGN_COLORS['--color-accent-hover'],
    success: DESIGN_COLORS['--color-success'],
    warning: DESIGN_COLORS['--color-warning'],
    danger: DESIGN_COLORS['--color-danger'],
    info: DESIGN_COLORS['--color-info'],
};

const MONO = 'Geist Mono';

// ---------------------------------------------------------------------------
// Fonts: Geist + Geist Mono (TTF, Latin subset), cached locally for offline runs
// ---------------------------------------------------------------------------
const fontCacheDir = path.join(root, 'node_modules', '.cache', 'relu-og-fonts');
async function loadFonts() {
    fs.mkdirSync(fontCacheDir, { recursive: true });
    const wanted = [
        { name: 'Geist', weight: 400 },
        { name: 'Geist', weight: 500 },
        { name: 'Geist', weight: 600 },
        { name: 'Geist Mono', weight: 400 },
        { name: 'Geist Mono', weight: 500 },
        { name: 'Geist Mono', weight: 600 },
    ];
    const urlByKey = new Map();
    try {
        const res = await fetch('https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Geist+Mono:wght@400;500;600', {
            headers: { 'User-Agent': 'Mozilla/5.0 (BB10; Touch) AppleWebKit/537.10+ (KHTML, like Gecko) Version/10.0.9.2372 Mobile Safari/537.10+' },
            signal: AbortSignal.timeout(8000),
        });
        if (res.ok) {
            const css = await res.text();
            for (const match of css.matchAll(/font-family:\s*'([^']+)';[\s\S]*?font-weight:\s*(\d+);[\s\S]*?url\((https:\/\/[^)]+\.ttf)\)/g)) {
                urlByKey.set(`${match[1]}:${match[2]}`, match[3]);
            }
        }
    } catch { /* Fall back to local cache or bundled TTF below. */ }

    const fallbackTtf = fs.readFileSync(path.join(path.dirname(require.resolve('next/dist/compiled/@vercel/og')), 'Geist-Regular.ttf'));
    const fonts = [];
    for (const spec of wanted) {
        const key = `${spec.name}:${spec.weight}`;
        const file = path.join(fontCacheDir, `${spec.name.replace(/\s+/g, '-')}-${spec.weight}.ttf`);
        if (fs.existsSync(file)) {
            fonts.push({ name: spec.name, weight: spec.weight, style: 'normal', data: fs.readFileSync(file).buffer });
            continue;
        }
        let data = fallbackTtf;
        if (urlByKey.has(key)) {
            try {
                const res = await fetch(urlByKey.get(key), { signal: AbortSignal.timeout(10000) });
                if (res.ok) {
                    data = Buffer.from(await res.arrayBuffer());
                    fs.writeFileSync(file, data);
                }
            } catch { /* Use cached fallback. */ }
        }
        fonts.push({ name: spec.name, weight: spec.weight, style: 'normal', data: data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) });
    }
    return fonts;
}

// ---------------------------------------------------------------------------
// SVG & element helpers
// ---------------------------------------------------------------------------
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const h = (type, style, children, extra = {}) => ({ type, props: { style, ...(children !== undefined ? { children } : {}), ...extra } });

function gridBg(W, H, step = 28, opacity = 0.32) {
    let out = '';
    for (let x = step; x < W; x += step) out += `<line x1="${x}" y1="0" x2="${x}" y2="${H}" stroke="${C.border}" stroke-opacity="${opacity}" stroke-width="1"/>`;
    for (let y = step; y < H; y += step) out += `<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="${C.border}" stroke-opacity="${opacity}" stroke-width="1"/>`;
    return out;
}

const wrapSvg = (W, H, inner, withGrid = true) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W * 2}" height="${H * 2}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${C.stage}"/>
  ${withGrid ? gridBg(W, H) : ''}
  ${inner}
</svg>`;

const arrow = (x1, y1, x2, y2, color = C.textMuted, opacity = 0.8) => {
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const len = 7;
    const a1 = angle + Math.PI * 0.84, a2 = angle - Math.PI * 0.84;
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-opacity="${opacity}" stroke-width="1.4"/>` +
        `<polygon points="${x2.toFixed(1)},${y2.toFixed(1)} ${(x2 + len * Math.cos(a1)).toFixed(1)},${(y2 + len * Math.sin(a1)).toFixed(1)} ${(x2 + len * Math.cos(a2)).toFixed(1)},${(y2 + len * Math.sin(a2)).toFixed(1)}" fill="${color}" fill-opacity="${opacity}"/>`;
};

const nodeSquare = (cx, cy, size, fill = C.stage, stroke = C.textMuted, sw = 1.4) =>
    `<rect x="${cx - size / 2}" y="${cy - size / 2}" width="${size}" height="${size}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;

const checkMark = (cx, cy, size, color = C.bg) =>
    `<polyline points="${cx - size * 0.42},${cy + size * 0.02} ${cx - size * 0.1},${cy + size * 0.34} ${cx + size * 0.45},${cy - size * 0.3}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="square"/>`;

function seeded(seed) {
    let s = seed >>> 0;
    return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

// ---------------------------------------------------------------------------
// Bayer-dither ambient field (matches src/lib/ditherPattern.ts algorithm)
// ---------------------------------------------------------------------------
const BAYER_4X4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
function ditherDots({ width, height, step = 7, seed = 5, blobs }) {
    let core = '', soft = '';
    const rows = Math.ceil(height / step), cols = Math.ceil(width / step);
    for (let r = 0; r < rows; r++) {
        const y = r * step + step / 2;
        const bRow = (r & 3) * 4;
        for (let c = 0; c < cols; c++) {
            const x = c * step + step / 2;
            const wx = x + step * 1.6 * Math.sin(y * 0.022 + seed);
            const wy = y + step * 1.4 * Math.cos(x * 0.019 + seed * 1.5);
            let v = 0;
            for (const b of blobs) {
                const dx = (wx - b.x * width) / (b.rx * width);
                const dy = (wy - b.y * height) / (b.ry * height);
                v += (b.w ?? 1) * Math.exp(-(dx * dx + dy * dy));
            }
            const th = (BAYER_4X4[bRow + (c & 3)] + 0.5) / 16;
            if (v <= th) continue;
            if (v - th > 0.22) core += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="1.1"/>`;
            else soft += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="0.85"/>`;
        }
    }
    return `<g fill="${C.accent}" fill-opacity="0.16">${core}</g><g fill="${C.textMuted}" fill-opacity="0.11">${soft}</g>`;
}

// ---------------------------------------------------------------------------
// Computational diagram library (each route's metadata tile is bespoke)
// ---------------------------------------------------------------------------
const diagrams = {
    relu: (W, H) => {
        const ox = 232, oy = 278;
        let fan = '';
        for (let i = -9; i <= 9; i++) {
            if (i === 0) continue;
            const dx = i * 4.5, dy = i * 5.2;
            const op = (0.04 + 0.16 * (1 - Math.abs(i) / 9)).toFixed(3);
            fan += `<path d="M ${56 + dx} ${oy + dy} L ${ox + dx} ${oy + dy} L ${416 + dx} ${oy - (416 - ox) + dy}" fill="none" stroke="${C.accent}" stroke-width="1.2" opacity="${op}"/>`;
        }
        const px = ox + 112, py = oy - 112;
        let ticks = '';
        for (let t = -3; t <= 4; t++) {
            if (t === 0) continue;
            const tx = ox + t * 46;
            if (tx > 44 && tx < W - 44) ticks += `<line x1="${tx}" y1="${oy - 4}" x2="${tx}" y2="${oy + 4}" stroke="${C.textMuted}" stroke-opacity="0.55"/>`;
        }
        for (let t = 1; t <= 4; t++) {
            const ty = oy - t * 46;
            if (ty > 36) ticks += `<line x1="${ox - 4}" y1="${ty}" x2="${ox + 4}" y2="${ty}" stroke="${C.textMuted}" stroke-opacity="0.55"/>`;
        }
        return wrapSvg(W, H, `
            <line x1="36" y1="${oy}" x2="${W - 36}" y2="${oy}" stroke="${C.textMuted}" stroke-opacity="0.55" stroke-dasharray="3 5"/>
            <line x1="${ox}" y1="32" x2="${ox}" y2="${H - 32}" stroke="${C.textMuted}" stroke-opacity="0.55" stroke-dasharray="3 5"/>
            ${ticks}${fan}
            <path d="M 56 ${oy} L ${ox} ${oy} L 418 ${oy - (418 - ox)}" fill="none" stroke="${C.accent}" stroke-width="7" stroke-opacity="0.18"/>
            <path d="M 56 ${oy} L ${ox} ${oy}" fill="none" stroke="${C.accentHover}" stroke-width="2.4"/>
            <path d="M ${ox} ${oy} L 418 ${oy - (418 - ox)}" fill="none" stroke="${C.text}" stroke-width="2.6"/>
            <line x1="${px}" y1="${py}" x2="${px}" y2="${oy}" stroke="${C.accentHover}" stroke-opacity="0.45" stroke-dasharray="2 4"/>
            <line x1="${ox}" y1="${py}" x2="${px}" y2="${py}" stroke="${C.accentHover}" stroke-opacity="0.45" stroke-dasharray="2 4"/>
            <circle cx="${ox}" cy="${oy}" r="3.5" fill="${C.stage}" stroke="${C.textMuted}" stroke-width="1.5"/>
            <circle cx="${px}" cy="${py}" r="18" fill="${C.accent}" fill-opacity="0.16"/>
            <circle cx="${px}" cy="${py}" r="9" fill="none" stroke="${C.accentHover}" stroke-width="1.5"/>
            <circle cx="${px}" cy="${py}" r="4.2" fill="${C.text}"/>
        `);
    },

    orgGraph: (W, H) => {
        const root = [W / 2, 74];
        const tier2 = [76, 190, 304, 418].map(x => [x, 188]);
        const tier3 = Array.from({ length: 8 }, (_, i) => [50 + i * 56, 302]);
        let edges = '';
        for (const [x, y] of tier2) edges += `<path d="M ${root[0]} ${root[1]} V 132 H ${x} V ${y}" fill="none" stroke="${C.border}" stroke-width="1.4"/>`;
        tier2.forEach(([px, py], i) => {
            for (const idx of [2 * i, 2 * i + 1]) {
                const [cx] = tier3[idx];
                edges += `<path d="M ${px} ${py} V 244 H ${cx} V ${tier3[idx][1]}" fill="none" stroke="${C.border}" stroke-width="1.2"/>`;
            }
        });
        const hl = `<path d="M ${root[0]} ${root[1]} V 132 H 190 V 188 V 244 H 106 V 302" fill="none" stroke="${C.accentHover}" stroke-width="2.2"/>`;
        const nodes = nodeSquare(root[0], root[1], 22, C.accent, C.accentHover, 1.5) +
            tier2.map(([x, y]) => nodeSquare(x, y, 18, C.bgRaised, C.accent, 1.5)).join('') +
            tier3.map(([x, y]) => nodeSquare(x, y, 13, C.surfaceStrong, C.border, 1.2)).join('');
        return wrapSvg(W, H, `${edges}${hl}${nodes}`);
    },

    cadence: (W, H) => {
        const tracks = [
            { y: 92, a: 74, b: 226, c: 280, d: 418, active: true },
            { y: 164, a: 128, b: 344, c: 374, d: 432, active: false },
            { y: 236, a: 64, b: 176, c: 218, d: 368, active: true },
            { y: 308, a: 158, b: 292, c: 326, d: 424, active: false },
        ];
        let body = '';
        for (const t of tracks) {
            body += `<line x1="48" y1="${t.y}" x2="${W - 36}" y2="${t.y}" stroke="${C.border}"/>`;
            body += `<rect x="${t.a}" y="${t.y - 13}" width="${t.b - t.a}" height="26" fill="${t.active ? C.surfaceStrong : C.bgRaised}" stroke="${t.active ? C.accent : C.border}" stroke-width="1.2"/>`;
            if (t.active) body += `<rect x="${t.a}" y="${t.y - 13}" width="5" height="26" fill="${C.accentHover}"/>`;
            body += `<rect x="${t.c}" y="${t.y - 10}" width="${t.d - t.c}" height="20" fill="${C.bgRaised}" stroke="${C.border}" stroke-dasharray="${t.active ? 'none' : '3 3'}"/>`;
            body += `<circle cx="${t.b}" cy="${t.y}" r="3.2" fill="${t.active ? C.text : C.textMuted}"/>`;
        }
        const scanX = 258;
        body += `<line x1="${scanX}" y1="44" x2="${scanX}" y2="${H - 42}" stroke="${C.accentHover}" stroke-width="1.4" stroke-dasharray="3 4"/>`;
        body += `<polygon points="${scanX - 5},44 ${scanX + 5},44 ${scanX},51" fill="${C.accentHover}"/>`;
        return wrapSvg(W, H, body);
    },

    eventDetail: (W, H) => {
        let cells = '';
        const ox = 34, oy = 66, cw = 44, ch = 38;
        const highlight = 19;
        for (let i = 0; i < 35; i++) {
            const col = i % 7, row = Math.floor(i / 7);
            const x = ox + col * cw, y = oy + row * ch;
            const active = i === highlight;
            cells += `<rect x="${x}" y="${y}" width="${cw - 5}" height="${ch - 5}" fill="${active ? C.accent : C.bgRaised}" stroke="${active ? C.accentHover : C.border}" stroke-width="${active ? 1.6 : 1}"/>`;
            if (i % 3 === 0 && !active) cells += `<circle cx="${x + 8}" cy="${y + 8}" r="1.5" fill="${C.textMuted}"/>`;
        }
        const rx = 398, ry = 176;
        let rings = `<circle cx="${rx}" cy="${ry}" r="76" fill="none" stroke="${C.border}" stroke-dasharray="3 4"/>` +
            `<circle cx="${rx}" cy="${ry}" r="54" fill="none" stroke="${C.accent}" stroke-opacity="0.6"/>` +
            `<circle cx="${rx}" cy="${ry}" r="32" fill="${C.surfaceStrong}" stroke="${C.accentHover}" stroke-width="1.6"/>` +
            `<circle cx="${rx}" cy="${ry}" r="10" fill="${C.text}"/>`;
        return wrapSvg(W, H, `${cells}${rings}
            <line x1="34" y1="${oy - 14}" x2="339" y2="${oy - 14}" stroke="${C.accent}" stroke-width="1.2"/>`);
    },

    fourier: (W, H) => {
        const cx = 244, cy = 178, scale = 56, terms = [1, 3, 5];
        let harm = '';
        for (const n of terms) {
            const amp = (4 * 36 / Math.PI) / n;
            let d = '';
            for (let x = 0; x <= 392; x += 3) {
                const y = cy - amp * Math.sin(n * (Math.PI / 72) * (x - 20)) * (scale / 36);
                d += `${x === 0 ? 'M' : 'L'}${20 + x} ${y.toFixed(1)} `;
            }
            harm += `<path d="${d}" fill="none" stroke="${C.accent}" stroke-opacity="0.22" stroke-width="1.1"/>`;
        }
        let main = '', weights = [1, 0.82, 0.52];
        for (let x = 0; x <= 392; x += 2) {
            let s = 0;
            for (let k = 0; k < 7; k++) s += weights[k] !== undefined && k < weights.length ? weights[k] * Math.sin((2 * k + 1) * Math.PI / 72 * x) / (2 * k + 1) : (k % 2 === 0 && k < 7 ? 0.22 * Math.sin((2 * k + 1) * Math.PI / 72 * x) / (2 * k + 1) : 0);
            const y = cy - s * 50;
            main += `${x === 0 ? 'M' : 'L'}${20 + x} ${y.toFixed(1)} `;
        }
        let bars = '';
        [1, 1 / 3, 1 / 5, 1 / 7, 1 / 9, 1 / 11, 1 / 13, 1 / 15].forEach((w, i) => {
            const bx = 54 + i * 48, bh = w * 58;
            bars += `<rect x="${bx}" y="${338 - bh}" width="12" height="${bh}" fill="${i === 0 ? C.accentHover : C.accent}" fill-opacity="${0.85 - i * 0.08}"/>`;
        });
        return wrapSvg(W, H, `
            <line x1="20" y1="${cy}" x2="${W - 20}" y2="${cy}" stroke="${C.border}" stroke-dasharray="3 5"/>
            ${harm}
            <path d="${main}" fill="none" stroke="${C.text}" stroke-width="2.4" stroke-linejoin="round"/>
            <circle cx="${cx}" cy="${cy}" r="5" fill="${C.accentHover}"/>
            ${bars}
            <line x1="32" y1="340" x2="${W - 32}" y2="340" stroke="${C.border}"/>
        `);
    },

    knowledge: (W, H) => {
        const leftY = [76, 152, 228, 304], rightY = [76, 152, 228, 304];
        const lx = 92, rx = 396;
        let edges = '';
        for (let i = 0; i < 4; i++) {
            for (let j = 0; j < 4; j++) {
                const active = (i === 1 && j === 2) || (i === 2 && j === 0);
                edges += `<path d="M ${lx} ${leftY[i]} C 210 ${leftY[i]}, 280 ${rightY[j]}, ${rx} ${rightY[j]}" fill="none" stroke="${active ? C.accentHover : C.border}" stroke-opacity="${active ? 0.95 : 0.75}" stroke-width="${active ? 2.2 : 1.1}"/>`;
            }
        }
        const nodes = leftY.map(y => nodeSquare(lx, y, 18, C.surfaceStrong, C.accent, 1.4)).join('') +
            rightY.map(y => nodeSquare(rx, y, 18, C.bgRaised, C.textMuted, 1.4)).join('') +
            `<rect x="218" y="164" width="52" height="52" fill="${C.accent}" fill-opacity="0.16" stroke="${C.accentHover}" stroke-width="1.6"/>` +
            nodeSquare(244, 190, 16, C.accent, C.accentHover, 1.5);
        return wrapSvg(W, H, `${edges}${nodes}`);
    },

    divergence: (W, H) => {
        const oy = 204, ox = 62;
        const targets = [72, 138, 204, 270, 336];
        let paths = '';
        targets.forEach((ty, i) => {
            const active = i === 2;
            paths += `<path d="M ${ox} ${oy} C 170 ${oy}, 290 ${ty}, 424 ${ty}" fill="none" stroke="${active ? C.accentHover : C.textMuted}" stroke-opacity="${active ? 1 : 0.45}" stroke-width="${active ? 2.6 : 1.5}"/>`;
            for (const t of [0.28, 0.56, 0.8]) {
                const u = 1 - t;
                const x = u ** 3 * ox + 3 * u ** 2 * t * 170 + 3 * u * t ** 2 * 290 + t ** 3 * 424;
                const y = u ** 3 * oy + 3 * u ** 2 * t * oy + 3 * u * t ** 2 * ty + t ** 3 * ty;
                paths += `<rect x="${x - 3}" y="${y - 3}" width="6" height="6" fill="${active ? C.accentHover : C.textMuted}" fill-opacity="${active ? 1 : 0.55}"/>`;
            }
            paths += nodeSquare(432, ty, 12, active ? C.accent : C.stage, active ? C.accentHover : C.border, 1.4);
        });
        return wrapSvg(W, H, `${paths}<circle cx="${ox}" cy="${oy}" r="14" fill="${C.accent}" fill-opacity="0.2"/><circle cx="${ox}" cy="${oy}" r="7" fill="${C.text}"/>`);
    },

    strata: (W, H) => {
        let grid = '';
        for (let x = 56; x <= 432; x += 94) grid += `<line x1="${x}" y1="46" x2="${x}" y2="${H - 52}" stroke="${C.border}" stroke-dasharray="2 4"/>`;
        const rows = [
            { y: 88, blocks: [[56, 192, C.surfaceStrong, C.accent], [206, 338, C.bgRaised, C.border]] },
            { y: 148, blocks: [[82, 250, C.bgRaised, C.border], [266, 426, C.surfaceStrong, C.accent]] },
            { y: 208, blocks: [[120, 300, C.bgRaised, C.border]] },
        ];
        let body = grid;
        for (const r of rows) {
            for (const [a, b, fill, stroke] of r.blocks) body += `<rect x="${a}" y="${r.y - 13}" width="${b - a}" height="26" fill="${fill}" stroke="${stroke}" stroke-width="1.3"/>`;
        }
        body += `<line x1="36" y1="304" x2="${W - 36}" y2="304" stroke="${C.accentHover}" stroke-width="1.6"/>`;
        for (const x of [96, 184, 278, 392]) {
            body += `<path d="M ${x} 220 V 296" stroke="${C.border}" stroke-dasharray="2 4"/>` + nodeSquare(x, 304, 14, C.accent, C.accentHover, 1.4);
        }
        return wrapSvg(W, H, body);
    },

    handshake: (W, H) => {
        const cols = [84, 244, 404];
        let lifelines = cols.map(x => `<line x1="${x}" y1="44" x2="${x}" y2="${H - 44}" stroke="${C.border}" stroke-width="1.4" stroke-dasharray="4 4"/>`).join('');
        lifelines += cols.map((x, i) => `<rect x="${x - 28}" y="40" width="56" height="24" fill="${C.surfaceStrong}" stroke="${i === 1 ? C.accent : C.border}" stroke-width="1.2"/>`).join('');
        const msgs = [
            [84, 244, 104, C.textSec],
            [244, 404, 152, C.textSec],
            [404, 244, 212, C.accentHover],
            [244, 84, 274, C.success],
        ];
        for (const [x1, x2, y, col] of msgs) lifelines += arrow(x1, y, x2, y, col, 0.95);
        lifelines += `<rect x="66" y="288" width="36" height="36" fill="${C.accent}" fill-opacity="0.15" stroke="${C.accent}" />`;
        return wrapSvg(W, H, lifelines);
    },

    boundary: (W, H) => {
        const cx = W / 2, cy = H / 2;
        let fields = '';
        const rand = seeded(42);
        for (let i = 0; i < 38; i++) {
            const x = cx - 180 + rand() * 360, y = cy - 140 + rand() * 280;
            fields += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2" fill="${C.textMuted}" fill-opacity="0.4"/>`;
        }
        return wrapSvg(W, H, `${fields}
            <rect x="${cx - 196}" y="${cy - 156}" width="392" height="312" fill="none" stroke="${C.border}" stroke-dasharray="4 4"/>
            <rect x="${cx - 142}" y="${cy - 112}" width="284" height="224" fill="${C.bgRaised}" fill-opacity="0.55" stroke="${C.textMuted}" stroke-opacity="0.7"/>
            <rect x="${cx - 84}" y="${cy - 66}" width="168" height="132" fill="${C.accent}" fill-opacity="0.1" stroke="${C.accentHover}" stroke-width="2"/>
            ${nodeSquare(cx, cy, 22, C.accent, C.accentHover, 1.5)}
        `);
    },

    contract: (W, H) => {
        const pts = [[116, 110], [372, 110], [372, 288], [116, 288]];
        return wrapSvg(W, H, `
            ${arrow(pts[0][0] + 30, pts[0][1], pts[1][0] - 34, pts[1][1], C.textMuted, 0.8)}
            ${arrow(pts[1][0], pts[1][1] + 30, pts[2][0], pts[2][1] - 34, C.textMuted, 0.8)}
            ${arrow(pts[2][0] - 30, pts[2][1], pts[3][0] + 34, pts[3][1], C.textMuted, 0.8)}
            ${arrow(pts[3][0], pts[3][1] - 30, pts[0][0], pts[0][1] + 34, C.accentHover, 0.95)}
            <path d="M 372 80 C 418 40, 438 80, 402 96" fill="none" stroke="${C.textMuted}" stroke-width="1.3"/>
            ${pts.map(([x, y], i) => `<rect x="${x - 28}" y="${y - 28}" width="56" height="56" fill="${i === 2 ? C.accent : C.bgRaised}" stroke="${i === 2 ? C.accentHover : C.border}" stroke-width="1.6"/>`).join('')}
            <circle cx="244" cy="199" r="42" fill="${C.surface}" stroke="${C.border}" stroke-dasharray="3 4"/>
            <rect x="234" y="189" width="20" height="20" fill="${C.accentHover}"/>
        `);
    },

    forms: (W, H) => {
        const ox = 48, oy = 62, cw = 80, ch = 66;
        let body = '';
        const active = new Set([6, 12, 18]);
        for (let r = 0; r < 5; r++) {
            for (let c = 0; c < 5; c++) {
                const x = ox + c * cw, y = oy + r * ch, idx = r * 5 + c;
                const on = active.has(idx);
                body += `<rect x="${x}" y="${y}" width="${cw - 12}" height="${ch - 10}" fill="${on ? C.surfaceStrong : C.bgRaised}" stroke="${on ? C.accent : C.border}" stroke-width="${on ? 1.6 : 1}"/>`;
                body += `<rect x="${x + 10}" y="${y + 14}" width="${on ? 38 : 24}" height="4" fill="${on ? C.accentHover : C.textMuted}" fill-opacity="0.75"/>`;
                body += `<rect x="${x + 10}" y="${y + 26}" width="46" height="3" fill="${C.border}"/>`;
            }
        }
        body += `<rect x="${ox + 5 * cw + 2}" y="${oy}" width="1" height="5 * ${ch}"/>`;
        body += `<path d="M 428 62 V 328" stroke="${C.accent}" stroke-width="1.4"/>` +
            nodeSquare(428, 62, 8, C.accentHover, C.accentHover, 0) + nodeSquare(428, 328, 8, C.accentHover, C.accentHover, 0);
        return wrapSvg(W, H, body);
    },

    submission: (W, H) => {
        const xs = [58, 160, 262, 364], y = 194;
        let body = '';
        for (let i = 0; i < xs.length - 1; i++) body += arrow(xs[i] + 28, y, xs[i + 1] - 28, y, i === 1 ? C.accentHover : C.textMuted, 0.9);
        xs.forEach((x, i) => {
            const active = i === 3;
            body += `<rect x="${x - 28}" y="${y - 38}" width="56" height="76" fill="${active ? C.accent : C.bgRaised}" stroke="${active ? C.accentHover : C.border}" stroke-width="1.5"/>`;
            for (let l = 0; l < 3; l++) body += `<line x1="${x - 16}" y1="${y - 18 + l * 14}" x2="${x + 16}" y2="${y - 18 + l * 14}" stroke="${active ? C.text : C.textMuted}" stroke-width="2"/>`;
        });
        body += `<line x1="58" y1="300" x2="392" y2="300" stroke="${C.border}"/>` +
            `<rect x="258" y="290" width="134" height="20" fill="${C.surfaceStrong}" stroke="${C.success}"/>`;
        return wrapSvg(W, H, body);
    },

    profile: (W, H) => {
        const seed = [3, 7, 2, 9, 5, 4, 8];
        let cells = '';
        const ox = 44, oy = 88, s = 42;
        for (let r = 0; r < 5; r++) {
            for (let c = 0; c < 3; c++) {
                const on = seed[(r * 3 + c) % seed.length] % 2 === 1 || (r === 2 && c === 1);
                for (const cc of [c, 4 - c]) {
                    if (on) cells += `<rect x="${ox + cc * s + 2}" y="${oy + r * s + 2}" width="${s - 5}" height="${s - 5}" fill="${cc === 2 ? C.accentHover : C.accent}"/>`;
                }
            }
        }
        let bars = '';
        [0.86, 0.64, 0.92, 0.48].forEach((v, i) => {
            const y = 104 + i * 58;
            bars += `<rect x="286" y="${y}" width="154" height="14" fill="${C.bgRaised}" stroke="${C.border}"/>` +
                `<rect x="286" y="${y}" width="${154 * v}" height="14" fill="${i === 0 ? C.accent : C.textMuted}" fill-opacity="${i === 0 ? 1 : 0.55}"/>`;
        });
        return wrapSvg(W, H, `<rect x="${ox - 12}" y="${oy - 12}" width="${5 * s + 14}" height="${5 * s + 14}" fill="none" stroke="${C.border}"/>${cells}${bars}`);
    },

    auth: (W, H) => {
        const lx = 108, rx = 380;
        let body = '';
        for (const y of [90, 190, 290]) {
            body += `<rect x="${lx - 32}" y="${y - 18}" width="64" height="36" fill="${C.bgRaised}" stroke="${C.border}"/>`;
            body += `<rect x="${rx - 32}" y="${y - 18}" width="64" height="36" fill="${C.bgRaised}" stroke="${C.border}"/>`;
        }
        body += `<path d="M ${lx} 90 L ${rx} 290 M ${lx} 290 L ${rx} 90" stroke="${C.accent}" stroke-opacity="0.4" stroke-width="1.2"/>` +
            `<path d="M ${lx} 190 L ${rx} 190" stroke="${C.accentHover}" stroke-width="2.2"/>` +
            nodeSquare(lx, 190, 16, C.text, C.text, 0) + nodeSquare(rx, 190, 16, C.text, C.text, 0) +
            `<rect x="${(lx + rx) / 2 - 26}" y="164" width="52" height="52" fill="${C.stage}" stroke="${C.accentHover}" stroke-width="2"/>` +
            nodeSquare((lx + rx) / 2, 190, 18, C.accent, C.accentHover, 1.5);
        return wrapSvg(W, H, body);
    },

    login: (W, H) => {
        return wrapSvg(W, H, `
            <rect x="42" y="120" width="112" height="152" fill="${C.bgRaised}" stroke="${C.border}" stroke-width="1.5"/>
            ${[0, 1, 2].map(i => `<rect x="60" y="${152 + i * 32}" width="${i === 1 ? 62 : 76}" height="8" fill="${i === 1 ? C.accent : C.textMuted}" fill-opacity="0.75"/>`).join('')}
            ${arrow(162, 196, 228, 196, C.textMuted, 0.85)}
            <polygon points="278,126 336,196 278,266 220,196" fill="${C.surfaceStrong}" stroke="${C.accent}" stroke-width="1.8"/>
            <rect x="266" y="184" width="24" height="24" fill="${C.accentHover}"/>
            ${arrow(336, 196, 394, 196, C.accentHover, 0.95)}
            <rect x="398" y="132" width="44" height="128" fill="${C.accent}" fill-opacity="0.18" stroke="${C.accentHover}" stroke-width="1.8"/>
        `);
    },

    signup: (W, H) => {
        const steps = [[64, 280, 120], [184, 210, 120], [304, 140, 120]];
        return wrapSvg(W, H, `
            ${steps.map(([x, y, w], i) => `<rect x="${x}" y="${y}" width="${w}" height="150" fill="${i === 2 ? C.surfaceStrong : C.bgRaised}" stroke="${i === 2 ? C.accent : C.border}" stroke-width="1.4"/>`).join('')}
            <path d="M 64 280 H 184 V 210 H 304 V 140 H 424" fill="none" stroke="${C.text}" stroke-width="2.6"/>
            <path d="M 64 280 H 184" stroke="${C.accentHover}" stroke-width="2.6"/>
            <circle cx="244" cy="210" r="16" fill="${C.accent}" fill-opacity="0.2"/>
            <circle cx="244" cy="210" r="6.5" fill="${C.text}"/>
            ${arrow(338, 104, 414, 104, C.accentHover, 0.95)}
        `);
    },

    verify: (W, H) => {
        let waves = '';
        for (const r of [42, 78, 114, 150]) waves += `<circle cx="124" cy="196" r="${r}" fill="none" stroke="${C.accent}" stroke-opacity="${0.42 - r * 0.002}" stroke-width="1.2" stroke-dasharray="4 5"/>`;
        return wrapSvg(W, H, `${waves}
            <rect x="54" y="148" width="140" height="96" fill="${C.bgRaised}" stroke="${C.text}" stroke-width="1.8"/>
            <polyline points="56,150 124,200 192,150" fill="none" stroke="${C.accentHover}" stroke-width="1.8"/>
            <circle cx="372" cy="196" r="46" fill="${C.accent}" fill-opacity="0.18" stroke="${C.accentHover}" stroke-width="1.6"/>
            <circle cx="372" cy="196" r="28" fill="${C.accent}"/>
            ${checkMark(372, 196, 26, C.text)}
            ${arrow(210, 196, 314, 196, C.accentHover, 0.85)}
        `);
    },

    request: (W, H) => {
        const tiers = [
            { x: 46, y: 268, h: 56, active: false },
            { x: 150, y: 214, h: 110, active: true },
            { x: 254, y: 160, h: 164, active: false },
            { x: 358, y: 106, h: 218, active: false },
        ];
        return wrapSvg(W, H, `${tiers.map(t => `<rect x="${t.x}" y="${t.y}" width="80" height="${t.h}" fill="${t.active ? C.surfaceStrong : C.bgRaised}" stroke="${t.active ? C.accent : C.border}" stroke-width="1.5"/>`).join('')}
            <line x1="36" y1="326" x2="${W - 36}" y2="326" stroke="${C.border}"/>
            <rect x="164" y="178" width="52" height="24" fill="${C.warning}"/>
            ${arrow(190, 176, 190, 104, C.warning, 0.85)}
        `);
    },

    notFound: (W, H) => {
        const GLYPHS = {
            '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
            '4': ['10010', '10010', '10010', '11111', '00010', '00010', '00010'],
        };
        const cell = 18, cols = Math.floor(W / cell), rows = Math.floor(H / cell);
        const ox = Math.floor((W - cols * cell) / 2), oy = Math.floor((H - rows * cell) / 2);
        let grid = '';
        for (let c = 0; c <= cols; c++) grid += `<line x1="${ox + c * cell}" y1="${oy}" x2="${ox + c * cell}" y2="${oy + rows * cell}" stroke="${C.border}" stroke-opacity="0.42"/>`;
        for (let r = 0; r <= rows; r++) grid += `<line x1="${ox}" y1="${oy + r * cell}" x2="${ox + cols * cell}" y2="${oy + r * cell}" stroke="${C.border}" stroke-opacity="0.42"/>`;
        const text = '404', gap = 2, pw = text.length * 5 + (text.length - 1) * gap, ph = 7;
        const sc = Math.floor((cols - pw) / 2), sr = Math.floor((rows - ph) / 2);
        const alive = new Set();
        let cur = sc;
        for (const ch of text) {
            const g = GLYPHS[ch];
            for (let gy = 0; gy < 7; gy++) for (let gx = 0; gx < 5; gx++) if (g[gy][gx] === '1') alive.add(`${cur + gx},${sr + gy}`);
            cur += 5 + gap;
        }
        let cells = '';
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
            const key = `${c},${r}`, x = ox + c * cell + 2, y = oy + r * cell + 2, s = cell - 4;
            if (alive.has(key)) cells += `<rect x="${x}" y="${y}" width="${s}" height="${s}" fill="${(c + r) % 3 === 0 ? C.accentHover : C.accent}"/>`;
            else {
                let n = 0;
                for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (alive.has(`${c + dx},${r + dy}`)) n++;
                if (n >= 2 && (c * 7 + r * 13) % 3 === 0) cells += `<rect x="${x + 2.5}" y="${y + 2.5}" width="${s - 5}" height="${s - 5}" fill="${C.accent}" fill-opacity="0.22"/>`;
            }
        }
        return wrapSvg(W, H, grid + cells, false);
    },

    // ----- Admin diagrams -----
    adminDash: (W, H) => {
        const pts = [[44, 264], [104, 248], [164, 256], [224, 198], [284, 164], [344, 128], [436, 92]];
        const poly = pts.map(p => p.join(',')).join(' ');
        let body = `<polyline points="${poly}" fill="none" stroke="${C.accent}" stroke-width="8" stroke-opacity="0.16"/>` +
            `<polyline points="${poly}" fill="none" stroke="${C.accentHover}" stroke-width="2.5"/>` +
            `<line x1="32" y1="282" x2="${W - 32}" y2="282" stroke="${C.border}"/>`;
        for (const [x, y] of pts.slice(1)) body += `<circle cx="${x}" cy="${y}" r="3.5" fill="${C.bg}" stroke="${C.accentHover}" stroke-width="1.8"/>`;
        [0.78, 0.56, 0.88, 0.64].forEach((v, i) => {
            const x = 44 + i * 102;
            body += `<rect x="${x}" y="316" width="86" height="10" fill="${C.bgRaised}" stroke="${C.border}"/>` +
                `<rect x="${x}" y="316" width="${86 * v}" height="10" fill="${i === 2 ? C.accentHover : C.textMuted}" fill-opacity="${i === 2 ? 1 : 0.6}"/>`;
        });
        return wrapSvg(W, H, body);
    },

    onboard: (W, H) => {
        const xs = [80, 190, 300, 410], y = 186;
        let body = `<line x1="${xs[0]}" y1="${y}" x2="${xs[3]}" y2="${y}" stroke="${C.border}" stroke-width="2"/>`;
        xs.forEach((x, i) => {
            const done = i < 3;
            body += `<rect x="${x - 26}" y="${y - 26}" width="52" height="52" fill="${done ? C.accent : C.bgRaised}" stroke="${i === 3 ? C.accentHover : done ? C.accent : C.border}" stroke-width="1.6"/>`;
            if (done) body += checkMark(x, y, 20, C.text);
            else body += nodeSquare(x, y, 12, C.accentHover, C.accentHover, 0);
        });
        body += `<rect x="56" y="268" width="376" height="12" fill="${C.bgRaised}" stroke="${C.border}"/>` +
            `<rect x="56" y="268" width="246" height="12" fill="${C.accent}" fill-opacity="0.7"/>`;
        return wrapSvg(W, H, body);
    },

    idCard: (W, H) => {
        return wrapSvg(W, H, `
            <rect x="56" y="62" width="154" height="288" fill="${C.bgRaised}" stroke="${C.accent}" stroke-width="1.4"/>
            <rect x="68" y="74" width="130" height="174" fill="${C.surface}" stroke="${C.border}"/>
            <circle cx="133" cy="134" r="26" fill="${C.surfaceStrong}" stroke="${C.textMuted}"/>
            <path d="M 94 228 C 98 184, 168 184, 172 228" fill="${C.surfaceStrong}" stroke="${C.textMuted}"/>
            <rect x="72" y="266" width="104" height="8" fill="${C.textSec}"/>
            <rect x="72" y="284" width="76" height="6" fill="${C.textMuted}"/>
            <rect x="72" y="314" width="44" height="18" fill="${C.accent}" fill-opacity="0.22" stroke="${C.accent}"/>
            <rect x="250" y="76" width="190" height="196" fill="${C.bgRaised}" stroke="${C.border}"/>
            ${[0, 1, 2, 3].map(i => `<rect x="270" y="${106 + i * 38}" width="${i === 0 ? 130 : 158}" height="${i === 0 ? 11 : 7}" fill="${i === 0 ? C.text : C.textMuted}" fill-opacity="0.8"/>`).join('')}
            ${[0, 1, 2, 3].map(i => nodeSquare(272 + i * 44, 314, 22, i === 0 ? C.accent : C.surfaceStrong, i === 0 ? C.accentHover : C.border, 1.2)).join('')}
        `);
    },

    adminEvents: (W, H) => {
        let body = '';
        const bars = [[48, 210, true], [104, 302, true], [68, 168, false], [156, 346, true], [86, 236, false], [132, 410, true]];
        bars.forEach(([a, b, live], i) => {
            const y = 62 + i * 48;
            body += `<line x1="32" y1="${y}" x2="${W - 32}" y2="${y}" stroke="${C.border}" stroke-opacity="0.6"/>` +
                `<rect x="${a}" y="${y - 11}" width="${b - a}" height="22" fill="${live ? C.surfaceStrong : C.bgRaised}" stroke="${live ? C.accent : C.border}" stroke-width="1.1"/>` +
                `<rect x="${a + 4}" y="${y - 7}" width="4" height="14" fill="${live ? C.accentHover : C.textMuted}"/>`;
        });
        return wrapSvg(W, H, body);
    },

    coverFrame: (W, H) => {
        const x = 62, y = 68, w = 364, hgt = 205;
        return wrapSvg(W, H, `
            <rect x="${x}" y="${y}" width="${w}" height="${hgt}" fill="${C.bgRaised}" stroke="${C.accent}" stroke-width="1.5"/>
            <line x1="${x + w / 3}" y1="${y}" x2="${x + w / 3}" y2="${y + hgt}" stroke="${C.border}" stroke-dasharray="3 4"/>
            <line x1="${x + 2 * w / 3}" y1="${y}" x2="${x + 2 * w / 3}" y2="${y + hgt}" stroke="${C.border}" stroke-dasharray="3 4"/>
            <line x1="${x}" y1="${y + hgt / 3}" x2="${x + w}" y2="${y + hgt / 3}" stroke="${C.border}" stroke-dasharray="3 4"/>
            <line x1="${x}" y1="${y + 2 * hgt / 3}" x2="${x + w}" y2="${y + 2 * hgt / 3}" stroke="${C.border}" stroke-dasharray="3 4"/>
            <rect x="${x + 20}" y="${y + 20}" width="52" height="20" fill="${C.surfaceStrong}" stroke="${C.accent}"/>
            <rect x="${x + 20}" y="${y + 108}" width="256" height="18" fill="${C.text}" fill-opacity="0.9"/>
            <rect x="${x + 20}" y="${y + 136}" width="184" height="12" fill="${C.textMuted}" fill-opacity="0.7"/>
            <rect x="${x + 20}" y="${y + 176}" width="116" height="10" fill="${C.accentHover}"/>
            <line x1="${x}" y1="${y - 20}" x2="${x + w}" y2="${y - 20}" stroke="${C.textMuted}"/>
            <rect x="${x + 40}" y="312" width="${w - 80}" height="8" fill="${C.surfaceStrong}" stroke="${C.border}"/>
        `);
    },

    lifecycle: (W, H) => {
        const pts = [[72, 270], [156, 152], [252, 96], [348, 152], [428, 270]];
        let links = '';
        for (let i = 0; i < pts.length - 1; i++) links += arrow(pts[i][0], pts[i][1] - 22, pts[i + 1][0], pts[i + 1][1] - 22, i === 1 ? C.accentHover : C.textMuted, 0.9);
        links += `<path d="M 72 300 C 72 348, 428 348, 428 300" fill="none" stroke="${C.border}" stroke-dasharray="4 4"/>`;
        const nodes = pts.map(([x, y], i) => `<rect x="${x - 24}" y="${y - 24}" width="48" height="48" fill="${i === 2 ? C.accent : C.bgRaised}" stroke="${i === 2 ? C.accentHover : C.border}" stroke-width="1.6"/>`).join('');
        return wrapSvg(W, H, `${links}${nodes}`);
    },

    rosterMatrix: (W, H) => {
        const rand = seeded(7);
        let cells = '';
        for (let r = 0; r < 7; r++) {
            for (let c = 0; c < 11; c++) {
                const v = rand();
                const x = 34 + c * 32, y = 64 + r * 40;
                cells += `<rect x="${x}" y="${y}" width="26" height="32" fill="${v > 0.72 ? C.accent : v > 0.28 ? C.bgRaised : C.stage}" stroke="${v > 0.72 ? C.accentHover : C.border}" stroke-width="1"/>`;
            }
        }
        const gx = 424, gh = 272, fill = gh * 0.74;
        cells += `<rect x="${gx}" y="64" width="20" height="${gh}" fill="${C.bgRaised}" stroke="${C.border}"/>` +
            `<rect x="${gx}" y="${64 + gh - fill}" width="20" height="${fill}" fill="${C.accent}"/>` +
            `<line x1="${gx - 8}" y1="${64 + gh * 0.2}" x2="${gx + 28}" y2="${64 + gh * 0.2}" stroke="${C.warning}" stroke-width="1.4" stroke-dasharray="2 3"/>`;
        return wrapSvg(W, H, cells);
    },

    authoring: (W, H) => {
        return wrapSvg(W, H, `
            <rect x="44" y="46" width="400" height="36" fill="${C.bgRaised}" stroke="${C.border}"/>
            <rect x="58" y="61" width="196" height="6" fill="${C.textSec}" fill-opacity="0.7"/>
            <rect x="44" y="98" width="192" height="34" fill="${C.bgRaised}" stroke="${C.accent}" stroke-width="1.4"/>
            <rect x="252" y="98" width="192" height="34" fill="${C.bgRaised}" stroke="${C.border}"/>
            <rect x="44" y="148" width="400" height="116" fill="${C.stage}" stroke="${C.border}"/>
            ${[0, 1, 2, 3].map(i => `<rect x="60" y="${168 + i * 22}" width="${i === 3 ? 140 : 360}" height="5" fill="${C.textMuted}" fill-opacity="0.5"/>`).join('')}
            <rect x="61" y="232" width="2" height="14" fill="${C.accentHover}"/>
            <rect x="322" y="288" width="122" height="36" fill="${C.accent}"/>
        `);
    },

    stateMachine: (W, H) => {
        const pts = [[110, 198], [244, 104], [378, 198], [244, 292]];
        let links = '';
        for (let i = 0; i < 4; i++) {
            const a = pts[i], b = pts[(i + 1) % 4];
            const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
            links += arrow(a[0] + (b[0] - a[0]) * 0.2, a[1] + (b[1] - a[1]) * 0.2, b[0] - (b[0] - a[0]) * 0.22, b[1] - (b[1] - a[1]) * 0.22, i === 1 ? C.accentHover : C.textMuted, 0.9);
            void mx; void my;
        }
        const nodes = pts.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="30" fill="${i === 2 ? C.accent : C.bgRaised}" stroke="${i === 2 ? C.accentHover : C.border}" stroke-width="1.6"/>`).join('');
        return wrapSvg(W, H, `${links}${nodes}${nodeSquare(244, 198, 14, C.accentHover, C.accentHover, 0)}`);
    },

    rollup: (W, H) => {
        const ys = [64, 118, 172, 226, 280];
        let body = `<line x1="286" y1="64" x2="286" y2="280" stroke="${C.accent}" stroke-width="2"/>`;
        for (const y of ys) {
            body += `<rect x="44" y="${y - 16}" width="132" height="32" fill="${C.bgRaised}" stroke="${C.border}"/>` +
                `<rect x="56" y="${y - 4}" width="72" height="8" fill="${C.textMuted}" fill-opacity="0.65"/>` +
                `<path d="M 176 ${y} H 286" stroke="${C.border}" stroke-width="1.5"/>`;
        }
        body += arrow(286, 172, 356, 172, C.accentHover, 1);
        body += `<rect x="360" y="96" width="84" height="152" fill="${C.surfaceStrong}" stroke="${C.accentHover}" stroke-width="1.6"/>`;
        for (let i = 0; i < 4; i++) body += `<rect x="374" y="${118 + i * 30}" width="${i === 1 ? 54 : 40}" height="12" fill="${i === 1 ? C.accentHover : C.textSec}"/>`;
        return wrapSvg(W, H, body);
    },

    rosterBars: (W, H) => {
        const vals = [0.88, 0.72, 0.94, 0.58, 0.8, 0.66, 0.76, 0.52];
        let body = '';
        vals.forEach((v, i) => {
            const y = 52 + i * 38;
            body += `<rect x="44" y="${y}" width="348" height="20" fill="${C.bgRaised}" stroke="${C.border}"/>` +
                `<rect x="44" y="${y}" width="${348 * v}" height="20" fill="${v > 0.72 ? C.accent : C.surfaceStrong}" fill-opacity="${v > 0.72 ? 0.85 : 1}"/>`;
        });
        body += `<line x1="${44 + 348 * 0.72}" y1="36" x2="${44 + 348 * 0.72}" y2="352" stroke="${C.warning}" stroke-width="1.6" stroke-dasharray="3 4"/>`;
        return wrapSvg(W, H, body);
    },

    checkin: (W, H) => {
        const n = 13, s = 21, ox = 40, oy = 68;
        const rand = seeded(19);
        const inFinder = (r, c) => (r < 5 && c < 5) || (r < 5 && c >= n - 5) || (r >= n - 5 && c < 5);
        let body = '';
        for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
            let on = rand() > 0.52;
            if (inFinder(r, c)) {
                const rr = r >= n - 5 ? r - (n - 5) : r, cc = c >= n - 5 ? c - (n - 5) : c;
                on = rr === 0 || rr === 4 || cc === 0 || cc === 4 || (rr === 2 && cc === 2);
            }
            if (on) body += `<rect x="${ox + c * s}" y="${oy + r * s}" width="${s - 2}" height="${s - 2}" fill="${C.text}"/>`;
        }
        body += `<rect x="${ox - 10}" y="${oy - 10}" width="${n * s + 18}" height="${n * s + 18}" fill="none" stroke="${C.accentHover}" stroke-width="1.6" stroke-dasharray="5 4"/>`;
        [0.92, 0.84, 0.71, 0.96].forEach((v, i) => {
            const y = 92 + i * 60;
            body += `<rect x="364" y="${y}" width="80" height="20" fill="${C.bgRaised}" stroke="${C.border}"/>` +
                `<rect x="364" y="${y}" width="${80 * v}" height="20" fill="${i === 3 ? C.success : C.accent}"/>`;
        });
        return wrapSvg(W, H, body);
    },

    ratings: (W, H) => {
        const vals = [0.82, 0.48, 0.22, 0.1, 0.06];
        let body = '';
        vals.forEach((v, i) => {
            const y = 72 + i * 56;
            for (let b = 0; b < 5 - i; b++) body += `<rect x="${44 + b * 18}" y="${y + 6}" width="11" height="11" fill="${C.accentHover}"/>`;
            body += `<rect x="164" y="${y}" width="264" height="22" fill="${C.bgRaised}" stroke="${C.border}"/>` +
                `<rect x="164" y="${y}" width="${264 * v}" height="22" fill="${i === 0 ? C.accentHover : C.accent}" fill-opacity="${0.95 - i * 0.14}"/>`;
        });
        body += `<line x1="${164 + 264 * 0.62}" y1="48" x2="${164 + 264 * 0.62}" y2="342" stroke="${C.text}" stroke-width="1.4" stroke-dasharray="3 3"/>`;
        return wrapSvg(W, H, body);
    },

    inbox: (W, H) => {
        const cols = [64, 204, 344];
        let body = '';
        cols.forEach(x => { body += `<rect x="${x}" y="54" width="104" height="296" fill="${C.bgRaised}" stroke="${C.border}"/>`; });
        const cards = [[64, 74, true], [64, 130, false], [204, 74, true], [344, 74, false], [344, 130, false], [344, 186, false]];
        for (const [x, y, accent] of cards) {
            body += `<rect x="${x + 10}" y="${y}" width="84" height="44" fill="${C.surfaceStrong}" stroke="${accent ? C.accent : C.border}" stroke-width="1.2"/>` +
                `<rect x="${x + 20}" y="${y + 12}" width="46" height="4" fill="${C.textSec}"/>` +
                `<rect x="${x + 20}" y="${y + 24}" width="62" height="4" fill="${C.textMuted}" fill-opacity="0.6"/>`;
        }
        body += arrow(168, 96, 200, 96, C.accentHover, 0.9) + arrow(308, 96, 340, 96, C.success, 0.9);
        return wrapSvg(W, H, body);
    },

    tableRows: (W, H) => {
        let body = `<rect x="34" y="46" width="420" height="32" fill="${C.surfaceStrong}" stroke="${C.border}"/>`;
        for (let r = 0; r < 8; r++) {
            const y = 82 + r * 32, sel = r === 2;
            body += `<rect x="34" y="${y}" width="420" height="30" fill="${sel ? C.accent : r % 2 ? C.bgRaised : C.stage}" fill-opacity="${sel ? 0.16 : 1}" stroke="${C.border}" stroke-width="0.8"/>` +
                `<rect x="${sel ? 34 : 48}" y="${y + 11}" width="${sel ? 5 : 96}" height="8" fill="${sel ? C.accentHover : C.textSec}" fill-opacity="0.75"/>`;
            for (let c = 0; c < 3; c++) body += `<rect x="${190 + c * 82}" y="${y + 11}" width="${34 + ((r + c) % 3) * 10}" height="7" fill="${C.textMuted}" fill-opacity="0.55"/>`;
        }
        return wrapSvg(W, H, body);
    },

    orgChart: (W, H) => {
        const root = [244, 62], l1 = [132, 152], l2 = [356, 152];
        const l3 = [64, 152, 236, 324, 388, 440].slice(0, 4).map(x => [x, 244]);
        const leaves = [[44, 324], [84, 324], [132, 324], [172, 324], [256, 324], [296, 324], [376, 324], [416, 324]];
        let lines = `<path d="M 244 62 V 104 H 132 V 152 M 244 104 H 356 V 152" fill="none" stroke="${C.border}" stroke-width="1.4"/>`;
        for (let i = 0; i < 4; i++) {
            const parent = i < 2 ? l1 : l2;
            lines += `<path d="M ${parent[0]} ${parent[1]} V 200 H ${l3[i][0]} V 244" fill="none" stroke="${C.border}" stroke-width="1.3"/>`;
        }
        leaves.forEach(([x, y], i) => {
            const p = l3[Math.floor(i / 2)];
            lines += `<path d="M ${p[0]} 244 V 284 H ${x} V ${y}" fill="none" stroke="${C.border}" stroke-width="1.1"/>`;
        });
        lines += nodeSquare(root[0], root[1], 26, C.accent, C.accentHover, 1.5) +
            [l1, l2].map(([x, y]) => nodeSquare(x, y, 22, C.surfaceStrong, C.accent, 1.4)).join('') +
            l3.map(([x, y]) => nodeSquare(x, y, 18, C.bgRaised, C.textMuted, 1.2)).join('') +
            leaves.map(([x, y]) => nodeSquare(x, y, 12, C.stage, C.border, 1.1)).join('');
        return wrapSvg(W, H, lines);
    },

    invites: (W, H) => {
        let body = '';
        for (const y of [96, 196, 296]) {
            body += `<rect x="44" y="${y - 20}" width="92" height="40" fill="${C.bgRaised}" stroke="${C.border}"/>`;
            if (y !== 296) {
                body += `<path d="M 136 ${y} H 188 L 232 196" fill="none" stroke="${C.textMuted}" stroke-width="1.3"/>`;
            } else {
                body += `<line x1="136" y1="${y}" x2="186" y2="${y}" stroke="${C.textMuted}" stroke-dasharray="3 3"/>` + nodeSquare(196, y, 12, C.warning, C.warning, 0);
            }
        }
        body += `<polygon points="244,132 300,196 244,260 188,196" fill="${C.surfaceStrong}" stroke="${C.accent}" stroke-width="1.8"/>` +
            arrow(300, 196, 368, 196, C.accentHover, 1) +
            `<rect x="372" y="164" width="56" height="64" fill="${C.accent}" fill-opacity="0.2" stroke="${C.accentHover}" stroke-width="1.6"/>`;
        return wrapSvg(W, H, body);
    },

    batchBlocks: (W, H) => {
        const heights = [4, 5, 7, 6, 9, 8];
        let body = '';
        heights.forEach((count, col) => {
            const x = 42 + col * 70;
            for (let b = 0; b < count; b++) {
                const y = 326 - b * 32;
                body += `<rect x="${x}" y="${y}" width="54" height="27" fill="${b === count - 1 ? C.accent : C.bgRaised}" stroke="${b === count - 1 ? C.accentHover : C.border}" stroke-width="1.2"/>`;
            }
        });
        return wrapSvg(W, H, body + `<line x1="28" y1="326" x2="${W - 28}" y2="326" stroke="${C.textMuted}"/>`);
    },

    tenure: (W, H) => {
        let grid = '';
        for (let x = 48; x <= 432; x += 64) grid += `<line x1="${x}" y1="44" x2="${x}" y2="${H - 44}" stroke="${C.border}" stroke-dasharray="2 4"/>`;
        const segs = [
            [[48, 144, C.bgRaised, C.border], [144, 272, C.surfaceStrong, C.accent]],
            [[80, 208, C.bgRaised, C.border], [208, 368, C.surfaceStrong, C.accent]],
            [[48, 112, C.bgRaised, C.border], [112, 240, C.bgRaised, C.textMuted]],
            [[160, 288, C.surfaceStrong, C.accent], [288, 424, C.bgRaised, C.border]],
            [[104, 256, C.bgRaised, C.border]],
        ];
        let bars = '';
        segs.forEach((row, i) => {
            const y = 74 + i * 58;
            for (const [a, b, fill, stroke] of row) bars += `<rect x="${a}" y="${y}" width="${b - a}" height="24" fill="${fill}" stroke="${stroke}" stroke-width="1.2"/>`;
        });
        return wrapSvg(W, H, `${grid}${bars}`);
    },

    catalog: (W, H) => {
        let body = '';
        for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) {
            const x = 40 + c * 106, y = 54 + r * 108, sel = r === 1 && c === 2;
            body += `<rect x="${x}" y="${y}" width="92" height="92" fill="${sel ? C.surfaceStrong : C.bgRaised}" stroke="${sel ? C.accentHover : C.border}" stroke-width="${sel ? 1.6 : 1}"/>` +
                `<rect x="${x + 10}" y="${y + 10}" width="72" height="44" fill="${C.stage}" stroke="${C.border}"/>` +
                `<rect x="${x + 10}" y="${y + 64}" width="56" height="6" fill="${C.textSec}" fill-opacity="0.75"/>` +
                `<rect x="${x + 10}" y="${y + 77}" width="12" height="6" fill="${sel ? C.accentHover : C.accent}"/>`;
        }
        return wrapSvg(W, H, body);
    },

    mosaic: (W, H) => {
        const frames = [[36, 52, 192, 126], [238, 52, 214, 92], [238, 154, 100, 136], [348, 154, 104, 136], [36, 188, 90, 102], [136, 188, 92, 102]];
        let body = '';
        frames.forEach(([x, y, w, hgt], i) => {
            body += `<rect x="${x}" y="${y}" width="${w}" height="${hgt}" fill="${i === 0 ? C.surfaceStrong : C.bgRaised}" stroke="${i === 0 ? C.accentHover : C.border}" stroke-width="${i === 0 ? 1.8 : 1.2}"/>` +
                `<circle cx="${x + w / 2}" cy="${y + hgt / 2}" r="${Math.min(w, hgt) * 0.16}" fill="none" stroke="${i === 0 ? C.accent : C.border}" stroke-width="1.2"/>`;
        });
        return wrapSvg(W, H, body);
    },

    pyramid: (W, H) => {
        const frames = [[44, 48, 392, 282], [44, 106, 300, 224], [44, 164, 208, 166], [44, 242, 112, 88]];
        let body = frames.map(([x, y, w, hgt], i) => `<rect x="${x}" y="${y}" width="${w}" height="${hgt}" fill="${i === 3 ? C.accent : C.bgRaised}" fill-opacity="${i === 3 ? 0.85 : 0.5}" stroke="${i === 3 ? C.accentHover : C.textMuted}" stroke-width="${i === 3 ? 1.6 : 1.2}"/>`).join('');
        body += `<line x1="28" y1="330" x2="${W - 28}" y2="330" stroke="${C.border}"/>`;
        return wrapSvg(W, H, body);
    },

    sliders: (W, H) => {
        const pos = [0.28, 0.64, 0.44, 0.82, 0.56];
        let body = '';
        pos.forEach((p, i) => {
            const x = 74 + i * 84, y0 = 68, y1 = 316, py = y1 - (y1 - y0) * p;
            body += `<line x1="${x}" y1="${y0}" x2="${x}" y2="${y1}" stroke="${C.border}" stroke-width="2"/>` +
                `<line x1="${x}" y1="${py}" x2="${x}" y2="${y1}" stroke="${i === 3 ? C.accentHover : C.accent}" stroke-width="2.4"/>` +
                `<rect x="${x - 11}" y="${py - 7}" width="22" height="14" fill="${i === 3 ? C.accent : C.surfaceStrong}" stroke="${C.accentHover}" stroke-width="1.2"/>` +
                `<line x1="${x - 16}" y1="${y0}" x2="${x + 16}" y2="${y0}" stroke="${C.textMuted}"/>` +
                `<line x1="${x - 16}" y1="${y1}" x2="${x + 16}" y2="${y1}" stroke="${C.textMuted}"/>`;
        });
        return wrapSvg(W, H, body);
    },

    hashChain: (W, H) => {
        const xs = [54, 144, 234, 324, 414], y = 196;
        let body = '';
        for (let i = 0; i < xs.length - 1; i++) body += arrow(xs[i] + 30, y, xs[i + 1] - 30, y, C.accentHover, 0.85);
        xs.forEach((x, i) => {
            body += `<rect x="${x - 28}" y="${y - 62}" width="56" height="124" fill="${i === 4 ? C.surfaceStrong : C.bgRaised}" stroke="${i === 4 ? C.accentHover : C.border}" stroke-width="1.5"/>`;
            for (let r = 0; r < 5; r++) body += `<rect x="${x - 18}" y="${y - 42 + r * 19}" width="${10 + ((i + r) % 3) * 8}" height="7" fill="${i === 4 && r === 0 ? C.accentHover : C.textMuted}" fill-opacity="0.65"/>`;
        });
        return wrapSvg(W, H, body);
    },

    interlock: (W, H) => {
        let stripes = '';
        for (let x = 152; x < 338; x += 16) stripes += `<line x1="${x}" y1="158" x2="${x + 26}" y2="234" stroke="${C.warning}" stroke-opacity="0.2" stroke-width="6"/>`;
        return wrapSvg(W, H, `
            ${stripes}
            <rect x="152" y="158" width="184" height="76" fill="none" stroke="${C.warning}" stroke-width="1.8"/>
            <circle cx="98" cy="196" r="50" fill="${C.bgRaised}" stroke="${C.accent}" stroke-width="2"/>
            <circle cx="98" cy="196" r="28" fill="none" stroke="${C.textMuted}" stroke-width="1.2" stroke-dasharray="3 3"/>
            ${nodeSquare(98, 196, 16, C.accent, C.accentHover, 1.2)}
            <circle cx="390" cy="196" r="50" fill="${C.bgRaised}" stroke="${C.accent}" stroke-width="2"/>
            <circle cx="390" cy="196" r="28" fill="none" stroke="${C.textMuted}" stroke-width="1.2" stroke-dasharray="3 3"/>
            ${nodeSquare(390, 196, 16, C.accent, C.accentHover, 1.2)}
            <line x1="148" y1="196" x2="152" y2="196" stroke="${C.accentHover}" stroke-width="2.5"/>
            <line x1="336" y1="196" x2="340" y2="196" stroke="${C.accentHover}" stroke-width="2.5"/>
            <rect x="212" y="276" width="64" height="26" fill="${C.accent}" fill-opacity="0.2" stroke="${C.accent}"/>
        `);
    },
};

// ---------------------------------------------------------------------------
// Banner specification table (mapped 1:1 to public paths in src/lib/seo.ts)
// ---------------------------------------------------------------------------
const bannerSpecs = [
    {
        file: publicBanners['/'].path,
        routeLabel: 'reluclub.com',
        eyebrow: 'RELU CLUB / 00',
        showHeroLogo: true,
        bannerTitle: 'AI, ML & DSA Student Club',
        subtitle: 'Refining Logic and Unleashing AI — student-led workshops, hackathons, and technical research at Amrita Amaravati.',
        leftSpecs: [['DOMAINS', 'AI · MACHINE LEARNING · DSA'], ['CAMPUS', 'AMRITA AMARAVATI']],
        figLabel: 'FIG. 00 // RELU ACTIVATION',
        figTag: 'f(x) = max(0, x)',
        diagram: 'relu',
        annotations: [
            { top: 18, left: 20, text: 'y = max(0, x)', color: C.textSec },
            { top: 112, right: 30, text: '(2.0, 2.0)', color: C.accentHover, pill: true },
            { bottom: 16, left: 20, text: 'x < 0 : y = 0', color: C.textMuted },
            { bottom: 16, right: 20, text: 'x > 0 : y = x', color: C.textSec },
        ],
        tileSpecs: [['PROBE STATE', 'x = 2.0  f(x) = 2.0'], ['REGIME', 'PIECEWISE LINEAR']],
    },
    {
        file: publicBanners['/about'].path,
        routeLabel: 'reluclub.com/about',
        eyebrow: 'ABOUT / 01',
        bannerTitle: 'Inside ReLU',
        subtitle: 'Meet the students, core committee and founders behind ReLU — learning machine learning and algorithms together.',
        leftSpecs: [['TEAM STRUCTURE', 'FOUNDERS · CORE · ACTIVATORS'], ['ORIGIN', 'AMARAVATI CAMPUS']],
        figLabel: 'FIG. 01 // ORGANIZATION GRAPH',
        figTag: 'TIER: 01 — 03',
        diagram: 'orgGraph',
        annotations: [
            { top: 14, left: 18, text: 'ROOT: FOUNDERS', color: C.textSec },
            { bottom: 14, left: 18, text: 'CORE NODES', color: C.accentHover },
            { bottom: 14, right: 18, text: 'ACTIVATORS', color: C.textMuted },
        ],
        tileSpecs: [['STRUCTURE', 'FOUNDERS · CORE · ACTIVATORS'], ['TENURE', 'ANNUAL CYCLE']],
    },
    {
        file: publicBanners['/events'].path,
        routeLabel: 'reluclub.com/events',
        eyebrow: 'EVENTS / 02',
        bannerTitle: 'Workshops, Hackathons & Events',
        subtitle: 'Explore upcoming and past ReLU sessions on artificial intelligence, machine learning, and algorithmic problem solving.',
        leftSpecs: [['FORMATS', 'WORKSHOPS · HACKATHONS · TALKS'], ['ACCESS', 'OPEN REGISTRATION']],
        figLabel: 'FIG. 02 // EVENT CADENCE',
        figTag: 'LIVE · ARCHIVE',
        diagram: 'cadence',
        annotations: [
            { top: 16, left: 18, text: 'TRACKS 01-04', color: C.textMuted },
            { top: 16, right: 18, text: 'T = NOW', color: C.accentHover },
            { bottom: 16, left: 18, text: 'ACTIVE SESSIONS', color: C.accentHover },
            { bottom: 16, right: 18, text: 'SCHEDULED', color: C.textMuted },
        ],
        tileSpecs: [['PIPELINE', 'RSVP · CHECK-IN · GALLERY'], ['CADENCE', 'SEMESTER SERIES']],
    },
    {
        file: publicBanners['/resources'].path,
        routeLabel: 'reluclub.com/resources',
        eyebrow: 'RESOURCES / 01',
        bannerTitle: 'AI/ML & DSA Learning Resources',
        subtitle: 'Curated study materials, algorithms references, and practical tooling guides selected by the ReLU community.',
        leftSpecs: [['CATEGORIES', 'AIML · DSA · GENERAL'], ['CURATION', 'STUDENT-VETTED']],
        figLabel: 'FIG. R1 // KNOWLEDGE GRAPH',
        figTag: 'AIML / DSA',
        diagram: 'knowledge',
        annotations: [
            { top: 16, left: 18, text: 'DOMAIN A: AI/ML', color: C.accentHover },
            { top: 16, right: 18, text: 'DOMAIN B: DSA', color: C.textSec },
            { bottom: 16, left: 18, text: 'BIPARTITE CONCEPT LINKS', color: C.textMuted },
        ],
        tileSpecs: [['INDEX', 'AIML · DSA · GENERAL'], ['SEARCH', 'FULL-TEXT CLIENT INDEX']],
    },
    {
        file: publicBanners['/alumni'].path,
        routeLabel: 'reluclub.com/alumni',
        eyebrow: 'ALUMNI / 04',
        bannerTitle: 'Alumni Network',
        subtitle: 'Connect with former ReLU members carrying machine learning and systems expertise into industry and research.',
        leftSpecs: [['NETWORK', 'VERIFIED GRADUATES'], ['GROUPING', 'BY GRADUATING BATCH']],
        figLabel: 'FIG. 04 // TRAJECTORY STREAMS',
        figTag: 'COHORT FLOW',
        diagram: 'divergence',
        annotations: [
            { top: 16, left: 18, text: 'ORIGIN: RELU CLUB', color: C.textSec },
            { bottom: 16, left: 18, text: 'COHORT DIVERGENCE', color: C.textMuted },
            { bottom: 16, right: 18, text: 'ALUMNI NODES', color: C.accentHover },
        ],
        tileSpecs: [['DIRECTORY', 'BATCHED ARCHIVE'], ['LINKS', 'LINKEDIN · SOCIALS']],
    },
    {
        file: publicBanners['/ex-core'].path,
        routeLabel: 'reluclub.com/ex-core',
        eyebrow: 'ARCHIVE / EX-CORE',
        bannerTitle: 'Former Core Teams & Activators',
        subtitle: 'Explore previous generations of ReLU leadership and Activators organized by their recorded tenures.',
        leftSpecs: [['RECORD', 'HISTORICAL TENURES'], ['ROLES', 'CORE · ACTIVATORS']],
        figLabel: 'FIG. E1 // TENURE STRATA',
        figTag: 'ROLE HISTORY',
        diagram: 'strata',
        annotations: [
            { top: 16, left: 18, text: 'TENURE INTERVALS', color: C.textSec },
            { bottom: 14, left: 18, text: 'ARCHIVED TENURES (EX-CORE RAIL)', color: C.accentHover },
        ],
        tileSpecs: [['PROJECTION', 'ROLE-HISTORY ORDERED'], ['STATUS', 'FORMER LEADERSHIP']],
    },
    {
        file: publicBanners['/contact'].path,
        routeLabel: 'reluclub.com/contact',
        eyebrow: 'CONTACT / 05',
        bannerTitle: 'Contact ReLU',
        subtitle: 'Reach the ReLU core team for collaborations, workshops, sponsorships, and campus technical initiatives.',
        leftSpecs: [['CHANNELS', 'EMAIL · FORM · SOCIALS'], ['RESPONSE', 'STUDENT CORE TEAM']],
        figLabel: 'FIG. 05 // SIGNAL HANDSHAKE',
        figTag: 'DUPLEX LINK',
        diagram: 'handshake',
        annotations: [
            { top: 16, left: 62, text: 'YOU', color: C.textSec },
            { top: 16, left: 226, text: 'SITE', color: C.accentHover },
            { top: 16, right: 44, text: 'CORE', color: C.textSec },
            { bottom: 16, left: 18, text: 'FULL-DUPLEX MESSAGE ROUTING', color: C.textMuted },
        ],
        tileSpecs: [['ENDPOINTS', 'CAMPUS · EMAIL · FORM'], ['PROTOCOL', 'REQUEST / RESPONSE']],
    },
    {
        file: publicBanners['/privacy'].path,
        routeLabel: 'reluclub.com/privacy',
        eyebrow: 'LEGAL / 01',
        bannerTitle: 'Privacy Policy',
        subtitle: 'How ReLU collects, protects, and handles student identity, academic, and participation data.',
        leftSpecs: [['SCOPE', 'DATA COLLECTION & RIGHTS'], ['SHARING', 'NO DATA SOLD']],
        figLabel: 'FIG. L1 // CONTAINMENT BOUNDARIES',
        figTag: '7 SECTIONS',
        diagram: 'boundary',
        annotations: [
            { top: 18, left: 22, text: 'PUBLIC ZONE', color: C.textMuted },
            { bottom: 18, left: 22, text: 'AUTHENTICATED', color: C.textSec },
            { bottom: 18, right: 22, text: 'RESTRICTED DATA', color: C.accentHover },
        ],
        tileSpecs: [['PRINCIPLE', 'LEAST DATA NECESSARY'], ['UPDATED', 'DECEMBER 2024']],
    },
    {
        file: publicBanners['/terms'].path,
        routeLabel: 'reluclub.com/terms',
        eyebrow: 'LEGAL / 02',
        bannerTitle: 'Terms of Service',
        subtitle: 'Platform usage rules, code of conduct, and participation responsibilities for the ReLU community.',
        leftSpecs: [['DOCUMENT', 'TERMS OF SERVICE'], ['SCOPE', 'STUDENT PLATFORM USE']],
        figLabel: 'FIG. L2 // PROTOCOL CONTRACT',
        figTag: '7 SECTIONS',
        diagram: 'contract',
        annotations: [
            { top: 14, left: 18, text: 'S0: ACCEPT', color: C.textSec },
            { top: 14, right: 18, text: 'S1: REGISTER', color: C.textSec },
            { bottom: 14, right: 18, text: 'S2: ATTEND', color: C.accentHover },
            { bottom: 14, left: 18, text: 'S3: ARCHIVE', color: C.textSec },
        ],
        tileSpecs: [['CONTRACT', 'CAMPUS COMMUNITY RULES'], ['UPDATED', 'DECEMBER 2024']],
    },
];

// App (private / dynamic) banners mapped from appPages
const appBannerConfigs = {
    '/events/[id]': {
        routeLabel: 'reluclub.com/events/[id]',
        eyebrow: 'EVENT DISPATCH / DETAIL',
        bannerTitle: 'Event Dispatch & Registration',
        subtitle: 'Detailed schedules, venue coordinates, live seat availability, and gallery records for every ReLU event.',
        leftSpecs: [['DETAIL VIEW', 'SCHEDULE · VENUE · RSVP'], ['COVER ASSETS', 'BUNDLED EVENT MEDIA']],
        figLabel: 'FIG. E2 // SCHEDULE MATRIX',
        figTag: 'UTC+05:30 IST',
        diagram: 'eventDetail',
        annotations: [
            { top: 16, left: 18, text: 'MONTH MATRIX // ACTIVE SLOT', color: C.textMuted },
            { bottom: 16, left: 18, text: 'VENUE COORDINATE LOCK', color: C.accentHover },
        ],
        tileSpecs: [['TIMEZONE', 'IST · UTC+05:30'], ['RSVP', 'CAPACITY-BOUND SEATS']],
    },
    '/forms': {
        routeLabel: 'reluclub.com/forms',
        eyebrow: 'FORMS / OPEN',
        bannerTitle: 'Forms & Registration',
        subtitle: 'Event sign-ups, feedback surveys, and structured club forms currently open for submission.',
        leftSpecs: [['VISIBILITY', 'PUBLISHED FORMS ONLY'], ['ACCESS', 'WINDOW-GATED']],
        figLabel: 'FIG. F1 // SCHEMA MATRIX',
        figTag: 'AVAILABILITY GRID',
        diagram: 'forms',
        annotations: [
            { top: 14, left: 18, text: 'FIELD SCHEMA MATRIX', color: C.textMuted },
            { bottom: 14, left: 18, text: 'HIGHLIGHTED: OPEN WINDOWS', color: C.accentHover },
        ],
        tileSpecs: [['WINDOWS', 'DRAFT · OPEN · CLOSED'], ['SUBMIT', 'ONE-PER-ACCOUNT MODE']],
    },
    '/forms/[id]': {
        routeLabel: 'reluclub.com/forms/[id]',
        eyebrow: 'FORM / RESPONSE',
        bannerTitle: 'Form Submission',
        subtitle: 'Validated question-by-question input with schema checks, submission limits, and response confirmation.',
        leftSpecs: [['VALIDATION', 'SERVER + CLIENT SCHEMA'], ['RECEIPT', 'REQUEST-ID DEDUPE']],
        figLabel: 'FIG. F2 // SUBMISSION PIPELINE',
        figTag: 'TX COMMIT',
        diagram: 'submission',
        annotations: [
            { top: 16, left: 18, text: 'STAGES: SCHEMA / VALIDATE / DEDUPE / WRITE', color: C.textMuted },
            { bottom: 16, left: 18, text: 'DETERMINISTIC REQUEST TOKEN', color: C.accentHover },
        ],
        tileSpecs: [['INTEGRITY', 'IDEMPOTENT SUBMISSION'], ['GUARDS', 'ZOD + FIRESTORE RULES']],
    },
    '/profile': {
        routeLabel: 'reluclub.com/profile',
        eyebrow: 'ACCOUNT / PROFILE',
        bannerTitle: 'My Profile',
        subtitle: 'Your student profile, academic section details, and personal participation settings.',
        leftSpecs: [['ACCESS', 'STUDENT AUTHENTICATED'], ['VISIBILITY', 'PRIVATE TO ACCOUNT']],
        figLabel: 'FIG. P1 // IDENTITY LATTICE',
        figTag: 'STUDENT UID',
        diagram: 'profile',
        annotations: [
            { bottom: 16, left: 36, text: 'DETERMINISTIC ID', color: C.accentHover },
            { bottom: 16, right: 36, text: 'PROFILE COMPLETENESS', color: C.textMuted },
        ],
        tileSpecs: [['DATA', 'ROLL NO · SECTION · BATCH'], ['AUTH', 'SESSION VERIFIED']],
    },
    '/auth': {
        routeLabel: 'reluclub.com/auth',
        eyebrow: 'AUTH / PORTAL',
        bannerTitle: 'ReLU Account Portal',
        subtitle: 'Unified authentication gateway for student accounts and verified ReLU workspace credentials.',
        leftSpecs: [['PROVIDER', 'EMAIL + PASSWORD'], ['ROBOTS', 'NOINDEX · NOFOLLOW']],
        figLabel: 'FIG. A0 // KEY EXCHANGE',
        figTag: 'TLS SESSION',
        diagram: 'auth',
        annotations: [
            { top: 14, left: 18, text: 'CLIENT A', color: C.textSec },
            { top: 14, right: 18, text: 'AUTH B', color: C.textSec },
            { bottom: 14, left: 18, text: 'SHARED SESSION CHANNEL', color: C.accentHover },
        ],
        tileSpecs: [['CHANNEL', 'TLS 1.3 · CSRF GUARDED'], ['SESSION', 'HTTPONLY COOKIE']],
    },
    '/auth/login': {
        routeLabel: 'reluclub.com/auth/login',
        eyebrow: 'AUTH / 01 SIGN-IN',
        bannerTitle: 'Sign In',
        subtitle: 'Sign in to your ReLU student account to manage registrations, submit forms, and update your profile.',
        leftSpecs: [['CREDENTIALS', 'EMAIL + PASSWORD'], ['RATE LIMIT', 'LOCKOUT PROTECTED']],
        figLabel: 'FIG. A1 // CHALLENGE RESPONSE',
        figTag: 'TOKEN MINT',
        diagram: 'login',
        annotations: [
            { bottom: 16, left: 18, text: 'CREDENTIAL HASH > CHALLENGE > SESSION', color: C.textMuted },
        ],
        tileSpecs: [['THROTTLE', 'BRUTE-FORCE LIMIT'], ['RETURN', 'SAFE REDIRECT']],
    },
    '/auth/signup': {
        routeLabel: 'reluclub.com/auth/signup',
        eyebrow: 'AUTH / 02 SIGN-UP',
        bannerTitle: 'Create Student Account',
        subtitle: 'Register with your Amrita student email to unlock workshop registrations and club resources.',
        leftSpecs: [['ELIGIBILITY', 'AMRITA STUDENT EMAIL'], ['STEPS', 'REGISTER · VERIFY · ENTER']],
        figLabel: 'FIG. A2 // ONBOARDING RAMP',
        figTag: '3 STEPS',
        diagram: 'signup',
        annotations: [
            { top: 16, left: 18, text: '01 EMAIL  02 VERIFY  03 ACTIVE', color: C.textSec },
            { bottom: 16, left: 18, text: 'ASCENDING VERIFICATION LADDER', color: C.accentHover },
        ],
        tileSpecs: [['DOMAIN', '@AV.STUDENTS.AMRITA.EDU'], ['VERIFICATION', 'REQUIRED FOR ACCESS']],
    },
    '/auth/verify-email': {
        routeLabel: 'reluclub.com/auth/verify-email',
        eyebrow: 'AUTH / VERIFY',
        bannerTitle: 'Verify Your Email',
        subtitle: 'Confirm your inbox address to activate full ReLU membership and event registration privileges.',
        leftSpecs: [['ACTION', 'EMAIL CONFIRMATION'], ['NEXT', 'UNLOCK REGISTRATION']],
        figLabel: 'FIG. A3 // DISPATCH PULSE',
        figTag: 'OOB CODE',
        diagram: 'verify',
        annotations: [
            { bottom: 16, left: 18, text: 'OUT-OF-BAND VERIFICATION CODE', color: C.textSec },
            { top: 16, right: 18, text: 'VERIFIED', color: C.success },
        ],
        tileSpecs: [['METHOD', 'FIREBASE EMAIL LINK'], ['STATE', 'PENDING CONFIRMATION']],
    },
    '/auth/request': {
        routeLabel: 'reluclub.com/auth/request',
        eyebrow: 'AUTH / ADMIN REQ',
        bannerTitle: 'Request Admin Access',
        subtitle: 'Request administrator privileges for the ReLU workspace; requires explicit CTO approval.',
        leftSpecs: [['WORKFLOW', 'REQUEST > APPROVAL'], ['PRIVILEGE', 'SEPARATE ADMIN ACCOUNT']],
        figLabel: 'FIG. A4 // ESCALATION LADDER',
        figTag: 'APPROVAL GATE',
        diagram: 'request',
        indicator: C.warning,
        annotations: [
            { top: 16, left: 18, text: 'TIERS: STUDENT / PENDING / ADMIN / CTO', color: C.textMuted },
            { bottom: 16, left: 18, text: 'CTO APPROVAL GATE ACTIVE', color: C.warning },
        ],
        tileSpecs: [['AUTHORITY', 'CTO APPROVAL ONLY'], ['ISOLATION', 'DEDICATED STAFF LOGIN']],
    },
    '/404': {
        routeLabel: 'reluclub.com/404',
        eyebrow: 'STATUS / 404',
        indicator: C.warning,
        bannerTitle: '404 — Page Not Found',
        subtitle: 'The requested route could not be resolved on the ReLU platform. Return to the index to navigate active pages.',
        leftSpecs: [['HTTP STATUS', '404 NOT FOUND'], ['AUTOMATON', 'CONWAY B3/S23']],
        figLabel: 'FIG. 404 // CELLULAR LATTICE',
        figTag: 'GEN 0000',
        diagram: 'notFound',
        annotations: [
            { top: 14, left: 16, text: 'RULE: B3/S23', color: C.textSec, pill: true },
            { bottom: 14, right: 16, text: 'SEED: 404 GLYPH', color: C.accentHover, pill: true },
        ],
        tileSpecs: [['SIMULATION', 'CELLULAR AUTOMATON'], ['FALLBACK', 'RETURN TO /']],
    },
};

// Human-tuned metadata tile specs for all 30 admin workspaces
const adminTileConfig = {
    '/': { diagram: 'adminDash', figLabel: 'FIG. W0 // WORKSPACE TELEMETRY', figTag: 'LIVE AGGREGATE', left: [['SUBSYSTEMS', 'EVENTS · FORMS · PEOPLE'], ['REFRESH', 'REAL-TIME SNAPSHOTS']], annotations: [{ top: 16, left: 18, text: 'REGISTRATION VELOCITY (7D)', color: C.textSec }], tiles: [['TELEMETRY', 'ROLLING WINDOWS'], ['AUTHZ', 'PERMISSION SCOPED']], short: 'Admin Dashboard' },
    '/onboarding': { diagram: 'onboard', figLabel: 'FIG. W1 // ONBOARDING PIPELINE', figTag: 'STEP 3 / 4', left: [['STEPS', 'PROFILE · ROLE · CARD'], ['OUTPUT', 'PUBLIC TEAM CARD']], annotations: [{ bottom: 16, left: 18, text: 'PROFILE PROJECTION > DIRECTORY CARD', color: C.accentHover }], tiles: [['STAGE', 'CORE ONBOARDING'], ['WRITE', 'VALIDATED FIELDS']], short: 'Staff Onboarding' },
    '/profile': { diagram: 'idCard', figLabel: 'FIG. W2 // IDENTITY CARD SCHEMA', figTag: '4:5 PORTRAIT', left: [['PORTRAIT', 'GRAYSCALE 4:5 CROP'], ['FIELDS', 'ROLE · SOCIALS · BIO']], annotations: [{ bottom: 16, left: 56, text: 'ASPECT 4:5', color: C.textMuted }, { bottom: 16, right: 48, text: 'PUBLIC PROJECTION', color: C.accentHover }], tiles: [['RATIO', '4:5 PORTRAIT'], ['PHOTOS', 'DIRECTORY PHOTO KEY']], short: 'Staff Profile' },
    '/events': { diagram: 'adminEvents', figLabel: 'FIG. EV1 // EVENT BOARD', figTag: 'CRUD CONTROL', left: [['OPERATIONS', 'PUBLISH · EDIT · ARCHIVE'], ['STATES', 'UPCOMING · ONGOING · PAST']], annotations: [{ top: 14, left: 18, text: 'PUBLICATION TIMELINES', color: C.textSec }], tiles: [['CRUD', 'SERVER-AUTHZ WRITES'], ['INDEX', 'FIRESTORE QUERIES']], short: 'Events Manager' },
    '/events/new': { diagram: 'authoring', figLabel: 'FIG. EV2 // AUTHORING WIREFRAME', figTag: 'DRAFT FORM', left: [['FIELDS', 'TITLE · DATE · VENUE · CAP'], ['MEDIA', 'COVER IMAGE PIPELINE']], annotations: [{ bottom: 16, left: 18, text: 'SCHEMA-VALIDATED EVENT DOCUMENT', color: C.textMuted }], tiles: [['SCHEMA', 'EVENT VALIDATION ZOD'], ['DEFAULT', 'DRAFT PUBLICATION']], short: 'Create Event' },
    '/events/lifecycle': { diagram: 'lifecycle', figLabel: 'FIG. EV3 // LIFECYCLE STATES', figTag: '5 STATES', left: [['TRANSITIONS', 'DRAFT > SCHEDULED > LIVE'], ['ARCHIVE', 'RETENTION GUARDED']], annotations: [{ bottom: 16, left: 18, text: 'RETURN PATH: ARCHIVE RETENTION', color: C.textMuted }], tiles: [['NODES', '5 WORKFLOW STATES'], ['TIMERS', 'CRON PUBLISH GATE']], short: 'Event Lifecycle' },
    '/events/registrations': { diagram: 'rollup', figLabel: 'FIG. EV4 // CROSS-EVENT ROLLUP', figTag: 'EXPORT CSV', left: [['SOURCES', 'ALL EVENT REGISTRATIONS'], ['EXPORTS', 'CSV · EXCEL · PDF']], annotations: [{ bottom: 16, left: 18, text: 'AGGREGATION SPINE > EXPORT BUNDLE', color: C.accentHover }], tiles: [['JOIN', 'UID + EVENT ID'], ['FORMAT', 'TABULAR EXPORTS']], short: 'All Event Registrations' },
    '/events/[id]': { diagram: 'coverFrame', figLabel: 'FIG. EV5 // COVER COMPOSITION', figTag: 'RATIO 16:9', left: [['CANVAS', '16:9 COVER SAFE AREA'], ['LIMITS', 'CAPACITY & SCHEDULE']], annotations: [{ bottom: 16, left: 18, text: 'RULE-OF-THIRDS TYPE SAFE ZONE', color: C.accentHover }], tiles: [['CROP', '16:9 CONTAIN RULE'], ['WRITE', 'WORKFLOW VERSIONED']], short: 'Edit Event' },
    '/events/[id]/registrations': { diagram: 'rosterBars', figLabel: 'FIG. EV6 // CAPACITY METER', figTag: '72% CAP', left: [['ROSTER', 'SEATS · TEAMS · QUEUE'], ['LIMIT', 'CAPACITY ENFORCED']], annotations: [{ top: 14, left: 18, text: 'THRESHOLD LINE: EVENT SEAT LIMIT', color: C.warning }], tiles: [['GUARD', 'TRANSACTIONAL COUNT'], ['QUEUE', 'PENDING APPROVALS']], short: 'Event Roster' },
    '/events/[id]/attendance': { diagram: 'checkin', figLabel: 'FIG. EV7 // CHECK-IN LATTICE', figTag: 'SCAN VERIFY', left: [['CHECK-IN', 'CODE / QR VERIFICATION'], ['LEDGER', 'IMMUTABLE ENTRIES']], annotations: [{ bottom: 16, left: 40, text: 'ALIGNMENT FINDER MATRIX', color: C.accentHover }, { bottom: 16, right: 30, text: 'PRESENT', color: C.success }], tiles: [['VERIFY', 'STUDENT + EVENT PAIR'], ['STORE', 'SERVER TIMESTAMP']], short: 'Event Attendance' },
    '/events/[id]/feedback': { diagram: 'ratings', figLabel: 'FIG. EV8 // RATING DISTRIBUTION', figTag: '1 — 5 SCALE', left: [['SCALE', '5-POINT LIKERT SCORES'], ['PRIVACY', 'MODERATED TEXT']], annotations: [{ top: 14, left: 18, text: 'DASHED: MEAN SCORE', color: C.textSec }], tiles: [['METRIC', 'MEAN + HISTOGRAM'], ['BINNING', 'INTEGER BUCKETS']], short: 'Event Feedback' },
    '/forms': { diagram: 'forms', figLabel: 'FIG. FM1 // FORM INDEX GRID', figTag: 'PUBLISH CTRL', left: [['STATES', 'DRAFT · PUBLISHED · CLOSED'], ['SCHEDULE', 'OPENS AT / CLOSES AT']], annotations: [{ bottom: 16, left: 18, text: 'FORM AVAILABILITY CELLS', color: C.accentHover }], tiles: [['PUBLISH', 'LIVE RULE PROPAGATION'], ['LIMITS', 'FORM_LIMITS CONSTANTS']], short: 'Forms Manager' },
    '/forms/new': { diagram: 'authoring', figLabel: 'FIG. FM2 // SCHEMA BUILDER', figTag: 'FIELD TYPES', left: [['FIELDS', 'TEXT · SELECT · STUDENT'], ['LOGIC', 'RESTRICTED FIELDS']], annotations: [{ bottom: 16, left: 18, text: 'TYPED QUESTION SCHEMA EDITOR', color: C.textMuted }], tiles: [['TYPES', 'FORMS.FORMATS'], ['DEFAULT', 'NEW DRAFT FORM']], short: 'Create Form' },
    '/forms/[id]/edit': { diagram: 'authoring', figLabel: 'FIG. FM3 // REVISION EDITOR', figTag: 'VERSION++', left: [['VERSIONING', 'OCC VERSION CHECKS'], ['ACCESS', 'PRIVATE FIELD SPLIT']], annotations: [{ bottom: 16, left: 18, text: 'OPTIMISTIC CONCURRENCY REVISION', color: C.accentHover }], tiles: [['SPLIT', 'PUBLIC VS PRIVATE DOCS'], ['EDIT', 'SUBMISSION EDIT RULE']], short: 'Edit Form' },
    '/forms/registrations': { diagram: 'tableRows', figLabel: 'FIG. FM4 // RESPONSE LEDGER', figTag: 'TABULAR', left: [['ROWS', 'SUBMISSIONS + ANSWERS'], ['PII', 'PROTECTED AT REST']], annotations: [{ top: 16, left: 18, text: 'COLUMN-ALIGNED RESPONSE TABLE', color: C.textSec }], tiles: [['QUERY', 'PAGINATED FIRESTORE'], ['EXPORT', 'ADMIN-ONLY CSV/XLSX']], short: 'Form Submissions' },
    '/messages': { diagram: 'inbox', figLabel: 'FIG. M1 // TRIAGE BOARD', figTag: 'UNSOLVED', left: [['LANES', 'OPEN · ACTIVE · SOLVED'], ['SLA', 'CAMPUS INQUIRIES']], annotations: [{ bottom: 16, left: 18, text: 'KANBAN MESSAGE TRIAGE FLOW', color: C.textMuted }], tiles: [['WORKFLOW', 'MESSAGE_WORKFLOW LIB'], ['NOTIFY', 'BADGE COUNT SYNC']], short: 'Inbox Messages' },
    '/students': { diagram: 'tableRows', figLabel: 'FIG. P2 // STUDENT DIRECTORY', figTag: 'VERIFIED UID', left: [['RECORDS', 'ROLL NO · CLASS · SECTION'], ['STATUS', 'ACTIVE / PENDING']], annotations: [{ top: 16, left: 18, text: 'STUDENT PROJECTION ROWS', color: C.textSec }], tiles: [['PRIVACY', 'ADMIN-SCOPE SELECT'], ['BATCH', 'GRADUATION YEAR']], short: 'Student Directory' },
    '/team': { diagram: 'orgChart', figLabel: 'FIG. T1 // ROLE HIERARCHY', figTag: 'RANK SORTED', left: [['HIERARCHY', 'CTO · CORE · ACTIVATORS'], ['ROLES', 'CUSTOM CLUB_ROLES']], annotations: [{ bottom: 16, left: 18, text: 'DETERMINISTIC RANK + TENURE SORT', color: C.accentHover }], tiles: [['ORDER', 'ROLES.ORDERING TESTED'], ['GRANTS', 'PERMISSION MATRIX']], short: 'Team Members' },
    '/invitations': { diagram: 'invites', figLabel: 'FIG. T2 // APPROVAL JUNCTION', figTag: 'CTO GATE', left: [['REQUESTS', 'PENDING STAFF SIGNUPS'], ['DECISION', 'APPROVE OR HOLD']], annotations: [{ top: 16, left: 18, text: 'PENDING QUEUE', color: C.textMuted }], tiles: [['GATE', 'CTO-ONLY MUTATION'], ['OUTPUT', 'APPROVED STAFF ROLE']], short: 'Staff Invitations' },
    '/alumni': { diagram: 'batchBlocks', figLabel: 'FIG. A1 // BATCH STACKS', figTag: 'BY YEAR', left: [['COHORTS', 'GROUPED BY BATCH'], ['FIELDS', 'DEGREE · COMPANY · LINK']], annotations: [{ bottom: 16, left: 18, text: 'ANNUAL COHORT DISTRIBUTION', color: C.accentHover }], tiles: [['INDEX', 'BATCH YEAR GROUPING'], ['ORDER', 'CHRONOLOGICAL']], short: 'Alumni Manager' },
    '/ex-core': { diagram: 'tenure', figLabel: 'FIG. X1 // TENURE GANTT', figTag: 'HISTORY', left: [['TENURE', 'ROLE HISTORY INTERVALS'], ['BADGE', 'EX_CORE_AT TIMESTAMP']], annotations: [{ top: 14, left: 18, text: 'SEGMENTED COMMITTEE TENURES', color: C.textSec }], tiles: [['FALLBACK', 'LEGACY BATCH FIELDS'], ['TYPE', 'CORE VS ACTIVATOR']], short: 'Ex-Core Manager' },
    '/ex-core/settings': { diagram: 'idCard', figLabel: 'FIG. X2 // EX-CORE CARD', figTag: 'BIO + LINKS', left: [['SCOPE', 'SELF-SERVICE ONLY'], ['FIELDS', 'BIO · PHOTO · SOCIALS']], annotations: [{ bottom: 16, left: 56, text: 'SELF-EDITABLE FIELDS', color: C.accentHover }], tiles: [['AUTHZ', 'OWNER OR CTO WRITE'], ['PUBLIC', 'EX-CORE PAGE DISPLAY']], short: 'Ex-Core Settings' },
    '/resources': { diagram: 'catalog', figLabel: 'FIG. R2 // CATALOG GRID', figTag: '3 CATEGORIES', left: [['TAXONOMY', 'AIML · DSA · GENERAL'], ['LINKS', 'CURATED EXTERNAL URLS']], annotations: [{ bottom: 16, left: 18, text: 'RESOURCE CATEGORY TILES', color: C.textMuted }], tiles: [['CHECK', 'SAFE URL PROTOCOLS'], ['PUBLISH', 'IMMEDIATE READ']], short: 'Resources Manager' },
    '/gallery': { diagram: 'mosaic', figLabel: 'FIG. G1 // GALLERY ARCHIVE', figTag: 'MEDIA SETS', left: [['MEDIA', 'PHOTOS + TRANSCODED VIDEO'], ['STORAGE', 'B2 OBJECT STORAGE']], annotations: [{ bottom: 16, left: 18, text: 'EVENT PHOTO CONTACT SHEET', color: C.textMuted }], tiles: [['DELIVERY', 'PREBUILT WEBP VARIANTS'], ['AUTH', 'SIGNED GALLERY MEDIA']], short: 'Gallery Manager' },
    '/gallery/[eventId]': { diagram: 'mosaic', figLabel: 'FIG. G2 // ALBUM SEQUENCING', figTag: 'UPLOAD Q', left: [['PIPELINE', 'QUEUE > UPLOAD > COMMIT'], ['FORMAT', 'WEBP / H.264 FASTSTART']], annotations: [{ bottom: 16, left: 18, text: 'ORDERED ALBUM ASSET TILES', color: C.accentHover }], tiles: [['QUEUE', 'RESUMABLE UPLOADS'], ['SNAP', 'VIDEO POSTER FRAMES']], short: 'Event Gallery Album' },
    '/image-stash': { diagram: 'pyramid', figLabel: 'FIG. IS // RESPONSIVE PYRAMID', figTag: 'MULTI-SIZE', left: [['VARIANTS', '1200 · 768 · 480 · 192W'], ['HASH', 'CONTENT-ADDRESSED NAMES']], annotations: [{ bottom: 16, left: 18, text: 'NESTED RESPONSIVE WIDTH BUDGETS', color: C.accentHover }], tiles: [['MANIFEST', 'BUNDLED_IMAGES.JSON'], ['FORMAT', 'LOSSY WEBP Q84']], short: 'Image Stash' },
    '/settings': { diagram: 'sliders', figLabel: 'FIG. S1 // PARAMETRIC CALIBRATION', figTag: 'CONFIG DOC', left: [['PARAMS', 'SECTIONS · BIRTHDAYS'], ['ROLES', 'SETTINGS.MANAGE ONLY']], annotations: [{ bottom: 16, left: 18, text: 'CALIBRATED WORKSPACE PARAMETERS', color: C.accentHover }], tiles: [['STORE', 'FIRESTORE SETTINGS'], ['GUARD', 'CTO / SETTINGS MANAGE']], short: 'Workspace Settings' },
    '/logs': { diagram: 'hashChain', figLabel: 'FIG. LG // APPEND-ONLY LOG', figTag: 'AUDIT TRAIL', left: [['LEDGER', 'IMMUTABLE ACTION ENTRIES'], ['FIELDS', 'ACTOR · ACTION · TARGET']], annotations: [{ bottom: 16, left: 18, text: 'SEQUENTIAL AUDIT LINKAGE', color: C.textMuted }], tiles: [['WRITE', 'SERVER ADMIN SDK'], ['RETENTION', 'READ-ONLY LEDGER']], short: 'Activity Log' },
    '/admins': { diagram: 'orgChart', figLabel: 'FIG. SA // PERMISSION TREE', figTag: 'RBAC MATRIX', left: [['SCOPES', 'CTO · ADMIN · FORMER'], ['GRANTS', 'GRANULAR PERMISSIONS']], annotations: [{ bottom: 16, left: 18, text: 'PERMISSION GRAPH BY ROLE SCOPE', color: C.accentHover }], tiles: [['REVOCATION', 'TRANSACTIONAL REVOKE'], ['STALE', 'SESSION REVALIDATION']], short: 'Manage Admins' },
    '/doomsday': { diagram: 'interlock', figLabel: 'FIG. D0 // SAFETY INTERLOCK', figTag: 'HIGH RISK', indicator: C.warning, left: [['GUARD', 'DUAL-CONFIRM + REAUTH'], ['SCOPE', 'IRREVERSIBLE ACTIONS']], annotations: [{ top: 16, left: 18, text: 'RESTRICTED HAZARD ZONE', color: C.warning }, { bottom: 16, left: 18, text: 'SAFE STATE: INTERLOCK ENGAGED', color: C.accentHover }], tiles: [['AUTH', 'RECENT MFA SESSION'], ['ARMING', 'TWO-KEY INTERLOCK']], short: 'Doomsday Controls' },
};

// Build complete canonical list of banners to generate
function collectSpecs() {
    const specs = [...bannerSpecs];
    for (const [key, cfg] of Object.entries(appBannerConfigs)) {
        const spec = appPages[key];
        specs.push({ file: spec.banner, leftSpecs: cfg.leftSpecs, tileSpecs: cfg.tileSpecs, ...cfg });
    }
    for (const [key, meta] of Object.entries(adminPages)) {
        const t = adminTileConfig[key];
        specs.push({
            file: meta.banner,
            routeLabel: 'reluclub.com · admin workspace',
            eyebrow: `WORKSPACE${key === '/' ? ' / INDEX' : ` / ${key.replace(/^\//, '').replace(/\//g, ' / ').toUpperCase()}`}`,
            bannerTitle: t.short,
            subtitle: meta.description,
            leftSpecs: t.left,
            figLabel: t.figLabel,
            figTag: t.figTag,
            diagram: t.diagram,
            indicator: t.indicator || C.accent,
            annotations: t.annotations,
            tileSpecs: t.tiles,
            adminBadge: true,
        });
    }
    // Validate that every banner path declared in src/lib/seo.ts has a spec
    const expected = new Set([
        ...Object.values(publicBanners).map(b => b.path),
        ...Object.values(appPages).map(p => p.banner),
        ...Object.values(adminPages).map(p => p.banner),
    ]);
    const produced = new Set(specs.map(s => s.file));
    const missing = [...expected].filter(p => !produced.has(p));
    if (missing.length) throw new Error(`Missing banner specs for: ${missing.join(', ')}`);
    return specs;
}

// ---------------------------------------------------------------------------
// Banner element composition (DESIGN.md tokens, 0px radius, mono metadata)
// ---------------------------------------------------------------------------
function cornerTicks() {
    const styleBase = { position: 'absolute', width: '9px', height: '9px', backgroundColor: C.bg, border: `1.5px solid ${C.accent}` };
    return [
        h('div', { ...styleBase, top: '-5px', left: '-5px' }),
        h('div', { ...styleBase, top: '-5px', right: '-5px' }),
        h('div', { ...styleBase, bottom: '-5px', left: '-5px' }),
        h('div', { ...styleBase, bottom: '-5px', right: '-5px' }),
    ];
}

function buildTree(cfg, assets, W = 487, H = 399) {
    const indicator = cfg.indicator || C.accent;
    const diagData = assets.diagrams[cfg.diagram];
    const logo = cfg.showHeroLogo ? assets.heroLogo : assets.wordmark;
    const titleSize = cfg.showHeroLogo ? 42 : cfg.bannerTitle.length > 27 ? 46 : cfg.bannerTitle.length > 20 ? 49 : 53;

    return h('div', {
        width: `${OG_IMAGE_SIZE.width}px`, height: `${OG_IMAGE_SIZE.height}px`, display: 'flex',
        backgroundColor: C.bg, padding: '36px', fontFamily: 'Geist',
    }, [
        h('div', {
            width: '1128px', height: '558px', display: 'flex', flexDirection: 'column',
            border: `1px solid ${C.border}`, position: 'relative', backgroundColor: C.bg,
        }, [
            // Masthead strip
            h('div', {
                height: '50px', width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                padding: '0 24px', borderBottom: `1px solid ${C.border}`, backgroundColor: '#0e1017',
            }, [
                h('div', { display: 'flex', alignItems: 'center', gap: '14px' }, [
                    h('div', { width: '8px', height: '8px', backgroundColor: indicator }),
                    h('img', { width: '58px', height: '15px' }, undefined, { src: assets.wordmark }),
                    h('div', { width: '1px', height: '14px', backgroundColor: C.border }),
                    h('div', { fontFamily: MONO, fontSize: '10.5px', fontWeight: 500, letterSpacing: '0.13em', color: C.textMuted }, 'AMRITA VISHWA VIDYAPEETHAM · AMARAVATI'),
                ]),
                h('div', { fontFamily: MONO, fontSize: '11px', fontWeight: 500, letterSpacing: '0.04em', color: C.textSec }, cfg.routeLabel),
            ]),

            // Split body
            h('div', { flex: 1, width: '100%', display: 'flex', flexDirection: 'row' }, [
                // Left editorial column
                h('div', {
                    width: '638px', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
                    borderRight: `1px solid ${C.border}`, position: 'relative', overflow: 'hidden',
                }, [
                    h('img', { position: 'absolute', left: '0px', top: '0px', width: '638px', height: '439px' }, undefined, { src: assets.dither }),
                    h('div', {
                        flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
                        padding: '34px 42px 28px', position: 'relative',
                    }, [
                        h('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between' }, [
                            h('div', { display: 'flex', alignItems: 'center', gap: '12px' }, [
                                h('div', { width: '18px', height: '2px', backgroundColor: indicator }),
                                h('div', { fontFamily: MONO, fontSize: '11.5px', fontWeight: 500, letterSpacing: '0.16em', color: C.accentHover }, cfg.eyebrow),
                            ]),
                            ...(cfg.adminBadge ? [
                                h('div', {
                                    fontFamily: MONO, fontSize: '9.5px', fontWeight: 500, letterSpacing: '0.12em',
                                    color: C.textMuted, border: `1px solid ${C.border}`, padding: '3px 7px',
                                }, 'INTERNAL · NOINDEX'),
                            ] : []),
                        ]),
                        h('div', { display: 'flex', flexDirection: 'column', gap: '16px' }, [
                            ...(cfg.showHeroLogo ? [h('img', { width: '206px', height: '52px', marginBottom: '2px' }, undefined, { src: logo })] : []),
                            h('div', { fontSize: `${titleSize}px`, fontWeight: 600, lineHeight: 1.08, letterSpacing: '-0.028em', color: C.text }, cfg.bannerTitle),
                            h('div', { fontSize: '17px', fontWeight: 400, lineHeight: 1.5, color: C.textSec, maxWidth: '530px' }, cfg.subtitle),
                        ]),
                    ]),
                    // Left spec strip
                    h('div', {
                        height: '66px', width: '100%', display: 'flex', flexDirection: 'row', borderTop: `1px solid ${C.border}`, backgroundColor: '#0d0f16', position: 'relative',
                    }, cfg.leftSpecs.map(([k, v], idx) => h('div', {
                        flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: '5px',
                        padding: '0 24px', borderLeft: idx > 0 ? `1px solid ${C.border}` : 'none',
                    }, [
                        h('div', { fontFamily: MONO, fontSize: '10px', fontWeight: 500, letterSpacing: '0.14em', color: C.textMuted }, k),
                        h('div', { fontFamily: MONO, fontSize: '12px', fontWeight: 500, letterSpacing: '0.03em', color: idx === 0 ? C.text : C.textSec }, v),
                    ]))),
                ]),

                // Right metadata tile
                h('div', { flex: 1, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', backgroundColor: '#10141d' }, [
                    h('div', {
                        height: '40px', width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                        padding: '0 20px', borderBottom: `1px solid ${C.border}`, backgroundColor: C.surface,
                    }, [
                        h('div', { fontFamily: MONO, fontSize: '10px', fontWeight: 500, letterSpacing: '0.11em', color: C.textSec }, cfg.figLabel),
                        h('div', { fontFamily: MONO, fontSize: '10px', fontWeight: 500, letterSpacing: '0.06em', color: C.accentHover }, cfg.figTag),
                    ]),
                    h('div', { width: `${W}px`, height: `${H}px`, display: 'flex', position: 'relative', overflow: 'hidden', backgroundColor: C.stage }, [
                        h('img', { width: `${W}px`, height: `${H}px` }, undefined, { src: diagData }),
                        ...(cfg.annotations || []).map(a => h('div', {
                            position: 'absolute',
                            ...(a.top != null ? { top: `${a.top}px` } : {}),
                            ...(a.bottom != null ? { bottom: `${a.bottom}px` } : {}),
                            ...(a.left != null ? { left: `${a.left}px` } : {}),
                            ...(a.right != null ? { right: `${a.right}px` } : {}),
                            fontFamily: MONO,
                            fontSize: '10.5px',
                            fontWeight: 500,
                            letterSpacing: '0.05em',
                            color: a.color || C.textMuted,
                            backgroundColor: a.pill ? 'rgba(12, 15, 22, 0.86)' : 'transparent',
                            padding: a.pill ? '3px 7px' : '0',
                            border: a.pill ? `1px solid ${C.border}` : 'none',
                        }, a.text)),
                    ]),
                    h('div', {
                        height: '66px', width: '100%', display: 'flex', flexDirection: 'row', borderTop: `1px solid ${C.border}`, backgroundColor: C.bgRaised,
                    }, cfg.tileSpecs.map(([k, v], idx) => h('div', {
                        flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: '5px',
                        padding: '0 20px', borderLeft: idx > 0 ? `1px solid ${C.border}` : 'none',
                    }, [
                        h('div', { fontFamily: MONO, fontSize: '10px', fontWeight: 500, letterSpacing: '0.14em', color: C.textMuted }, k),
                        h('div', { fontFamily: MONO, fontSize: '11.5px', fontWeight: 500, letterSpacing: '0.02em', color: idx === 0 ? C.accentHover : C.text }, v),
                    ]))),
                ]),
            ]),
            ...cornerTicks(),
        ]),
    ]);
}

// ---------------------------------------------------------------------------
// Render & save
// ---------------------------------------------------------------------------
async function main() {
    fs.mkdirSync(ogDir, { recursive: true });
    const fonts = await loadFonts();

    const wordmarkBuf = await sharp(path.join(publicDir, 'images', 'light_text_logo.png')).trim().png().toBuffer();
    const heroLogoBuf = await sharp(path.join(publicDir, 'images', 'hero-logo.png')).trim().png().toBuffer();
    const ditherBuf = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="638" height="439" viewBox="0 0 638 439">${ditherDots({ width: 638, height: 439, step: 7, seed: 5, blobs: [{ x: 0.86, y: 0.84, rx: 0.24, ry: 0.28, w: 1.05 }, { x: 0.66, y: 0.94, rx: 0.16, ry: 0.16, w: 0.82 }] })}</svg>`)).png().toBuffer();

    const assets = {
        wordmark: `data:image/png;base64,${wordmarkBuf.toString('base64')}`,
        heroLogo: `data:image/png;base64,${heroLogoBuf.toString('base64')}`,
        dither: `data:image/png;base64,${ditherBuf.toString('base64')}`,
        diagrams: {},
    };

    // Pre-render supersampled diagram stages once (shared across routes where applicable)
    const W = 487, H = 399;
    for (const [key, fn] of Object.entries(diagrams)) {
        const png = await sharp(Buffer.from(fn(W, H))).resize(W, H, { kernel: 'lanczos3' }).png().toBuffer();
        assets.diagrams[key] = `data:image/png;base64,${png.toString('base64')}`;
    }

    const specs = collectSpecs();
    for (const cfg of specs) {
        const outPath = path.join(publicDir, cfg.file.replace(/^\//, ''));
        fs.mkdirSync(path.dirname(outPath), { recursive: true });
        const tree = buildTree(cfg, assets, W, H);
        const res = new ImageResponse(tree, { width: OG_IMAGE_SIZE.width, height: OG_IMAGE_SIZE.height, fonts });
        const raw = Buffer.from(await res.arrayBuffer());
        await sharp(raw).flatten({ background: C.bg }).png({ compressionLevel: 9, adaptiveFiltering: true }).toFile(outPath);
        console.log(`Saved ${cfg.file}`);
    }
    console.log(`\nGenerated ${specs.length} metadata banners (${OG_IMAGE_SIZE.width}x${OG_IMAGE_SIZE.height}).`);
}

main().catch(err => {
    console.error(err);
    process.exit(1);
});
