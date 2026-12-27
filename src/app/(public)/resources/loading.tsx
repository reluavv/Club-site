import { Block } from "@/components/ui/Skeleton";

export default function Loading() {
    return (
        <div className="min-h-screen pt-32 md:pt-36 pb-20 relative z-[1]" role="status" aria-live="polite" aria-busy="true" aria-label="Loading resources">
            <span className="sr-only">Loading…</span>
            <div className="text-center mb-8 px-4">
                <Block className="mx-auto h-14 w-[min(28rem,90vw)]" />
                <Block className="mx-auto mt-5 h-5 w-[min(36rem,90vw)]" />
            </div>

            <div className="mx-auto mb-10 flex max-w-xl justify-center gap-2 px-4">
                <Block className="h-10 w-28" />
                <Block className="h-10 w-28" />
                <Block className="h-10 w-28" />
            </div>

            <div className="max-w-[1400px] mx-auto px-4 sm:px-6">
                <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {Array.from({ length: 8 }).map((_, i) => (
                        <div key={i} className="border border-white/10 bg-white/[0.03] overflow-hidden">
                            <Block className="aspect-[4/3] w-full !rounded-none" />
                            <div className="p-4 space-y-3">
                                <Block className="h-5 w-3/4" />
                                <Block className="h-4 w-full" />
                                <Block className="h-4 w-2/3" />
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
