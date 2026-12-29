'use client';

import { HackLink } from './Editorial';
import { useEffect, useState } from 'react';
import type { Banner } from '@/lib/hackopoly/logic';

const labels: Record<Banner['state'], [string, string]> = {
    open: ['Hackopoly registrations are OPEN!', 'Register your team'],
    upcoming: ['Hackopoly registration opens soon', ''],
    closed: ['Hackopoly registration is closed', 'Team dashboard'],
    full: ['Hackopoly registration is full', 'Team dashboard'],
    live: ['Hackopoly is live', 'Team dashboard'],
    paused: ['Hackopoly is paused', 'Team dashboard'],
    check: ['Hackopoly registration', 'Check registration status'],
};
const format = (when: number, zone: string) => new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: zone }).format(when);

export default function HomeBanner() {
    const [banner, setBanner] = useState<Banner | null>(null);
    useEffect(() => {
        let pending: AbortController | undefined;
        let timeout: ReturnType<typeof setTimeout> | undefined;
        function stop() { clearTimeout(timeout); pending?.abort(); }
        async function refresh() {
            stop();
            if (document.hidden) return;
            const controller = new AbortController();
            pending = controller;
            try {
                const response = await fetch('/api/hackopoly/banner', { cache: 'no-store', signal: controller.signal });
                const next: Banner | null = response.ok ? await response.json() : null;
                if (controller.signal.aborted) return;
                setBanner(next);
                const boundary = next?.state === 'upcoming' ? next.opensAt : next?.state === 'open' ? next.deadline : null;
                if (boundary && boundary > Date.now()) timeout = setTimeout(refresh, Math.min(2_147_483_647, boundary - Date.now() + 250));
            } catch { if (!controller.signal.aborted) setBanner(null); }
        }
        void refresh();
        document.addEventListener('visibilitychange', refresh);
        window.addEventListener('pageshow', refresh);
        return () => { stop(); document.removeEventListener('visibilitychange', refresh); window.removeEventListener('pageshow', refresh); };
    }, []);
    if (!banner) return null;
    const [heading, action] = labels[banner.state];
    return <section aria-labelledby="hackopoly-home-title" className="hk hk-banner">
        <div className="hk-frame">
            <div>
                <p className="hk-kicker">ReLU / Hackopoly · {banner.name}</p>
                <h2 id="hackopoly-home-title" className="mt-2 font-semibold">{heading}</h2>
                <p className="hk-muted mt-3">{[banner.startsAt && format(banner.startsAt, banner.timezone), banner.venue].filter(Boolean).join(' · ')}</p>
                {banner.state === 'open' && banner.deadline && <p>Register by <time dateTime={new Date(banner.deadline).toISOString()}>{format(banner.deadline, banner.timezone)}</time></p>}
                {banner.state === 'upcoming' && banner.opensAt && <p>Opens <time dateTime={new Date(banner.opensAt).toISOString()}>{format(banner.opensAt, banner.timezone)}</time></p>}
            </div>
            <div className="hk-actions">
                {banner.action && <HackLink href={banner.action} primary>{action}</HackLink>}
                <HackLink href={banner.learn}>Learn more</HackLink>
            </div>
        </div>
    </section>;
}
