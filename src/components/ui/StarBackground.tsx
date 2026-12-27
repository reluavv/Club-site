"use client";

import { useEffect, useRef } from "react";

// Original 50-star distribution, seeded so server and client agree on first paint.
function constellation() {
    let seed = 1977;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    return Array.from({ length: 50 }, (_, id) => ({
        id,
        size: ["small", "medium", "large"][id % 3],
        style: {
            // Preserve the original overscan positions without an oversized layout box.
            top: `${random() * 108 - 4}%`, left: `${random() * 104 - 2}%`,
            animationDuration: `${2 + random() * 3}s`, animationDelay: `${random() * 2}s`,
        },
    }));
}
const stars = constellation();

export default function StarBackground() {
    const sky = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const layer = sky.current!;
        const enabled = matchMedia("(pointer:fine) and (prefers-reduced-motion:no-preference)");
        let frame = 0;
        let x = 0, y = 0;
        function move(event: PointerEvent) {
            if (event.pointerType !== "mouse") return;
            x = event.clientX; y = event.clientY;
            if (frame) return;
            frame = requestAnimationFrame(() => {
                frame = 0;
                layer.style.setProperty("--dx", `${(x / innerWidth - .5) * 32}px`);
                layer.style.setProperty("--dy", `${(y / innerHeight - .5) * 24}px`);
            });
        }
        function configure() {
            window.removeEventListener("pointermove", move);
            if (enabled.matches) window.addEventListener("pointermove", move, { passive: true });
        }
        let scrollFrame = 0;
        const reduced = matchMedia("(prefers-reduced-motion: reduce)");
        function driftOnScroll() {
            if (scrollFrame || reduced.matches) return;
            scrollFrame = requestAnimationFrame(() => {
                scrollFrame = 0;
                const scrollMax = document.documentElement.scrollHeight - innerHeight;
                const progress = Math.max(0, Math.min(1, scrollY / Math.max(scrollMax, 1)));
                layer.style.setProperty("--drift-y", `${-4 * progress}vh`);
            });
        }
        window.addEventListener("scroll", driftOnScroll, { passive: true });
        configure();
        enabled.addEventListener("change", configure);
        return () => {
            cancelAnimationFrame(frame);
            cancelAnimationFrame(scrollFrame);
            window.removeEventListener("scroll", driftOnScroll);
            enabled.removeEventListener("change", configure);
            window.removeEventListener("pointermove", move);
        };
    }, []);
    return (
        <div ref={sky} className="stars" aria-hidden="true">
            {[0, 1].map(depth => (
                <div key={depth} className="sky-plane">
                    {stars.filter(star => Number(star.size === "large") === depth).map(star => (
                        <div key={star.id} className={`star ${star.size}`} style={star.style} />
                    ))}
                </div>
            ))}
            <div className="shooting-star" style={{ top: "20%", left: "30%" }} />
            <div className="shooting-star" style={{ top: "60%", left: "70%", animationDelay: "2s" }} />
        </div>
    );
}
