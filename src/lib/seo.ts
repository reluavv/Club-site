import type { Metadata } from 'next';
import { APP_METADATA } from './constants.ts';

export const publicPages = {
    '/': { title: 'AI/ML and DSA Student Club at Amrita Amaravati', description: APP_METADATA.SITE_DESCRIPTION },
    '/about': { title: 'About ReLU and the Team', description: 'Meet the students and founders behind ReLU, the AI, machine learning and data structures club at Amrita Vishwa Vidyapeetham, Amaravati.' },
    '/hackopoly': { title: 'Hackopoly', description: 'Explore ReLU’s recurring Monopoly-style team hackathon, current registration and edition archives.' },
    '/events': { title: 'Workshops, Hackathons and Events', description: 'Explore upcoming and past ReLU workshops, hackathons and talks on AI, machine learning and data structures at Amrita Amaravati.' },
    '/resources': { title: 'AI/ML and DSA Learning Resources', description: 'Browse ReLU’s curated learning resources for artificial intelligence, machine learning, data structures and algorithms.' },
    '/alumni': { title: 'Alumni Network', description: 'Meet alumni of ReLU, the AI/ML and DSA student club at Amrita Vishwa Vidyapeetham, Amaravati.' },
    '/ex-core': { title: 'Former Core Teams and Activators', description: 'Explore ReLU’s former core teams and Activators by tenure, from the club’s role history.' },
    '/contact': { title: 'Contact ReLU', description: 'Get in touch with ReLU, the AI/ML and DSA club at Amrita Vishwa Vidyapeetham, Amaravati.' },
    '/privacy': { title: 'Privacy Policy', description: 'Learn how the ReLU website collects, uses and handles personal data.' },
    '/terms': { title: 'Terms of Service', description: 'Read the terms for using the ReLU club website and its services.' },
} as const;

export const absolute = (path: string) => new URL(path, APP_METADATA.SITE_URL).href;
export const privateRobots = { index: false, follow: false } as const;
export const publicEventPath = (id: string) => id && id !== '.' && id !== '..' && !/[/\\]/.test(id) && !Array.from(id).some(c => c.charCodeAt(0) < 32) && id.length <= 1500
    ? `/events/${encodeURIComponent(id)}` : null;

export const socialImage = { url: absolute(APP_METADATA.OG_IMAGE), alt: 'ReLU AI/ML and DSA student club banner' };

export function pageMetadata(path: string, info: { title: string; description: string }, image = socialImage): Metadata {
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

export function publicMetadata(path: keyof typeof publicPages) {
    return pageMetadata(path, publicPages[path]);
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
