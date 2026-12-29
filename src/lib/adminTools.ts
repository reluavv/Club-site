import { canOpen, type AccountScope } from "./accessPolicy.ts";

export interface AdminTool {
    path: string; // workspace-relative, "/" is dashboard
    label: string;
    group: string;
    keywords: string[];
}

export const ADMIN_TOOLS: AdminTool[] = [
    { path: "/", label: "Dashboard", group: "Overview", keywords: ["home", "overview", "summary", "metrics", "stats", "activity"] },
    { path: "/events", label: "Events", group: "Events", keywords: ["events", "workshops", "talks", "hackathons", "schedule", "calendar"] },
    { path: "/events/new", label: "Create event", group: "Events", keywords: ["new event", "add event", "create workshop", "publish event"] },
    { path: "/events/registrations", label: "Event registrations", group: "Events", keywords: ["participants", "registrations", "attendees", "signups", "teams"] },
    { path: "/events/lifecycle", label: "Event workflows", group: "Events", keywords: ["lifecycle", "event status", "workflows", "archive", "publish state"] },
    { path: "/forms", label: "Forms", group: "Forms", keywords: ["forms", "surveys", "questionnaires", "polls"] },
    { path: "/forms/new", label: "Create form", group: "Forms", keywords: ["new form", "build form", "survey builder", "add form"] },
    { path: "/forms/registrations", label: "Form responses", group: "Forms", keywords: ["responses", "submissions", "answers", "export csv", "download results"] },
    { path: "/students", label: "Students", group: "People", keywords: ["students", "users", "roll number", "branch", "class", "verify", "verification"] },
    { path: "/team", label: "Team members", group: "People", keywords: ["team", "members", "activators", "roster", "cards"] },
    { path: "/invitations", label: "Invitations", group: "People", keywords: ["invites", "invitation codes", "onboard", "join admin"] },
    { path: "/alumni", label: "Alumni", group: "People", keywords: ["alumni", "graduates", "batches", "joining year"] },
    { path: "/ex-core", label: "Ex-Core", group: "People", keywords: ["ex core", "excore", "core members", "tenure", "batches"] },
    { path: "/messages", label: "Messages", group: "Communication", keywords: ["messages", "inbox", "contact", "enquiries", "reminders", "unread"] },
    { path: "/resources", label: "Resources", group: "Content", keywords: ["resources", "links", "pdfs", "materials", "notes"] },
    { path: "/gallery", label: "Gallery", group: "Content", keywords: ["gallery", "photos", "albums", "event photos"] },
    { path: "/image-stash", label: "Image Stash", group: "Content", keywords: ["image stash", "images", "assets", "media library", "banners", "uploads"] },
    { path: "/ex-core/settings", label: "Ex-Core settings", group: "Account", keywords: ["ex core settings", "member category", "bio", "role history"] },
    { path: "/profile", label: "My Profile", group: "Account", keywords: ["profile", "pfp", "photo", "picture", "avatar", "crop", "password", "security", "links", "social"] },
    { path: "/settings", label: "Settings", group: "System", keywords: ["settings", "configuration", "classes", "sections", "branches", "options"] },
    { path: "/logs", label: "Activity Log", group: "System", keywords: ["logs", "audit", "history", "who changed", "trail", "activity"] },
    { path: "/admins", label: "Manage Admins", group: "System", keywords: ["admins", "staff access", "roles", "permissions", "team access", "seats", "cto"] },
    { path: "/doomsday", label: "Doomsday operations", group: "System", keywords: ["doomsday", "danger zone", "bulk operations", "wipe", "cleanup"] },
];

export interface AdminAccessAccount {
    scope: AccountScope;
    isCTO: boolean;
    permissions: string[];
}

export function resolveAdminToolTarget(base: string, path: string): string {
    const cleanBase = base || "/";
    if (path === "/") return cleanBase;
    const trimmedBase = cleanBase.endsWith("/") ? cleanBase.slice(0, -1) : cleanBase;
    return `${trimmedBase}${path.startsWith("/") ? path : `/${path}`}`;
}

/** Filters the catalog to tools this account may actually open. */
export function getAllowedAdminTools(account: AdminAccessAccount | null, isExCore = false): AdminTool[] {
    return ADMIN_TOOLS.filter(tool => {
        if (isExCore || account?.scope === "former") {
            return tool.path === "/profile" || tool.path === "/ex-core/settings";
        }
        if (account?.scope === "onboarding") return false;
        return canOpen(account, tool.path);
    });
}

