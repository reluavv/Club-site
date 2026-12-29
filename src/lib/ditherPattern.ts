// Deterministic organic Bayer-dithered dot patches as compact SVG dot paths.

export interface DitherBlob {
    /** Center and radii in normalized [0..1] coordinates of the viewBox. */
    x: number;
    y: number;
    rx: number;
    ry: number;
    /** Rotation in radians. */
    rot?: number;
    weight?: number;
}

export interface OrganicDitherOptions {
    width: number;
    height: number;
    step?: number;
    seed?: number;
    blobs: DitherBlob[];
}

const BAYER_4X4 = [
    0, 8, 2, 10,
    12, 4, 14, 6,
    3, 11, 1, 9,
    15, 7, 13, 5,
];

export function organicDitherPaths({ width, height, step = 6, seed = 1, blobs }: OrganicDitherOptions) {
    const prepared = blobs.map(b => {
        const angle = b.rot ?? 0;
        return {
            cx: b.x * width,
            cy: b.y * height,
            invRx2: 1 / (b.rx * width) ** 2,
            invRy2: 1 / (b.ry * height) ** 2,
            cos: Math.cos(angle),
            sin: Math.sin(angle),
            weight: b.weight ?? 1,
        };
    });

    let core = "";
    let soft = "";
    let count = 0;

    const rows = Math.ceil(height / step);
    const cols = Math.ceil(width / step);
    for (let r = 0; r < rows; r++) {
        const y = r * step + step / 2;
        if (y > height) break;
        const bayerRow = (r & 3) * 4;
        for (let c = 0; c < cols; c++) {
            const x = c * step + step / 2;
            if (x > width) break;

            // Gentle domain warp gives blobs organic, non-elliptical edges.
            const wx = x + step * 1.8 * Math.sin(y * 0.024 + seed) + step * 0.9 * Math.sin((x + y) * 0.041 - seed);
            const wy = y + step * 1.5 * Math.cos(x * 0.02 + seed * 1.7) + step * 0.8 * Math.sin((x - y) * 0.037 + seed);

            let value = 0;
            for (const b of prepared) {
                const dx = wx - b.cx;
                const dy = wy - b.cy;
                const u = dx * b.cos + dy * b.sin;
                const v = -dx * b.sin + dy * b.cos;
                value += b.weight * Math.exp(-(u * u * b.invRx2 + v * v * b.invRy2));
            }

            const threshold = (BAYER_4X4[bayerRow + (c & 3)] + 0.5) / 16;
            if (value <= threshold) continue;
            const seg = `M${x} ${y}h.1`;
            if (value - threshold > 0.2) core += seg;
            else soft += seg;
            count++;
        }
    }

    return { core, soft, count };
}
