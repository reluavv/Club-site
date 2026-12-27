import Image from "@/components/ui/DeliveryImage";
import { ArrowUpRight, FileText, Image as ImageIcon, Link as LinkIcon, Download } from "lucide-react";
import { Resource } from "@/types";

export default function ResourceCard({ resource }: { resource: Resource }) {
    const href = /^https?:\/\//i.test(resource.url) ? resource.url : null;

    const Meta = {
        image: { icon: ImageIcon, label: "Image" },
        pdf: { icon: FileText, label: "PDF" },
        url: { icon: LinkIcon, label: "External" }
    }[resource.type];

    const displayImage = resource.type === 'image'
        ? href || '/images/event-placeholder.jpg'
        : resource.thumbnailUrl || "/images/event-placeholder.jpg";

    return (
        <a
            href={href ?? undefined}
            target={href ? "_blank" : undefined}
            rel={href ? "noopener noreferrer" : undefined}
            aria-disabled={!href}
            tabIndex={!href ? -1 : undefined}
            aria-label={!href ? `${resource.title} (unavailable)` : undefined}
            className={`resource-card ${href ? "" : "is-disabled"}`}
        >
            <div className="resource-card-media">
                {resource.type === 'pdf' && !resource.thumbnailUrl ? (
                    <div className="resource-card-pdf">
                        <FileText size={40} aria-hidden="true" />
                    </div>
                ) : (
                    <Image
                        src={displayImage}
                        alt=""
                        className="object-cover"
                        fill
                        sizes="(max-width: 767px) calc(100vw - 32px), (max-width: 1023px) calc((100vw - 72px) / 2), (max-width: 1400px) calc((100vw - 96px) / 3), 435px"
                    />
                )}
                <div className="resource-card-badge">
                    <Meta.icon size={12} aria-hidden="true" />
                    <span>{Meta.label}</span>
                </div>
            </div>

            <div className="resource-card-body">
                <p className="resource-card-category">{resource.category}</p>
                <h2 className="resource-card-title">{resource.title}</h2>
                <p className="resource-card-desc">{resource.description}</p>

                <div className="resource-card-footer">
                    <span className="resource-card-action">
                        {href
                            ? (resource.type === 'pdf' ? 'View or download PDF' : 'Open resource')
                            : 'Link unavailable'}
                    </span>
                    <span className="resource-card-icon" aria-hidden="true">
                        {resource.type === 'pdf' ? <Download size={15} /> : <ArrowUpRight size={15} />}
                    </span>
                </div>
            </div>
        </a>
    );
}
