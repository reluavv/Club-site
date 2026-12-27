import ResourceSearch from "@/components/public/ResourceSearch";
import ResourceCard from "@/components/ui/ResourceCard";
import { ResourceCategory } from "@/types";
import ResourceCategoryTabs from "@/components/public/ResourceCategoryTabs";
import { publicMetadata } from '@/lib/seo';
import { getResources } from "@/services/resources";
import { publicRead } from "@/lib/publicRead";

const readResources = publicRead(() => getResources({ throwOnError: true }), 20_000);

export const metadata = publicMetadata('/resources');
export const revalidate = 0;

export default async function ResourcesPage({
    searchParams,
}: {
    searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
    const [allResources, { category }] = await Promise.all([readResources().catch(() => []), searchParams]);

    const activeCategory: ResourceCategory =
        category === "AIML" || category === "DSA" || category === "General" ? category : "AIML";
    const resources = allResources.filter(r => r.category === activeCategory);

    const displayTitle = activeCategory === 'AIML'
        ? "AI / ML Resources"
        : activeCategory === 'DSA'
          ? "DSA Resources"
          : "General Resources";
    const displaySubtitle = activeCategory === 'AIML'
        ? "Curated materials for artificial intelligence and machine learning."
        : activeCategory === 'DSA'
          ? "Data structures and algorithms, selected by the club."
          : "Club-wide picks: tutorials, tooling guides, and everything in between.";

    return (
        <div className="about-page">
            <div className="about-shell">
                <header className="about-header">
                    <p className="eyebrow !text-left">Resources / 01</p>
                    <div className="about-header-grid">
                        <h1 className="about-title">{displayTitle}</h1>
                        <p className="about-lead">{displaySubtitle}</p>
                    </div>
                </header>

                <div className="pt-8">
                    <ResourceCategoryTabs activeCategory={activeCategory} />

                    {resources.length > 0 ? (
                        <ResourceSearch key={activeCategory} index={resources.map(r => `${r.title} ${r.description || ""}`)}>
                            {resources.map((resource) => (
                                <ResourceCard key={resource.id} resource={resource} />
                            ))}
                        </ResourceSearch>
                    ) : (
                        <div className="about-empty">
                            <p className="about-empty-title">No {displayTitle.toLowerCase()} available yet.</p>
                            <p className="about-empty-copy">Try another category or check back later.</p>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
