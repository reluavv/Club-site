import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = new URL('../', import.meta.url);
const publicDir = new URL('public/', root);
const output = new URL('images/prebuilt/', publicDir);
const manifest = new URL('src/lib/bundledImages.json', root);
const jobs = new Map([
    ['/images/banner.png', [480, 768, 1200]],
    ['/images/event-placeholder.jpg', [384, 640, 960]],
    ['/images/hero-logo.png', [480, 768, 960]],
    ['/images/light_text_logo.png', [80, 160, 240, 480, 768, 960]],
    ['/images/placeholder-user.jpg', [96, 192, 288]],
    ...['beauty', 'crystal', 'dude', 'sun'].map(name => [`/images/seaofsorrow/${name}.png`, [112, 224, 336]]),
    ['/images/seaofsorrow/john.png', [56, 112, 142]],
]);

for (const name of (await readdir(new URL('images/founders/', publicDir))).sort()) {
    if (/\.(jpe?g|png)$/i.test(name)) jobs.set(`/images/founders/${name}`, [96, 192, 288]);
}
for (const entry of (await readdir(new URL('avatars/', publicDir), { recursive: true, withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
    if (entry.isFile() && /\.(jpe?g|png)$/i.test(entry.name)) {
        const group = entry.parentPath.split(/[/\\]/).pop();
        jobs.set(`/avatars/${group}/${entry.name}`, [96, 192, 320]);
    }
}

await mkdir(output, { recursive: true });
const records = {};
for (const [source, sizes] of [...jobs].sort(([a], [b]) => a < b ? -1 : 1)) {
    const input = await readFile(new URL(source.slice(1), publicDir));
    const metadata = await sharp(input).metadata();
    if (metadata.pages > 1) throw new Error(`Refusing to flatten animation: ${source}`);
    const square = source.startsWith('/images/founders/');
    const maxWidth = square ? Math.min(metadata.autoOrient.width, metadata.autoOrient.height) : metadata.autoOrient.width;
    const widths = [...new Set(sizes.map(width => Math.min(width, maxWidth)))];
    const stem = source.split('/').at(-1).replace(/\.[^.]+$/, '');
    const files = [];
    for (const width of widths) {
        const bytes = await sharp(input).autoOrient().resize({ width, height: square ? width : undefined, position: 'centre', withoutEnlargement: true })
            .webp({ quality: source.includes('/founders/') ? 86 : 84, alphaQuality: 100 }).toBuffer();
        const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 16);
        const filename = `${stem}.${width}.${hash}.webp`;
        await writeFile(new URL(filename, output), bytes);
        files.push({ width, file: filename });
    }
    records[source] = files;
}
await writeFile(manifest, `{
${Object.entries(records).map(([key, value]) => `    ${JSON.stringify(key)}: ${JSON.stringify(value)}`).join(",\n")}
}
`);
console.log(`Built ${Object.keys(records).length} image sets in ${fileURLToPath(output)}`);
