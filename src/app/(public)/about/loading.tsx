import { Block } from "@/components/ui/Skeleton";

export default function Loading() {
    return (
        <div className="mx-auto min-h-[70vh] w-[min(1280px,92%)] pb-16 pt-32 md:pt-36" role="status" aria-live="polite" aria-busy="true" aria-label="Loading team">
            <span className="sr-only">Loading…</span>
            <div className="max-w-3xl space-y-4">
                <Block className="h-3 w-20" />
                <Block className="h-14 w-[min(24rem,100%)]" />
                <Block className="h-5 w-[min(36rem,100%)]" />
                <Block className="h-5 w-[min(28rem,90%)]" />
            </div>

            <div className="mt-14">
                <Block className="h-8 w-40 mb-8" />
                <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {Array.from({ length: 8 }).map((_, i) => (
                        <div key={i} className="border border-white/10 bg-white/[0.03] p-5">
                            <Block className="mx-auto aspect-square w-full max-w-[14rem]" />
                            <Block className="mx-auto mt-5 h-5 w-36" />
                            <Block className="mx-auto mt-2 h-3 w-24" />
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
