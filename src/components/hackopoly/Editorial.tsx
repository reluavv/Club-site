import { ArrowUpRight, Coins, Flag, Gauge, Layers3, Swords } from 'lucide-react';
import Link from 'next/link';
import type { Stage } from '@/lib/hackopoly/model';
import './hackopoly.css';

const tiles = [Flag, Layers3, Coins, Swords, Gauge, Flag, Coins, Layers3, Swords, Gauge, Coins, Flag];
export function BoardArt() {
    return <div className="hk-board" aria-hidden="true">
        {tiles.map((Icon, i) => <span className="hk-square" key={i}><Icon size={20} strokeWidth={1.5} /></span>)}
        <div className="hk-board-center"><span className="hk-kicker">RELU / EVENT SYSTEM</span><strong>GO.</strong><span className="hk-kicker">Build to win</span></div>
    </div>;
}
const steps: { label: string; stages: Stage[]; verb: string }[] = [
    { label: 'Setup', stages: ['setup', 'released'], verb: 'Pick your domain' },
    { label: 'Market', stages: ['interest', 'interest_closed', 'purchase'], verb: 'Buy a statement' },
    { label: 'Development', stages: ['development'], verb: 'Build your solution' },
    { label: 'Monopoly Night', stages: ['monopoly_night'], verb: 'Battle for points' },
    { label: 'Results', stages: ['frozen', 'completed'], verb: 'Final evaluation' },
];
export function StageTrack({ stage }: { stage?: Stage | null }) {
    return <ol className="hk-track" aria-label="Hackopoly event stages">
        {steps.map(({ label, stages, verb }, i) => <li key={label} aria-current={stage && stages.includes(stage) ? 'step' : undefined}>
            <span className="hk-kicker">0{i + 1}</span><strong>{label}</strong><span className="hk-meta">{verb}</span>
        </li>)}
    </ol>;
}
export function HackLink({ href, children, primary = false }: { href: string; children: React.ReactNode; primary?: boolean }) {
    return <Link className="hk-button" data-primary={primary || undefined} href={href}>{children}<ArrowUpRight aria-hidden="true" size={16} /></Link>;
}
