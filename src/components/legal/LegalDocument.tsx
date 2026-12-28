import type { ReactNode } from "react";

export interface LegalSection {
    id: string;
    number: string;
    title: string;
    content: ReactNode;
}

interface LegalDocumentProps {
    index: string;
    title: string;
    updated: string;
    summary: string;
    sections: LegalSection[];
}

export default function LegalDocument({ index, title, updated, summary, sections }: LegalDocumentProps) {
    return (
        <article className="min-h-screen bg-[var(--color-bg)] px-5 pb-32 pt-28 text-[var(--color-text)] sm:px-10 md:pt-36 lg:px-16">
            <div className="mx-auto max-w-[1360px]">
                <header className="border-b border-[var(--color-border)] pb-14 md:pb-20">
                    <div className="flex items-center justify-between gap-4 font-mono text-[11px] font-medium uppercase tracking-[0.18em]">
                        <span className="text-[var(--color-accent-hover)]">Legal / {index}</span>
                        <span className="text-[var(--color-text-muted)]">ReLU Club</span>
                    </div>

                    <h1 className="mt-8 max-w-[11ch] text-[clamp(3rem,8vw,6rem)] font-medium leading-[0.98] tracking-[-0.045em] text-[var(--color-text)]">
                        {title}
                    </h1>

                    <div className="mt-12 grid gap-8 md:grid-cols-12 md:items-end">
                        <p className="max-w-[56ch] text-[18px] leading-[1.65] text-[var(--color-text-secondary)] md:col-span-6 md:col-start-7">
                            {summary}
                        </p>
                    </div>

                    <div className="mt-10 flex flex-wrap gap-x-10 gap-y-2 font-mono text-xs uppercase tracking-[0.08em] text-[var(--color-text-muted)]">
                        <span>Updated — {updated}</span>
                        <span>{String(sections.length).padStart(2, "0")} Sections</span>
                    </div>
                </header>

                <div className="mt-14 grid gap-16 lg:grid-cols-12 lg:gap-10">
                    <aside className="lg:col-span-3">
                        <nav aria-label={`${title} contents`} className="lg:sticky lg:top-28">
                            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--color-text-muted)]">
                                Index
                            </p>
                            <ol className="mt-5 space-y-3">
                                {sections.map((section) => (
                                    <li key={section.id}>
                                        <a
                                            href={`#${section.id}`}
                                            className="group inline-flex items-baseline gap-3 text-sm text-[var(--color-text-secondary)] transition-colors duration-150 hover:text-[var(--color-text)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--color-accent)]"
                                        >
                                            <span className="font-mono text-[11px] text-[var(--color-accent-hover)]">{section.number}</span>
                                            <span className="group-hover:underline group-hover:underline-offset-4">{section.title}</span>
                                        </a>
                                    </li>
                                ))}
                            </ol>
                        </nav>
                    </aside>

                    <div className="lg:col-span-8 lg:col-start-5 max-w-[68ch]">
                        {sections.map((section, i) => (
                            <section
                                key={section.id}
                                id={section.id}
                                className={`scroll-mt-28 ${i === 0 ? "pt-0" : "mt-20 border-t border-[var(--color-border)] pt-10 md:mt-24 md:pt-12"}`}
                            >
                                <p className="font-mono text-xs tracking-[0.14em] text-[var(--color-accent-hover)]">{section.number}</p>
                                <h2 className="mt-3 text-[clamp(1.5rem,2.5vw,1.85rem)] font-medium leading-[1.15] tracking-[-0.025em] text-[var(--color-text)]">
                                    {section.title}
                                </h2>
                                <div className="mt-6 space-y-5 text-[16px] leading-[1.75] text-[var(--color-text-secondary)] [&_strong]:font-semibold [&_strong]:text-[var(--color-text)] [&_a]:text-[var(--color-accent-hover)] [&_a]:underline [&_a]:underline-offset-4 [&_ul]:list-disc [&_ul]:space-y-3 [&_ul]:pl-5 [&_ul]:marker:text-[var(--color-accent)]">
                                    {section.content}
                                </div>
                            </section>
                        ))}
                    </div>
                </div>
            </div>
        </article>
    );
}
