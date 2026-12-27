import { Block } from "@/components/ui/Skeleton";

export default function Loading() {
    return (
        <div className="landing" role="status" aria-live="polite" aria-busy="true" aria-label="Loading home page">
            <span className="sr-only">Loading…</span>
            <section className="masthead relative" aria-hidden="true">
                <div className="intro">
                    <Block className="h-20 w-[min(26rem,85vw)]" />
                    <Block className="mt-7 h-12 w-[min(24rem,90vw)]" />
                    <Block className="mt-3 h-12 w-[min(18rem,70vw)]" />
                    <div className="mt-6 space-y-2 max-w-[55ch]">
                        <Block className="h-4 w-full" />
                        <Block className="h-4 w-full" />
                        <Block className="h-4 w-4/5" />
                    </div>
                    <div className="mt-7 flex gap-3">
                        <Block className="h-[46px] w-40" />
                        <Block className="h-[46px] w-36" />
                    </div>
                </div>
                <div className="activation !p-4">
                    <Block className="aspect-[520/350] w-full !rounded-none" />
                    <div className="mt-4 flex items-center justify-between gap-4 border-t border-[var(--color-border)] pt-4">
                        <Block className="h-4 w-20" />
                        <Block className="h-4 w-40" />
                        <Block className="h-4 w-20" />
                    </div>
                </div>
            </section>

            <div className="club-feed home-events pt-9">
                <Block className="h-3 w-28" />
                <div className="mt-4 flex items-end justify-between gap-4">
                    <Block className="h-10 w-[min(24rem,80vw)]" />
                    <Block className="h-4 w-52 max-w-[40vw]" />
                </div>
                <div className="mt-8 border-t border-[var(--color-border)]">
                    {[1, 2, 3].map((i) => (
                        <div key={i} className="grid gap-4 border-b border-[var(--color-border)] py-6 md:grid-cols-[10rem_minmax(0,1fr)_14rem_auto] md:items-start">
                            <div className="space-y-2"><Block className="h-3 w-8" /><Block className="h-3 w-20" /></div>
                            <Block className="h-8 w-[min(28rem,100%)]" />
                            <div className="space-y-2"><Block className="h-3 w-24" /><Block className="h-3 w-20" /></div>
                            <Block className="h-9 w-9" />
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
