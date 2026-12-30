// Run on the existing service host during the event, separately from Next.js.
// The server authenticates this worker and re-reads deadlines in each transaction.
import { setTimeout as delay } from 'node:timers/promises';

const origin = new URL(process.env.HACKOPOLY_SCHEDULER_ORIGIN ?? 'http://127.0.0.1:3000');
const loopback = origin.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname);
if ((!loopback && origin.protocol !== 'https:') || origin.href !== `${origin.origin}/`) throw new Error('Supply a bare HTTPS or loopback HTTP origin.');
const secret = process.env.HACKOPOLY_SCHEDULER_SECRET;
if (!secret || secret.length < 32) throw new Error('HACKOPOLY_SCHEDULER_SECRET must be provided via the service environment.');
const stop = new AbortController();
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => stop.abort());
let failures = 0;
while (!stop.signal.aborted) {
    try {
        const response = await fetch(new URL('/api/cron/hackopoly-auction', origin), {
            method: 'POST', redirect: 'error', headers: { Authorization: `Bearer ${secret}` },
            signal: AbortSignal.any([stop.signal, AbortSignal.timeout(4000)]),
        });
        if (response.status === 401 || response.status === 403) throw new Error('auth');
        if (!response.ok) throw new Error('unavailable');
        const result = await response.json();
        if (result.settled) console.info(`Hackopoly recovered or settled ${result.settled} domain(s).`);
        failures = 0;
    } catch (error) {
        if (stop.signal.aborted) break;
        if (error instanceof Error && error.message === 'auth') throw new Error('Auction scheduler credentials rejected.');
        if (++failures === 1 || failures % 10 === 0) console.warn(`Hackopoly scheduler endpoint unavailable (${failures} consecutive attempts).`);
    }
    await delay(1000, undefined, { signal: stop.signal }).catch(() => {});
}
