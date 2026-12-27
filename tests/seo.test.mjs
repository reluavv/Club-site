import assert from 'node:assert/strict';
import { test } from 'node:test';
import { breadcrumbs, organization, publicMetadata, publicPages, serializeJsonLd } from '../src/lib/seo.ts';
import { sitemapXml } from '../src/lib/sitemapXml.ts';

const origin = 'https://reluclub.com';

test('every editorial page has matching canonical and social URLs and unique text', () => {
    const pages = Object.keys(publicPages).map(path => publicMetadata(path));
    for (const key of ['title', 'description']) assert.equal(new Set(pages.map(item => item[key])).size, pages.length);
    for (const [i, path] of Object.keys(publicPages).entries()) {
        assert.equal(pages[i].alternates.canonical, origin + path);
        assert.equal(pages[i].openGraph.url, origin + path);
    }
});

test('sitemap includes only public events and bundled images, using stored modification dates', () => {
    const xml = sitemapXml([
        { id: 'published & live', title: 'Workshop', publication: 'published', image: '/images/banner.png', updatedAt: new Date('2026-01-02T03:04:05Z') },
        { id: 'legacy', title: 'Earlier workshop', image: '/api/gallery/media?key=private' },
        ...['draft', 'scheduled', 'archived', 'private', null].map(publication => ({ id: `omit-${publication}`, title: 'Hidden', publication })),
        { id: '..', title: 'Invalid URL' },
    ]);
    assert.match(xml, /events\/published%20%26%20live<\/loc><lastmod>2026-01-02T03:04:05.000Z/);
    assert.match(xml, /events\/legacy<\/loc><\/url>/);
    assert.doesNotMatch(xml, /omit-|\/forms|\/auth|\/profile|\/admin|\/api\//);
    assert.equal((xml.match(/<loc>/g) ?? []).length, Object.keys(publicPages).length + 2);
    assert.equal((xml.match(/<image:loc>/g) ?? []).length, 2);
    assert.doesNotMatch(sitemapXml([]), /events\/legacy/);
});

test('JSON-LD survives HTML-sensitive stored titles and breadcrumbs resolve to canonical URLs', () => {
    const name = '</script><img src=x>';
    const json = serializeJsonLd([organization, breadcrumbs({ name, path: '/events/example' })]);
    assert.doesNotMatch(json, /</);
    const data = JSON.parse(json);
    assert.equal(data['@context'], 'https://schema.org');
    assert.deepEqual(data['@graph'][1].itemListElement[1], {
        '@type': 'ListItem', position: 2, name, item: `${origin}/events/example`,
    });
});
