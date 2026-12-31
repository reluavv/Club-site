/**
 * Shared camera and moon placement for the full-screen Saturn hero shader and
 * its baked square fallback PNGs. Center offsets and moon positions are constant
 * per orientation in max-dimension UV space so a square image with
 * object-fit: cover and object-position: center aligns 1:1 with the live canvas
 * at any viewport size of that orientation (no swap shift, no double image).
 */

type Vec3 = [number, number, number];

const WIDE = {
    centerUv: [0.41, 0.01] as [number, number], // Optical center -> Saturn center near right screen edge
    focal: 1.5,
    distance: 6.8,
};

const NARROW = {
    centerUv: [0.017, 0.31] as [number, number], // Portrait sky slightly higher so tagline clears rings
    focal: 1.5,
    distance: 18.5,
};

// Two tiny moons: targets in UV space (at t=0 basis) and orbital radius from Saturn.
const MOONS_WIDE = [
    { uv: [-0.05, 0.17], orbit: 3.0, r: 0.068, phase: 0.0 }, // Tiny cratered moon upper-left of rings
    { uv: [0.34, -0.17], orbit: 3.4, r: 0.05, phase: 2.1 }, // Very small moon lower-right
];

const MOONS_NARROW = [
    { uv: [-0.11, 0.3], orbit: 2.8, r: 0.075, phase: 0.0 },
    { uv: [0.12, 0.17], orbit: 3.2, r: 0.055, phase: 2.1 },
];

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
];
const norm = (a: Vec3): Vec3 => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
};

function baseMoonPositions(narrow: boolean): [number, number, number][] {
    const view = narrow ? NARROW : WIDE;
    const elev = 0.36;
    const D = view.distance;
    const camPos: Vec3 = [0, Math.sin(elev) * D, -Math.cos(elev) * D];
    const fwd = norm([-camPos[0], -camPos[1], -camPos[2]]);
    const right0 = norm(cross(fwd, [0, 1, 0]));
    const up0 = cross(right0, fwd);
    const cr = Math.cos(-0.3);
    const sr = Math.sin(-0.3);
    const rightR: Vec3 = [
        right0[0] * cr + up0[0] * sr,
        right0[1] * cr + up0[1] * sr,
        right0[2] * cr + up0[2] * sr,
    ];
    const upR: Vec3 = [
        up0[0] * cr - right0[0] * sr,
        up0[1] * cr - right0[1] * sr,
        up0[2] * cr - right0[2] * sr,
    ];
    const specs = narrow ? MOONS_NARROW : MOONS_WIDE;
    return specs.map((m) => {
        const [uvx, uvy] = m.uv;
        const rd = norm([
            fwd[0] * view.focal + rightR[0] * (uvx - view.centerUv[0]) + upR[0] * (uvy - view.centerUv[1]),
            fwd[1] * view.focal + rightR[1] * (uvx - view.centerUv[0]) + upR[1] * (uvy - view.centerUv[1]),
            fwd[2] * view.focal + rightR[2] * (uvx - view.centerUv[0]) + upR[2] * (uvy - view.centerUv[1]),
        ]);
        const b = dot(camPos, rd);
        const c = D * D - m.orbit * m.orbit;
        const disc = Math.max(0, b * b - c);
        const root = Math.sqrt(disc);
        let t = -b - root;
        if (t <= 0) t = -b + root;
        return [camPos[0] + rd[0] * t, camPos[1] + rd[1] * t, camPos[2] + rd[2] * t];
    });
}

const BASE_MOONS_WIDE = baseMoonPositions(false);
const BASE_MOONS_NARROW = baseMoonPositions(true);

export function getSaturnUniforms(aspect: number, width: number, height: number, time: number): Float32Array {
    const narrow = aspect < 1;
    const view = narrow ? NARROW : WIDE;
    const roll = -0.3 + 0.025 * Math.sin(time * 0.05);
    const elev = 0.36 + 0.015 * Math.sin(time * 0.04);
    const yaw = 0.04 * Math.sin(time * 0.03);
    const D = view.distance;
    const camX = Math.sin(yaw) * Math.cos(elev) * D;
    const camY = Math.sin(elev) * D;
    const camZ = -Math.cos(elev) * Math.cos(yaw) * D;

    const base = narrow ? BASE_MOONS_NARROW : BASE_MOONS_WIDE;
    const specs = narrow ? MOONS_NARROW : MOONS_WIDE;
    const moons = base.map((p, i) => {
        // Bobbing starts at exactly 0 at time = 0 so t=0 matches the baked PNG 1:1.
        const bob = 0.04 * Math.sin(time * 0.08 + specs[i].phase) - 0.04 * Math.sin(specs[i].phase);
        return [p[0] + bob * 0.4, p[1] + bob, p[2], specs[i].r];
    });

    return new Float32Array([
        width, height, time, view.focal,
        view.centerUv[0], view.centerUv[1], roll, 0,
        camX, camY, camZ, 0,
        moons[0][0], moons[0][1], moons[0][2], moons[0][3],
        moons[1][0], moons[1][1], moons[1][2], moons[1][3],
    ]);
}
