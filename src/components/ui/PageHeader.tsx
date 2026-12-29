import React from "react";

/**
 * Shared admin page header. Editorial statement block: title, concise context,
 * and aligned actions on a shared baseline separated by a single hairline.
 */
export default function PageHeader({
    title,
    subtitle,
    actions,
}: {
    title: string;
    subtitle?: string;
    icon?: React.ReactNode; // kept optional for backwards compatibility; icons intentionally not rendered
    actions?: React.ReactNode;
}) {
    return (
        <div className="workspace-heading admin-page-header">
            <div className="min-w-0">
                <h1>{title}</h1>
                {subtitle && <p className="workspace-subtitle">{subtitle}</p>}
            </div>
            {actions && <div className="admin-page-actions">{actions}</div>}
        </div>
    );
}
