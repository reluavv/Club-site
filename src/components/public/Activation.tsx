"use client";

import { useEffect, useRef, useState } from 'react';

const SLICE_BANDS = [
    { id: "relu-band-a", className: "ramp-slice ramp-slice-a", y: 46, height: 38 },
    { id: "relu-band-b", className: "ramp-slice ramp-slice-b", y: 118, height: 34 },
    { id: "relu-band-c", className: "ramp-slice ramp-slice-c", y: 204, height: 38 },
];

// Share the SVG geometry across slider updates; only the probe and labels change.
const surface = (<>
    <defs>
        <pattern id="grid" width="42" height="42" x="8" y="8" patternUnits="userSpaceOnUse"><path d="M42 0H0V42" stroke="var(--color-border)" strokeOpacity=".7"/></pattern>
        <path id="ramp" d="M50 260H260L470 50" fill="none"/>
        {SLICE_BANDS.map(band => (
            <clipPath key={band.id} id={band.id}><rect x="0" y={band.y} width="520" height={band.height}/></clipPath>
        ))}
    </defs>
    <rect x="8" y="8" width="504" height="336" fill="url(#grid)"/>
    <path d="M8 260H512 M260 8V344" stroke="var(--color-text-muted)" strokeOpacity=".55" strokeDasharray="2 5"/>
    <g stroke="var(--color-accent)" className="fan">
        {Array.from({length:25}, (_,i) => <use key={i} href="#ramp" transform={`translate(${(i-12)*4} ${(i-12)*5})`} opacity={.06 + .2*(1-Math.abs(i-12)/12)}/>)}
    </g>
    <use href="#ramp" stroke="var(--color-accent)" strokeWidth="5" opacity=".2"/>
    {/* Theme coral/periwinkle channels with a small idle fringe and the crisp core on top. */}
    <g fill="none" strokeWidth="5" strokeLinejoin="round">
        <g className="channel-boost channel-boost-red">
            <use href="#ramp" className="channel channel-red" stroke="var(--color-danger)"/>
        </g>
        <g className="channel-boost channel-boost-cyan">
            <use href="#ramp" className="channel channel-cyan" stroke="var(--color-accent-hover)"/>
        </g>
    </g>
    <use href="#ramp" stroke="var(--color-text)" strokeWidth="2.5"/>
    {/* Horizontal signal-tear slices active during slider input. */}
    {SLICE_BANDS.map(band => (
        <g key={band.id} clipPath={`url(#${band.id})`}>
            <g className={band.className} aria-hidden="true">
                <use href="#ramp" stroke="var(--color-danger)" strokeWidth="4.5" opacity=".9" transform="translate(-5 -1)"/>
                <use href="#ramp" stroke="var(--color-accent-hover)" strokeWidth="4.5" opacity=".9" transform="translate(5 1)"/>
                <use href="#ramp" stroke="var(--color-text)" strokeWidth="3"/>
            </g>
        </g>
    ))}
</>);

// A movable point on the actual piecewise-linear ReLU function.
export default function Activation() {
    const [input, setInput] = useState(2);
    const [glitching, setGlitching] = useState(false);
    const figure = useRef<HTMLElement>(null);
    const glitchTimer = useRef<number>(0);
    useEffect(() => {
        if (!('IntersectionObserver' in window)) return;
        const node = figure.current!;
        const view = new IntersectionObserver(([entry]) => node.toggleAttribute('data-visible', entry.isIntersecting));
        view.observe(node);
        return () => view.disconnect();
    }, []);
    useEffect(() => () => window.clearTimeout(glitchTimer.current), []);
    const updateInput = (value: number) => {
        setInput(value);
        setGlitching(true);
        window.clearTimeout(glitchTimer.current);
        glitchTimer.current = window.setTimeout(() => setGlitching(false), 340);
    };
    const output = Math.max(0, input);
    return <figure ref={figure} className="activation" aria-label="Explore the ReLU function" data-glitching={glitching ? "true" : undefined}>
        <svg viewBox="0 0 520 350" aria-hidden="true" fill="none">
            {surface}
            <g className="probe" style={{transform:`translate(${260+input*42}px, ${260-output*42}px)`}}>
                <circle r="21" fill="var(--color-accent)" opacity=".14"/><circle r="11" stroke="var(--color-accent-hover)"/><circle r="5" fill="var(--color-text)"/>
                <g className="channel-boost channel-boost-red">
                    <g className="channel channel-red" stroke="var(--color-danger)" strokeWidth="2">
                        <circle r="11" fill="none"/><circle r="5" fill="var(--color-danger)" stroke="none"/>
                    </g>
                </g>
                <g className="channel-boost channel-boost-cyan">
                    <g className="channel channel-cyan" stroke="var(--color-accent-hover)" strokeWidth="2">
                        <circle r="11" fill="none"/><circle r="5" fill="var(--color-accent-hover)" stroke="none"/>
                    </g>
                </g>
            </g>
            <text x="39" y="58" fill="var(--color-text-secondary)" fontSize="17" fontFamily="var(--font-geist-mono), ui-monospace, monospace">f(x) = max(0, x)</text>
        </svg>
        <figcaption><label htmlFor="signal-input">x = {input.toFixed(1)}</label>
            <input id="signal-input" aria-label="ReLU input" type="range" min="-5" max="5" step="0.1" value={input} onChange={e=>updateInput(e.currentTarget.valueAsNumber)}/>
            <output htmlFor="signal-input">f(x) = {output.toFixed(1)}</output>
        </figcaption>
    </figure>;
}
