"use client";

import { useEffect, useRef, useState } from 'react';

// Share the SVG geometry across slider updates; only the probe and labels change.
const surface = (<>
    <defs>
        <pattern id="grid" width="42" height="42" x="8" y="8" patternUnits="userSpaceOnUse"><path d="M42 0H0V42" stroke="var(--color-border)" strokeOpacity=".7"/></pattern>
        <path id="ramp" d="M50 260H260L470 50"/>
    </defs>
    <rect x="8" y="8" width="504" height="336" fill="url(#grid)"/>
    <path d="M8 260H512 M260 8V344" stroke="var(--color-text-muted)" strokeOpacity=".55" strokeDasharray="2 5"/>
    <g stroke="var(--color-accent)" className="fan">
        {Array.from({length:25}, (_,i) => <use key={i} href="#ramp" transform={`translate(${(i-12)*4} ${(i-12)*5})`} opacity={.06 + .2*(1-Math.abs(i-12)/12)}/>)}
    </g>
    <use href="#ramp" stroke="var(--color-accent)" strokeWidth="5" opacity=".2"/>
    <g strokeWidth="3">
        <use href="#ramp" className="channel channel-red" stroke="var(--color-danger)"/>
        <use href="#ramp" className="channel channel-cyan" stroke="var(--color-info)"/>
    </g>
    <use href="#ramp" stroke="var(--color-text)" strokeWidth="2.5"/>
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
        glitchTimer.current = window.setTimeout(() => setGlitching(false), 180);
    };
    const output = Math.max(0, input);
    return <figure ref={figure} className="activation" aria-label="Explore the ReLU function" data-glitching={glitching ? "true" : undefined}>
        <svg viewBox="0 0 520 350" aria-hidden="true" fill="none">
            {surface}
            <g className="probe" style={{transform:`translate(${260+input*42}px, ${260-output*42}px)`}}>
                <circle r="21" fill="var(--color-accent)" opacity=".14"/><circle r="11" stroke="var(--color-accent-hover)"/><circle r="5" fill="var(--color-text)"/>
                <g className="channel channel-red" stroke="var(--color-danger)" strokeWidth="1.5">
                    <circle r="11"/><circle r="5" fill="var(--color-danger)" stroke="none"/>
                </g>
                <g className="channel channel-cyan" stroke="var(--color-info)" strokeWidth="1.5">
                    <circle r="11"/><circle r="5" fill="var(--color-info)" stroke="none"/>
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
