import { Block } from "@/components/ui/Skeleton";

export default function Loading() {
    return (
        <div className="mx-auto min-h-[70vh] w-[min(1280px,92%)] pb-16 pt-32 md:pt-36" role="status" aria-live="polite" aria-busy="true" aria-label="Loading events">
            <span className="sr-only">Loading…</span>
            <div className="space-y-4 max-w-3xl">
                <Block className="h-3 w-24" />
                <Block className="h-14 w-[min(30rem,100%)]" />
                <Block className="h-5 w-[min(36rem,100%)]" />
            </div>

            <div className="mt-10 flex flex-wrap items-center gap-3 border-b border-[var(--color-border)] pb-5">
                <Block className="h-10 w-40" />
                <Block className="h-10 w-28" />
                <Block className="h-10 w-28" />
                <Block className="ml-auto h-10 w-64 max-w-full" />
            </div>

            <div className="mt-8 grid gap-6 md:grid-cols-2 xl:grid-cols-3">
                {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="border border-white/10 bg-white/[0.03] overflow-hidden">
                        <Block className="aspect-[16/10] w-full !rounded-none" />
                        <div className="p-5 space-y-3">
                            <Block className="h-5 w-3/4" />
                            <Block className="h-4 w-full" />
                            <Block className="h-4 w-5/6" />
                            <div className="flex items-center justify-between pt-2">
                                <Block className="h-3 w-28" />
                                <Block className="h-3 w-16" />
                            </div>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}
