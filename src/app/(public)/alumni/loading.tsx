import { Block } from "@/components/ui/Skeleton";

export default function Loading() {
    return (
        <div className="mx-auto min-h-[70vh] w-[min(1280px,92%)] pb-16 pt-32 md:pt-36" role="status" aria-live="polite" aria-busy="true" aria-label="Loading alumni">
            <span className="sr-only">Loading…</span>
            <div className="max-w-3xl space-y-4">
                <Block className="h-3 w-20" />
                <Block className="h-14 w-[min(20rem,100%)]" />
                <Block className="h-5 w-[min(34rem,100%)]" />
            </div>
            <div className="mt-12 grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                {Array.from({ length: 10 }).map((_, i) => (
                    <div key={i} className="space-y-3">
                        <Block className="aspect-[4/5] w-full !rounded-none" />
                        <Block className="h-4 w-3/4" />
                        <Block className="h-3 w-1/2" />
                    </div>
                ))}
            </div>
        </div>
    );
}
