import type { Metadata } from 'next';
import { APP_METADATA } from './constants.ts';

export const OG_IMAGE_SIZE = { width: 1200, height: 630 } as const;

export const publicPages = {
    '/': { title: 'AI/ML and DSA Student Club at Amrita Amaravati', description: APP_METADATA.SITE_DESCRIPTION },
    '/about': { title: 'About ReLU and the Team', description: 'Meet the students and founders behind ReLU, the AI, machine learning and data structures club at Amrita Vishwa Vidyapeetham, Amaravati.' },
    '/events': { title: 'Workshops, Hackathons and Events', description: 'Explore upcoming and past ReLU workshops, hackathons and talks on AI, machine learning and data structures at Amrita Amaravati.' },
    '/resources': { title: 'AI/ML and DSA Learning Resources', description: 'Browse ReLU’s curated learning resources for artificial intelligence, machine learning, data structures and algorithms.' },
    '/alumni': { title: 'Alumni Network', description: 'Meet alumni of ReLU, the AI/ML and DSA student club at Amrita Vishwa Vidyapeetham, Amaravati.' },
    '/ex-core': { title: 'Former Core Teams and Activators', description: 'Explore ReLU’s former core teams and Activators by tenure, from the club’s role history.' },
    '/contact': { title: 'Contact ReLU', description: 'Get in touch with ReLU, the AI/ML and DSA club at Amrita Vishwa Vidyapeetham, Amaravati.' },
    '/privacy': { title: 'Privacy Policy', description: 'Learn how the ReLU website collects, uses and handles personal data.' },
    '/terms': { title: 'Terms of Service', description: 'Read the terms for using the ReLU club website and its services.' },
} as const;

export type PublicPagePath = keyof typeof publicPages;

export const publicBanners: Record<PublicPagePath, { path: string; alt: string }> = {
    '/': { path: APP_METADATA.OG_IMAGE, alt: 'ReLU AI/ML and DSA student club banner with ReLU activation diagram' },
    '/about': { path: '/images/og/about.png', alt: 'About ReLU and the Team metadata banner with organization topology tile' },
    '/events': { path: '/images/og/events.png', alt: 'ReLU Workshops, Hackathons and Events metadata banner with schedule cadence tile' },
    '/resources': { path: '/images/og/resources.png', alt: 'ReLU AI/ML and DSA Learning Resources metadata banner with knowledge graph tile' },
    '/alumni': { path: '/images/og/alumni.png', alt: 'ReLU Alumni Network metadata banner with cohort trajectory tile' },
    '/ex-core': { path: '/images/og/ex-core.png', alt: 'ReLU Former Core Teams and Activators metadata banner with tenure timeline tile' },
    '/contact': { path: '/images/og/contact.png', alt: 'Contact ReLU metadata banner with signal handshake tile' },
    '/privacy': { path: '/images/og/privacy.png', alt: 'ReLU Privacy Policy metadata banner with data boundary tile' },
    '/terms': { path: '/images/og/terms.png', alt: 'ReLU Terms of Service metadata banner with protocol contract tile' },
};

export const appPages = {
    '/events/[id]': {
        title: 'Event Details',
        description: 'View schedule, venue, registration details and gallery highlights for this ReLU event.',
        banner: '/images/og/event-detail.png',
        alt: 'ReLU Event Dispatch and Registration metadata banner',
    },
    '/forms': {
        title: 'Forms and Registration',
        description: 'Find open ReLU event registrations, surveys and structured student forms.',
        banner: '/images/og/forms.png',
        alt: 'ReLU Forms and Registration metadata banner',
    },
    '/forms/[id]': {
        title: 'Form Submission',
        description: 'Complete and submit your response for an open ReLU club registration or survey form.',
        banner: '/images/og/form-detail.png',
        alt: 'ReLU Form Submission metadata banner',
    },
    '/profile': {
        title: 'My Profile',
        description: 'Manage your ReLU student profile, academic details and event participation record.',
        banner: '/images/og/profile.png',
        alt: 'ReLU Student Profile metadata banner',
    },
    '/auth': {
        title: 'Account',
        description: 'Access and manage your ReLU student or staff account.',
        banner: '/images/og/auth.png',
        alt: 'ReLU Account Portal metadata banner',
    },
    '/auth/login': {
        title: 'Sign In',
        description: 'Sign in to your ReLU account to register for events and submit forms.',
        banner: '/images/og/auth-login.png',
        alt: 'Sign In to ReLU metadata banner',
    },
    '/auth/signup': {
        title: 'Sign Up',
        description: 'Create a ReLU account with your Amrita student email.',
        banner: '/images/og/auth-signup.png',
        alt: 'Sign Up for ReLU metadata banner',
    },
    '/auth/verify-email': {
        title: 'Verify Your Email',
        description: 'Confirm your email address to finish activating your ReLU account.',
        banner: '/images/og/auth-verify.png',
        alt: 'Verify Your ReLU Email metadata banner',
    },
    '/auth/request': {
        title: 'Request Admin Access',
        description: 'Submit an administrator access request for ReLU workspace review.',
        banner: '/images/og/auth-request.png',
        alt: 'Request ReLU Admin Access metadata banner',
    },
    '/404': {
        title: '404 — Page Not Found',
        description: 'The requested route does not exist on the ReLU platform.',
        banner: '/images/og/not-found.png',
        alt: 'ReLU 404 Page Not Found metadata banner with cellular automaton lattice',
    },
} as const;

