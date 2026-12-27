type Props = {
    label: string;
};

function Block({ className }: { className: string }) {
    return <div aria-hidden="true" className={`skel ${className}`} />;
}

/**
 * Immersive route-loading skeleton used by admin `loading.tsx` files.
 * Keeps the page structure stable while data resolves (no spinner / bar).
 */
export default function AdminLoading({ label }: Props) {
    return (
        <div className="space-y-6" role="status" aria-live="polite" aria-busy="true" aria-label={label}>
            <span className="sr-only">{label}</span>

            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div className="space-y-3">
                    <Block className="h-3 w-28" />
                    <Block className="h-9 w-64 max-w-[80vw]" />
                    <Block className="h-4 w-96 max-w-[72vw]" />
                </div>
                <Block className="h-11 w-36" />
            </div>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="border border-white/10 bg-white/[0.03] p-5">
                        <Block className="h-3 w-20" />
                        <Block className="mt-4 h-8 w-24" />
                        <Block className="mt-3 h-3 w-32" />
                    </div>
                ))}
            </div>

            <div className="border border-white/10 bg-white/[0.03]">
                <div className="flex items-center justify-between gap-4 border-b border-white/10 px-5 py-4">
                    <Block className="h-4 w-40" />
                    <Block className="h-9 w-48 max-w-[40vw]" />
                </div>
                <div className="divide-y divide-white/10">
                    {Array.from({ length: 6 }).map((_, i) => (
                        <div key={i} className="flex items-center gap-4 px-5 py-4">
                            <Block className="h-10 w-10 shrink-0" />
                            <div className="min-w-0 flex-1 space-y-2">
                                <Block className="h-4 w-48 max-w-[45vw]" />
                                <Block className="h-3 w-72 max-w-[60vw]" />
                            </div>
                            <Block className="hidden h-6 w-20 sm:block" />
                            <Block className="h-8 w-8 shrink-0" />
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
