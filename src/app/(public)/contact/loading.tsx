import { Block } from "@/components/ui/Skeleton";

export default function Loading() {
    return (
        <div className="contact-page" role="status" aria-live="polite" aria-busy="true" aria-label="Loading contact page">
            <span className="sr-only">Loading…</span>
            <div className="contact-shell">
                <header className="contact-header">
                    <Block className="h-3 w-28" />
                    <div className="contact-header-grid">
                        <Block className="h-16 w-[min(28rem,100%)]" />
                        <div className="space-y-2 justify-self-end w-full max-w-[34rem]">
                            <Block className="h-4 w-full" />
                            <Block className="h-4 w-5/6" />
                        </div>
                    </div>
                </header>

                <div className="contact-layout">
                    <div className="contact-aside">
                        {[1, 2, 3].map((i) => (
                            <div key={i} className="contact-panel">
                                <div className="flex gap-4 items-start">
                                    <Block className="h-10 w-10 shrink-0" />
                                    <div className="space-y-2">
                                        <Block className="h-3 w-10" />
                                        <Block className="h-6 w-28" />
                                    </div>
                                </div>
                                <Block className="mt-5 h-4 w-full" />
                                <Block className="mt-2 h-4 w-4/5" />
                                <Block className="mt-6 h-10 w-full" />
                            </div>
                        ))}
                    </div>

                    <div className="contact-form-wrap">
                        <div className="contact-form-head">
                            <Block className="h-3 w-20" />
                            <Block className="mt-3 h-8 w-56" />
                        </div>
                        <div className="space-y-5">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                                <div><Block className="h-3 w-14 mb-3" /><Block className="h-12 w-full" /></div>
                                <div><Block className="h-3 w-14 mb-3" /><Block className="h-12 w-full" /></div>
                            </div>
                            <div><Block className="h-3 w-16 mb-3" /><Block className="h-12 w-full" /></div>
                            <div><Block className="h-3 w-16 mb-3" /><Block className="h-40 w-full" /></div>
                            <div className="flex justify-between items-center gap-4 pt-2">
                                <Block className="h-4 w-56 max-w-full" />
                                <Block className="h-12 w-40" />
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