export type AppPageKey = keyof typeof appPages;

export const adminPages = {
    '/': {
        title: 'Admin Dashboard',
        description: 'ReLU workspace overview, operational metrics and recent club activity.',
        banner: '/images/og/admin-dashboard.png',
        alt: 'ReLU Admin Dashboard metadata banner',
    },
    '/onboarding': {
        title: 'Staff Onboarding',
        description: 'Configure your ReLU administrator profile, role details and directory card.',
        banner: '/images/og/admin-onboarding.png',
        alt: 'ReLU Admin Staff Onboarding metadata banner',
    },
    '/profile': {
        title: 'Staff Profile',
        description: 'Manage your administrator profile, social links and public team card.',
        banner: '/images/og/admin-profile.png',
        alt: 'ReLU Admin Staff Profile metadata banner',
    },
    '/events': {
        title: 'Events Manager',
        description: 'Manage ReLU workshops, hackathons, schedules and publication states.',
        banner: '/images/og/admin-events.png',
        alt: 'ReLU Admin Events Manager metadata banner',
    },
    '/events/new': {
        title: 'Create Event',
        description: 'Author and schedule a new ReLU workshop, hackathon or technical session.',
        banner: '/images/og/admin-events-new.png',
        alt: 'ReLU Admin Create Event metadata banner',
    },
    '/events/lifecycle': {
        title: 'Event Lifecycle',
        description: 'Track publication transitions, registration windows and event states.',
        banner: '/images/og/admin-events-lifecycle.png',
        alt: 'ReLU Admin Event Lifecycle metadata banner',
    },
    '/events/registrations': {
        title: 'All Event Registrations',
        description: 'Inspect and export student registrations across all ReLU events.',
        banner: '/images/og/admin-events-registrations.png',
        alt: 'ReLU Admin All Event Registrations metadata banner',
    },
    '/events/[id]': {
        title: 'Edit Event',
        description: 'Update event configuration, capacity, schedule and cover media.',
        banner: '/images/og/admin-event-edit.png',
        alt: 'ReLU Admin Edit Event metadata banner',
    },
    '/events/[id]/registrations': {
        title: 'Event Roster',
        description: 'Review registered participants, teams and capacity for this event.',
        banner: '/images/og/admin-event-roster.png',
        alt: 'ReLU Admin Event Roster metadata banner',
    },
    '/events/[id]/attendance': {
        title: 'Event Attendance',
        description: 'Verify participant check-ins and manage the event attendance ledger.',
        banner: '/images/og/admin-event-attendance.png',
        alt: 'ReLU Admin Event Attendance metadata banner',
    },
    '/events/[id]/feedback': {
        title: 'Event Feedback',
        description: 'Analyze participant ratings and qualitative session feedback.',
        banner: '/images/og/admin-event-feedback.png',
        alt: 'ReLU Admin Event Feedback metadata banner',
    },
    '/forms': {
        title: 'Forms Manager',
        description: 'Manage ReLU registration forms, surveys, quotas and availability windows.',
        banner: '/images/og/admin-forms.png',
        alt: 'ReLU Admin Forms Manager metadata banner',
    },
    '/forms/new': {
        title: 'Create Form',
        description: 'Design a new typed schema form or club survey.',
        banner: '/images/og/admin-forms-new.png',
        alt: 'ReLU Admin Create Form metadata banner',
    },
    '/forms/[id]/edit': {
        title: 'Edit Form',
        description: 'Modify form fields, audience restrictions, schedule and response limits.',
        banner: '/images/og/admin-form-edit.png',
        alt: 'ReLU Admin Edit Form metadata banner',
    },
    '/forms/registrations': {
        title: 'Form Submissions',
        description: 'Inspect, filter and export structured responses across ReLU forms.',
        banner: '/images/og/admin-forms-registrations.png',
        alt: 'ReLU Admin Form Submissions metadata banner',
    },
    '/messages': {
        title: 'Inbox Messages',
        description: 'Triage and resolve inquiries submitted through the ReLU contact channel.',
        banner: '/images/og/admin-messages.png',
        alt: 'ReLU Admin Inbox Messages metadata banner',
    },
    '/students': {
        title: 'Student Directory',
        description: 'Browse verified student accounts, cohorts and participation history.',
        banner: '/images/og/admin-students.png',
        alt: 'ReLU Admin Student Directory metadata banner',
    },
    '/team': {
        title: 'Team Members',
        description: 'Manage active core committee roles, ranks and public directory cards.',
        banner: '/images/og/admin-team.png',
        alt: 'ReLU Admin Team Members metadata banner',
    },
    '/invitations': {
        title: 'Staff Invitations',
        description: 'Review pending administrator access requests and issue staff invitations.',
        banner: '/images/og/admin-invitations.png',
        alt: 'ReLU Admin Staff Invitations metadata banner',
    },
    '/alumni': {
        title: 'Alumni Manager',
        description: 'Curate ReLU alumni profiles, graduating batches and career records.',
        banner: '/images/og/admin-alumni.png',
        alt: 'ReLU Admin Alumni Manager metadata banner',
    },
    '/ex-core': {
        title: 'Ex-Core Manager',
        description: 'Maintain historical records of former ReLU core members and activators.',
        banner: '/images/og/admin-ex-core.png',
        alt: 'ReLU Admin Ex-Core Manager metadata banner',
    },
    '/ex-core/settings': {
        title: 'Ex-Core Settings',
        description: 'Update your former core member biography, links and display card.',
        banner: '/images/og/admin-ex-core-settings.png',
        alt: 'ReLU Admin Ex-Core Settings metadata banner',
    },
    '/resources': {
        title: 'Resources Manager',
        description: 'Curate AI/ML, DSA and general technical learning resources.',
        banner: '/images/og/admin-resources.png',
        alt: 'ReLU Admin Resources Manager metadata banner',
    },
    '/gallery': {
        title: 'Gallery Manager',
        description: 'Organize event photo and video collections for the public archive.',
        banner: '/images/og/admin-gallery.png',
        alt: 'ReLU Admin Gallery Manager metadata banner',
    },
    '/gallery/[eventId]': {
        title: 'Event Gallery Album',
        description: 'Upload, compress and sequence media assets for an event gallery.',
        banner: '/images/og/admin-gallery-album.png',
        alt: 'ReLU Admin Event Gallery Album metadata banner',
    },
    '/image-stash': {
        title: 'Image Stash',
        description: 'Manage reusable first-party image assets and media references.',
        banner: '/images/og/admin-image-stash.png',
        alt: 'ReLU Admin Image Stash metadata banner',
    },
    '/settings': {
        title: 'Workspace Settings',
        description: 'Configure platform parameters, academic sections and automation rules.',
        banner: '/images/og/admin-settings.png',
        alt: 'ReLU Admin Workspace Settings metadata banner',
    },
    '/logs': {
        title: 'Activity Log',
        description: 'Inspect the audit ledger of administrative actions and security events.',
        banner: '/images/og/admin-logs.png',
        alt: 'ReLU Admin Activity Log metadata banner',
    },
    '/admins': {
        title: 'Manage Admins',
        description: 'Configure administrator roles, permissions, scopes and revocations.',
        banner: '/images/og/admin-admins.png',
        alt: 'ReLU Admin Manage Admins metadata banner',
    },
    '/doomsday': {
        title: 'Doomsday Controls',
        description: 'Guarded high-impact maintenance, purge and emergency workspace operations.',
        banner: '/images/og/admin-doomsday.png',
        alt: 'ReLU Admin Doomsday Controls metadata banner',
    },
} as const;

