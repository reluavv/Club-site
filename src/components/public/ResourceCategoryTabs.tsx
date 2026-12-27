import Link from "next/link";
import { Bot, Code, Blocks } from "lucide-react";
import type { ResourceCategory } from "@/types";

const categories = [
    { label: "AI / ML", value: "AIML", icon: Bot },
    { label: "DSA", value: "DSA", icon: Code },
    { label: "General", value: "General", icon: Blocks },
] as const;

export default function ResourceCategoryTabs({ activeCategory }: { activeCategory: ResourceCategory }) {
    return (
        <nav aria-label="Resource categories" className="resource-tabs">
            {categories.map(({ label, value, icon: Icon }) => (
                <Link
                    key={value}
                    href={`/resources?category=${value}`}
                    className="resource-tab"
                    aria-current={activeCategory === value ? "page" : undefined}
                >
                    <Icon size={15} aria-hidden="true" />
                    <span>{label}</span>
                </Link>
            ))}
        </nav>
    );
}
