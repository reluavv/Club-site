function Block({ className }: { className: string }) {
    return <div aria-hidden="true" className={`skel ${className}`} />;
}

// Route-level public loading skeleton.
// Rendered inside the public layout, so Navbar/Footer stay visible while loading.
export default function PageLoading() {
    return (
        <div className="mx-auto min-h-[70vh] w-[min(1280px,92%)] pb-16 pt-32 md:pt-36" role="status" aria-live="polite" aria-busy="true" aria-label="Loading page">
            <span className="sr-only">Loading…</span>

            <div className="max-w-3xl space-y-4">
                <Block className="h-3 w-28" />
                <Block className="h-14 w-[min(38rem,100%)]" />
                <Block className="h-5 w-[min(34rem,100%)]" />
                <Block className="h-5 w-[min(28rem,92%)]" />
            </div>

            <div className="mt-12 grid gap-px border border-white/10 bg-white/10 md:grid-cols-2">
                <div className="bg-[var(--color-bg)] p-6 sm:p-8">
                    <Block className="h-3 w-20" />
                    <Block className="mt-5 h-7 w-56 max-w-full" />
                    <Block className="mt-4 h-4 w-full" />
                    <Block className="mt-2 h-4 w-5/6" />
                    <Block className="mt-8 h-24 w-full" />
                </div>
                <div className="bg-[var(--color-bg)] p-6 sm:p-8">
                    <Block className="h-3 w-20" />
                    <Block className="mt-5 h-7 w-44 max-w-full" />
                    <Block className="mt-4 h-4 w-full" />
                    <Block className="mt-2 h-4 w-4/5" />
                    <Block className="mt-8 h-24 w-full" />
                </div>
            </div>

            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {Array.from({ length: 3 }).map((_, i) => (
                    <div key={i} className="border border-white/10 bg-white/[0.03] p-5">
                        <Block className="aspect-[4/3] w-full" />
                        <Block className="mt-4 h-4 w-3/4" />
                        <Block className="mt-2 h-3 w-1/2" />
                    </div>
                ))}
            </div>
        </div>
    );
}