export type AdminPageKey = keyof typeof adminPages;

export const absolute = (path: string) => new URL(path, APP_METADATA.SITE_URL).href;
export const privateRobots = { index: false, follow: false } as const;
export const publicEventPath = (id: string) => id && id !== '.' && id !== '..' && !/[/\\]/.test(id) && !Array.from(id).some(c => c.charCodeAt(0) < 32) && id.length <= 1500
    ? `/events/${encodeURIComponent(id)}` : null;

export type SocialImageSpec = { url: string; alt: string; width?: number; height?: number; type?: string };

export function bannerImage(path: string, alt: string): SocialImageSpec {
    return { url: absolute(path), alt, ...OG_IMAGE_SIZE, type: 'image/png' };
}

export const socialImage: SocialImageSpec = bannerImage(APP_METADATA.OG_IMAGE, publicBanners['/'].alt);

export function pageMetadata(path: string, info: { title: string; description: string }, image: SocialImageSpec = socialImage): Metadata {
    const url = absolute(path);
    const title = path === '/' ? `ReLU | ${info.title}` : `${info.title} | ReLU`;
    return {
        title: path === '/' ? { absolute: title } : info.title,
        description: info.description,
        alternates: { canonical: url },
        openGraph: { type: 'website', locale: 'en_IN', siteName: 'ReLU', url, title, description: info.description, images: [image] },
        twitter: { card: 'summary_large_image', title, description: info.description, images: [image] },
    };
}

