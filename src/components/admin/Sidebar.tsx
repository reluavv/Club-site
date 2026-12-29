"use client";

/* eslint-disable @next/next/no-img-element */
import NextLink from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { AdminProfile } from "@/types";
import { useSignOut } from "@/lib/auth";
import { canOpen } from "@/lib/accessPolicy";
import { subscribeToMessages } from "@/services/messages";
import { unsolvedCount } from "@/lib/messageWorkflow";
import { EX_CORE_ROLE } from "@/lib/roles";
import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { useAccess, useWorkspace } from "./Workspace";
import AdminSearch from "./AdminSearch";

interface NavItem {
    path: string; // workspace-relative ("/" = dashboard)
    label: string;
    badge?: number;
    danger?: boolean;
}

interface NavGroup {
    label: string;
    items: NavItem[];
}

export default function Sidebar({ profile, email, onClose }: {
    profile: AdminProfile;
    email: string | null;
    onClose?: () => void;
}) {
    const signOut = useSignOut();
    const router = useRouter();
    const pathname = usePathname();
    const base = useWorkspace();
    const account = useAccess();
    const { isCTO, permissions } = account;
    const [unresolvedCount, setUnresolvedCount] = useState(0);
    const isExCore = profile.role === EX_CORE_ROLE.id || Boolean(profile.exCoreAt) || account.scope === "former";

    useEffect(() => {
        if (isExCore || (!isCTO && !permissions.includes("messages.manage"))) return;
        const unsubscribe = subscribeToMessages((msgs) => {
            setUnresolvedCount(unsolvedCount(msgs));
        });
        return () => unsubscribe();
    }, [profile.uid, isExCore, isCTO, permissions]);

    const groups = useMemo<NavGroup[]>(() => {
        if (isExCore) {
            return [{
                label: "Account",
                items: [
                    { path: "/ex-core/settings", label: "Ex-Core settings" },
                    { path: "/profile", label: "My profile" },
                ],
            }];
        }

        const raw: NavGroup[] = [
            {
                label: "Workspace",
                items: [
                    { path: "/", label: "Dashboard" },
                    { path: "/events", label: "Events" },
                    { path: "/hackopoly", label: "Hackopoly" },
                    { path: "/forms", label: "Forms" },
                    { path: "/messages", label: "Messages", badge: unresolvedCount > 0 ? unresolvedCount : undefined },
                ],
            },
            {
                label: "People",
                items: [
                    { path: "/students", label: "Students" },
                    { path: "/team", label: "Team members" },
                    { path: "/invitations", label: "Invitations" },
                    { path: "/alumni", label: "Alumni" },
                    { path: "/ex-core", label: "Ex-Core" },
                ],
            },
            {
                label: "Content",
                items: [
                    { path: "/resources", label: "Resources" },
                    { path: "/gallery", label: "Gallery" },
                    { path: "/image-stash", label: "Image Stash" },
                ],
            },
            {
                label: "System",
                items: [
                    { path: "/settings", label: "Settings" },
                    { path: "/logs", label: "Activity log" },
                    { path: "/admins", label: "Manage admins" },
                    { path: "/doomsday", label: "Doomsday", danger: true },
                ],
            },
        ];

        return raw
            .map(group => ({
                ...group,
                items: group.items.filter(item => canOpen(account, item.path)),
            }))
            .filter(group => group.items.length > 0);
    }, [account, isExCore, unresolvedCount]);

    const handleLogout = async () => {
        if (await signOut()) router.push("/auth/login");
    };

    const targetFor = (path: string) => {
        const cleanBase = base || "";
        if (path === "/") return cleanBase || "/";
        return `${cleanBase}${path}`;
    };

    const normalizedPath = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;

    return (
        <aside
            className="admin-sidebar flex h-full w-full max-w-80 flex-col overflow-y-auto"
            onClick={(event) => {
                if ((event.target as Element).closest("a")) onClose?.();
            }}
        >
            <div className="admin-sidebar-brand">
                <div>
                    <p className="admin-brand-eyebrow">{isExCore ? "Member" : "ReLU Workspace"}</p>
                    <h2 className="admin-brand-title">{isExCore ? "ReLU Member" : "Admin"}</h2>
                </div>
                {onClose && (
                    <button type="button" onClick={onClose} aria-label="Close navigation" className="admin-icon-btn">
                        <X size={18} aria-hidden="true" />
                    </button>
                )}
            </div>

            {!isExCore && <AdminSearch isExCore={false} onNavigate={onClose} />}

            <nav aria-label="Workspace navigation" className="mt-4 flex-1 space-y-5">
                {groups.map(group => (
                    <div key={group.label} className="admin-nav-group">
                        <p className="admin-nav-group-label">{group.label}</p>
                        <ul className="space-y-px">
                            {group.items.map(item => {
                                const target = targetFor(item.path);
                                const normalizedTarget = target.length > 1 ? target.replace(/\/+$/, "") : target;
                                const isActive = normalizedPath === normalizedTarget
                                    || (normalizedTarget !== (base || "") && normalizedTarget !== "" && normalizedPath.startsWith(normalizedTarget + "/"));
                                return (
                                    <li key={item.path}>
                                        <NextLink
                                            href={target}
                                            prefetch={false}
                                            className={`workspace-link${isActive ? " is-active" : ""}${item.danger ? " is-danger" : ""}`}
                                            aria-current={isActive ? "page" : undefined}
                                        >
                                            <span className="min-w-0 truncate">{item.label}</span>
                                            {item.badge ? (
                                                <span
                                                    className="workspace-count-badge"
                                                    aria-label={`${item.badge} unresolved messages`}
                                                >
                                                    {item.badge > 99 ? "99+" : item.badge}
                                                </span>
                                            ) : null}
                                        </NextLink>
                                    </li>
                                );
                            })}
                        </ul>
                    </div>
                ))}
            </nav>

            <div className="admin-sidebar-footer">
                <NextLink href={targetFor("/profile")} className="admin-profile-card">
                    <div className="admin-avatar">
                        {profile.photoURL ? (
                            <img src={profile.photoURL} alt="" className="h-full w-full object-cover" />
                        ) : (
                            <span>{(profile.displayName || email || "A")[0].toUpperCase()}</span>
                        )}
                    </div>
                    <div className="min-w-0 overflow-hidden">
                        <p className="truncate text-sm font-medium text-[var(--color-text)]">{profile.displayName || "Admin"}</p>
                        <p className="truncate font-mono text-[11px] text-[var(--color-text-muted)]">{email}</p>
                    </div>
                </NextLink>

                <div className="space-y-0.5 pt-1">
                    <NextLink href="/" className="admin-profile-link-row">View site</NextLink>
                    <button type="button" onClick={handleLogout} className="admin-profile-link-row is-destructive">Sign out</button>
                </div>
            </div>
        </aside>
    );
}