function subsequenceScore(needle: string, haystack: string): number {
    if (!needle) return 0;
    let n = 0;
    let score = 0;
    let lastMatch = -2;
    for (let h = 0; h < haystack.length && n < needle.length; h++) {
        if (haystack[h] === needle[n]) {
            // Reward adjacent character runs (e.g. "evrg" hits "ev...rg" better when clustered).
            score += h === lastMatch + 1 ? 3 : 1;
            lastMatch = h;
            n++;
        }
    }
    return n === needle.length ? score : 0;
}

function termScore(term: string, tool: AdminTool): number {
    const label = tool.label.toLowerCase();
    const path = tool.path.toLowerCase();
    const keywords = tool.keywords.map(k => k.toLowerCase());

    let best = 0;
    if (label === term) best = 140;
    else if (label.startsWith(term)) best = 95;
    else if (label.split(/[\s/-]+/).some(word => word.startsWith(term))) best = 72;
    else if (label.includes(term)) best = 52;

    for (const keyword of keywords) {
        if (keyword === term) best = Math.max(best, 68);
        else if (keyword.startsWith(term)) best = Math.max(best, 46);
        else if (keyword.includes(term)) best = Math.max(best, 28);
    }

    if (path.includes(term)) best = Math.max(best, 24);

    if (best === 0 && term.length >= 2) {
        const seq = subsequenceScore(term, label);
        if (seq >= 4) best = 10 + seq;
    }

    return best;
}

export interface RankedAdminTool {
    tool: AdminTool;
    score: number;
}

/** Multi-term AND matching with weighted prefix, keyword, path and fuzzy subsequence ranking. */
export function searchAdminTools(query: string, tools: AdminTool[], limit = 20): RankedAdminTool[] {
    const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
    if (!terms.length) return [];

    const ranked: RankedAdminTool[] = [];
    for (const tool of tools) {
        let total = 0;
        let matchedAll = true;
        for (const term of terms) {
            const s = termScore(term, tool);
            if (s <= 0) {
                matchedAll = false;
                break;
            }
            total += s;
        }
        if (matchedAll) ranked.push({ tool, score: total - tool.label.length * 0.05 });
    }

    ranked.sort((a, b) => b.score - a.score || a.tool.label.localeCompare(b.tool.label));
    return ranked.slice(0, limit);
}

/** Suggested defaults ordered for common admin workflows, filtered to allowed tools. */
export function suggestedAdminTools(allowed: AdminTool[], limit = 6): AdminTool[] {
    const preferred = ["/", "/events/new", "/events", "/forms", "/forms/registrations", "/students", "/profile", "/messages"];
    const out: AdminTool[] = [];
    for (const path of preferred) {
        const found = allowed.find(t => t.path === path);
        if (found) out.push(found);
        if (out.length >= limit) break;
    }
    return out;
}

export interface HighlightSegment {
    text: string;
    match: boolean;
}

/** Splits a label into matched/unmatched segments for lightweight highlight rendering. */
export function highlightToolLabel(label: string, query: string): HighlightSegment[] {
    const terms = query.toLowerCase().trim().split(/\s+/).filter(t => t.length >= 1);
    if (!terms.length) return [{ text: label, match: false }];

    const lower = label.toLowerCase();
    const ranges: [number, number][] = [];
    for (const term of terms) {
        let from = 0;
        while (from < lower.length) {
            const idx = lower.indexOf(term, from);
            if (idx === -1) break;
            ranges.push([idx, idx + term.length]);
            from = idx + term.length;
        }
    }
    if (!ranges.length) return [{ text: label, match: false }];

    ranges.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
    const merged: [number, number][] = [];
    for (const range of ranges) {
        const last = merged[merged.length - 1];
        if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
        else merged.push([...range] as [number, number]);
    }

    const parts: HighlightSegment[] = [];
    let cursor = 0;
    for (const [start, end] of merged) {
        if (start > cursor) parts.push({ text: label.slice(cursor, start), match: false });
        parts.push({ text: label.slice(start, end), match: true });
        cursor = end;
    }
    if (cursor < label.length) parts.push({ text: label.slice(cursor), match: false });
    return parts;
}
