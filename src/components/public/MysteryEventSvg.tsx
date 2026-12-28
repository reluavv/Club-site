export default function MysteryEventSvg() {
    return (
        <svg
            className="mystery-event-svg"
            viewBox="0 0 360 240"
            aria-hidden="true"
            focusable="false"
            xmlns="http://www.w3.org/2000/svg"
        >
            <defs>
                <linearGradient id="relu-mystery-bg" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stopColor="#121722" />
                    <stop offset="1" stopColor="#08090d" />
                </linearGradient>
                <pattern id="relu-mystery-scan" width="4" height="4" patternUnits="userSpaceOnUse">
                    <rect width="4" height="1" fill="#ffffff" opacity="0.04" />
                </pattern>
                <clipPath id="relu-mystery-band-a">
                    <rect x="0" y="88" width="360" height="16" />
                </clipPath>
                <clipPath id="relu-mystery-band-b">
                    <rect x="0" y="152" width="360" height="12" />
                </clipPath>
            </defs>

            <rect width="360" height="240" fill="url(#relu-mystery-bg)" />
            <rect width="360" height="240" fill="url(#relu-mystery-scan)" />

            {/* Subtle corner reticles */}
            <g stroke="#384257" strokeWidth="1" fill="none" opacity="0.7">
                <path d="M16 28V16h12M332 16h12v12M344 212v12h-12M28 224H16v-12" />
            </g>

            {/* Chromatic split: red and cyan screen-blend to white where aligned */}
            <g className="mystery-stack">
                <text className="mystery-text mystery-red" x="180" y="162" textAnchor="middle">???</text>
                <text className="mystery-text mystery-cyan" x="180" y="162" textAnchor="middle">???</text>
            </g>
            <text className="mystery-text mystery-core" x="180" y="162" textAnchor="middle">???</text>

            {/* Displaced horizontal slices during glitch bursts */}
            <g clipPath="url(#relu-mystery-band-a)">
                <g className="mystery-slice mystery-slice-a">
                    <rect className="mystery-tear" x="0" y="88" width="360" height="16" />
                    <text className="mystery-text mystery-red" x="180" y="162" textAnchor="middle">???</text>
                    <text className="mystery-text mystery-cyan" x="180" y="162" textAnchor="middle">???</text>
                    <text className="mystery-text mystery-core" x="180" y="162" textAnchor="middle">???</text>
                </g>
            </g>
            <g clipPath="url(#relu-mystery-band-b)">
                <g className="mystery-slice mystery-slice-b">
                    <rect className="mystery-tear" x="0" y="152" width="360" height="12" />
                    <text className="mystery-text mystery-red" x="180" y="162" textAnchor="middle">???</text>
                    <text className="mystery-text mystery-cyan" x="180" y="162" textAnchor="middle">???</text>
                    <text className="mystery-text mystery-core" x="180" y="162" textAnchor="middle">???</text>
                </g>
            </g>

            <rect className="mystery-bar mystery-bar-a" x="48" y="58" width="120" height="2" fill="#00e5ff" />
            <rect className="mystery-bar mystery-bar-b" x="196" y="188" width="112" height="2" fill="#ff2340" />
        </svg>
    );
}
