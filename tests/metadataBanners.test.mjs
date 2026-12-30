import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { adminMetadata, adminPages, appMetadata, appPages, publicBanners, publicMetadata, publicPages } from '../src/lib/seo.ts';

const origin = 'https://reluclub.com';
const publicDir = path.resolve('public');

async function assertBannerPng(imagePath) {
    const local = path.join(publicDir, imagePath.replace(/^\//, ''));
    assert.ok(fs.existsSync(local), `Saved OG image missing: ${imagePath}`);
    const meta = await sharp(local).metadata();
    assert.equal(meta.width, 1200, `${imagePath} width`);
    assert.equal(meta.height, 630, `${imagePath} height`);
    assert.equal(meta.format, 'png', `${imagePath} format`);
}

const ogUrlPath = image => image.url.replace(`${origin}`, '');

test('every public editorial page has its own saved 1200x630 OG banner', async () => {
    const urls = new Set();
    for (const [route, info] of Object.entries(publicBanners)) {
        await assertBannerPng(info.path);
        const meta = publicMetadata(route);
        assert.equal(meta.openGraph.images[0].url, origin + info.path);
        assert.equal(meta.openGraph.images[0].width, 1200);
        assert.equal(meta.openGraph.images[0].height, 630);
        assert.ok(meta.openGraph.images[0].alt.length > 12);
        urls.add(meta.openGraph.images[0].url);
    }
    assert.equal(urls.size, Object.keys(publicPages).length);
});

test('private, form, auth, profile and 404 metadata wire saved banners without exposing canonicals', async () => {
    const urls = new Set();
    for (const [key, info] of Object.entries(appPages)) {
        await assertBannerPng(info.banner);
        const meta = appMetadata(key);
        assert.equal(meta.openGraph.images[0].url, origin + info.banner);
        assert.equal(meta.twitter.images[0].url, meta.openGraph.images[0].url);
        assert.equal(meta.robots.index, false);
        assert.equal(meta.alternates, undefined);
        urls.add(meta.openGraph.images[0].url);
    }
    assert.equal(urls.size, Object.keys(appPages).length);
});

test('all 30 admin workspace routes have dedicated saved banners and stay noindex without canonical URLs', async () => {
    assert.equal(Object.keys(adminPages).length, 30);
    const urls = new Set();
    for (const [key, info] of Object.entries(adminPages)) {
        await assertBannerPng(info.banner);
        const meta = adminMetadata(key);
        assert.equal(meta.openGraph.images[0].url, origin + info.banner);
        assert.equal(meta.robots.index, false);
        assert.equal(meta.robots.follow, false);
        assert.equal(meta.alternates, undefined);
        assert.equal(JSON.stringify(meta).includes('x-workspace-page'), false);
        urls.add(meta.openGraph.images[0].url);
    }
    assert.equal(urls.size, 30);
});

test('every page.tsx route in src/app resolves to a route-specific banner record and saved file', async () => {
    const pages = [];
    const walk = dir => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) walk(full);
            else if (entry.name === 'page.tsx') pages.push(full);
        }
    };
    walk(path.join('src', 'app'));

    // Plus the custom 404 route and the /auth gateway layout
    assert.ok(pages.length >= 47);
    const resolvedRoutes = new Set();

    for (const file of pages) {
        const rel = file.split(path.sep).filter(part => part !== '(public)' && part !== 'src' && part !== 'app' && part !== 'page.tsx');
        const route = '/' + rel.join('/');
        if (rel[0] === 'admin') {
            const adminKey = route === '/admin' ? '/' : route.slice('/admin'.length);
            assert.ok(Object.hasOwn(adminPages, adminKey), `Admin route ${route} missing adminPages entry`);
            const banner = adminPages[adminKey].banner;
            await assertBannerPng(banner);
            resolvedRoutes.add(route);
            continue;
        }
        if (Object.hasOwn(publicPages, route)) {
            assert.ok(publicBanners[route]);
            await assertBannerPng(publicBanners[route].path);
        } else if (Object.hasOwn(appPages, route)) {
            await assertBannerPng(appPages[route].banner);
        } else {
            assert.fail(`Route ${route} has no mapped metadata banner`);
        }
        resolvedRoutes.add(route);
    }
    assert.equal(resolvedRoutes.size, pages.length);
});
