import { Block } from "@/components/ui/Skeleton";

export default function Loading() {
    return (
        <div className="mx-auto min-h-[70vh] w-[min(800px,92%)] pb-16 pt-32 md:pt-36" role="status" aria-live="polite" aria-busy="true" aria-label="Loading profile">
            <span className="sr-only">Loading…</span>
            <div className="border border-white/10 bg-white/[0.03] p-6 sm:p-8">
                <div className="flex items-center gap-5">
                    <Block className="h-20 w-20 shrink-0 !rounded-full" />
                    <div className="space-y-3">
                        <Block className="h-7 w-48" />
                        <Block className="h-4 w-64 max-w-full" />
                    </div>
                </div>
                <div className="mt-8 grid gap-5 sm:grid-cols-2">
                    {Array.from({ length: 6 }).map((_, i) => (
                        <div key={i}>
                            <Block className="h-3 w-20 mb-2" />
                            <Block className="h-11 w-full" />
                        </div>
                    ))}
                </div>
                <div className="mt-8 flex gap-3">
                    <Block className="h-11 w-32" />
                    <Block className="h-11 w-28" />
                </div>
            </div>
        </div>
    );
}
