import type { ReactNode } from "react";

export interface LegalSection {
    id: string;
    title: string;
    content: ReactNode;
}

interface LegalDocumentProps {
    title: string;
    sections: LegalSection[];
}

export default function LegalDocument({ title, sections }: LegalDocumentProps) {
    return (
        <article className="min-h-screen bg-[var(--color-bg)] px-5 pb-32 pt-28 text-[var(--color-text)] sm:px-10 md:pt-36 lg:px-16">
            <div className="mx-auto max-w-[1360px]">
                <header className="border-b border-[var(--color-border)] pb-12 md:pb-16">
                    <h1 className="text-[clamp(2.75rem,7vw,5rem)] font-medium leading-[1.02] tracking-[-0.045em] text-[var(--color-text)]">
                        {title}
                    </h1>
                </header>

                <div className="mt-14 max-w-[72ch]">
                    {sections.map((section, i) => (
                        <section
                            key={section.id}
                            id={section.id}
                            className={`scroll-mt-28 ${i === 0 ? "pt-0" : "mt-16 border-t border-[var(--color-border)] pt-10 md:mt-20 md:pt-12"}`}
                        >
                            <h2 className="text-[clamp(1.5rem,2.5vw,1.85rem)] font-medium leading-[1.15] tracking-[-0.025em] text-[var(--color-text)]">
                                {section.title}
                            </h2>
                            <div className="mt-6 space-y-5 text-[16px] leading-[1.75] text-[var(--color-text-secondary)] [&_strong]:font-semibold [&_strong]:text-[var(--color-text)] [&_a]:text-[var(--color-accent-hover)] [&_a]:underline [&_a]:underline-offset-4 [&_ul]:list-disc [&_ul]:space-y-3 [&_ul]:pl-5 [&_ul]:marker:text-[var(--color-accent)]">
                                {section.content}
                            </div>
                        </section>
                    ))}
                </div>
            </div>
        </article>
    );
}
