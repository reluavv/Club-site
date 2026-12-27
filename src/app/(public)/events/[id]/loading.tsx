import { Block } from "@/components/ui/Skeleton";

export default function Loading() {
    return (
        <div className="mx-auto min-h-[70vh] w-[min(1280px,92%)] pb-16 pt-32 md:pt-36" role="status" aria-live="polite" aria-busy="true" aria-label="Loading event">
            <span className="sr-only">Loading…</span>
            <Block className="h-4 w-28" />
            <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,.9fr)]">
                <Block className="aspect-[16/10] w-full !rounded-none" />
                <div className="space-y-4">
                    <Block className="h-3 w-24" />
                    <Block className="h-12 w-full" />
                    <Block className="h-12 w-4/5" />
                    <Block className="mt-6 h-4 w-full" />
                    <Block className="h-4 w-full" />
                    <Block className="h-4 w-3/4" />
                    <div className="mt-8 space-y-3 border-t border-white/10 pt-6">
                        <Block className="h-4 w-48" />
                        <Block className="h-4 w-40" />
                        <Block className="h-4 w-56" />
                    </div>
                    <div className="flex gap-3 pt-4">
                        <Block className="h-12 w-36" />
                        <Block className="h-12 w-32" />
                    </div>
                </div>
            </div>
        </div>
    );
}
