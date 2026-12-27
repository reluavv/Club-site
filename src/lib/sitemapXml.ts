import { absolute, bundledSeoImage, publicEventPath, publicPages, socialImage } from './seo.ts';

export type SitemapEvent = { id: string; publication?: unknown; title?: unknown; image?: string; updatedAt?: Date; createdAt?: Date };
const escapeXml = (text: string) => text.replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]!);

export function sitemapXml(events: SitemapEvent[]) {
    const entries: { url: string; image?: string; modified?: Date }[] = Object.keys(publicPages).map(path => ({
        url: absolute(path), image: path === '/' ? socialImage.url : undefined,
    }));
    for (const event of events) {
        // The caller reads only the public events collection. Missing publication is
        // the current app's legacy published state; scheduled records are never emitted.
        if (event.publication !== undefined && event.publication !== 'published') continue;
        if (typeof event.title !== 'string' || !event.title.trim()) continue;
        const path = publicEventPath(event.id);
        if (path) entries.push({ url: absolute(path), image: bundledSeoImage(event.image), modified: event.updatedAt ?? event.createdAt });
    }
    return '<?xml version="1.0" encoding="UTF-8"?>\n' +
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n' +
        entries.map(({ url, image, modified }) => '<url><loc>' + escapeXml(url) + '</loc>' +
            (modified && Number.isFinite(modified.getTime()) ? `<lastmod>${modified.toISOString()}</lastmod>` : '') +
            (image ? `<image:image><image:loc>${escapeXml(image)}</image:loc></image:image>` : '') + '</url>').join('\n') + '\n</urlset>\n';
}