export function publicMetadata(path: PublicPagePath): Metadata {
    const banner = publicBanners[path];
    return pageMetadata(path, publicPages[path], bannerImage(banner.path, banner.alt));
}

export function appMetadata(key: AppPageKey, overrides?: { title?: string; description?: string; path?: string }): Metadata {
    const spec = appPages[key];
    const rawTitle = overrides?.title || spec.title;
    const description = overrides?.description || spec.description;
    const fullTitle = rawTitle.endsWith('| ReLU') ? rawTitle : `${rawTitle} | ReLU`;
    const image = bannerImage(spec.banner, overrides?.title ? `${rawTitle} — ReLU` : spec.alt);
    return {
        title: { absolute: fullTitle },
        description,
        robots: privateRobots,
        openGraph: {
            type: 'website',
            locale: 'en_IN',
            siteName: 'ReLU',
            ...(overrides?.path ? { url: absolute(overrides.path) } : {}),
            title: fullTitle,
            description,
            images: [image],
        },
        twitter: {
            card: 'summary_large_image',
            title: fullTitle,
            description,
            images: [image],
        },
    };
}

export function adminMetadata(key: AdminPageKey): Metadata {
    const spec = adminPages[key];
    const fullTitle = key === '/' ? 'ReLU Admin' : `${spec.title} | ReLU Admin`;
    const image = bannerImage(spec.banner, spec.alt);
    return {
        title: key === '/' ? { absolute: 'ReLU Admin', template: '%s | ReLU Admin' } : { absolute: fullTitle },
        description: spec.description,
        robots: privateRobots,
        openGraph: {
            type: 'website',
            locale: 'en_IN',
            siteName: 'ReLU Admin',
            title: fullTitle,
            description: spec.description,
            images: [image],
        },
        twitter: {
            card: 'summary_large_image',
            title: fullTitle,
            description: spec.description,
            images: [image],
        },
    };
}

// Do not advertise tokenized, arbitrary external, or B2 delivery URLs to crawlers.
// Only bundled first-party image assets are used for crawler-facing metadata.
export function bundledSeoImage(raw?: string) {
    return raw && /^\/images\/(?:[\w-]+\/)*[\w.-]+\.(?:png|jpe?g|webp)$/i.test(raw) ? absolute(raw) : undefined;
}

export const organization = {
    '@type': 'Organization', '@id': absolute('/#organization'), name: 'ReLU', url: absolute('/'),
    description: APP_METADATA.SITE_DESCRIPTION, logo: absolute('/icon.png'),
    sameAs: ['https://www.linkedin.com/company/reluavv/', 'https://www.instagram.com/relu_avv/'],
};

export function breadcrumbs(...items: { name: string; path: string }[]) {
    return {
        '@type': 'BreadcrumbList',
        itemListElement: [{ name: 'Home', path: '/' }, ...items].map(({ name, path }, index) => ({
            '@type': 'ListItem', position: index + 1, name, item: absolute(path),
        })),
    };
}

export function serializeJsonLd(nodes: object[]) {
    return JSON.stringify({ '@context': 'https://schema.org', '@graph': nodes }).replace(/</g, '\\u003c');
}
