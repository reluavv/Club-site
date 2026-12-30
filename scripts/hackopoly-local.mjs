// Run Next against only the dedicated demo emulators. Neither dotenv files
// nor the invoking shell's Firebase, GCP, or mail credentials are inherited.
import { spawn } from 'node:child_process';
import { cpSync, existsSync, lstatSync, mkdtempSync, rmSync, symlinkSync, watch } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { createConnection } from 'node:net';
import { isAbsolute, join, normalize, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const root = resolve(import.meta.dirname, '..');
const target = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'relu-hackopoly-'));
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => /^(PATH|PATHEXT|SYSTEMROOT|COMSPEC|WINDIR|USERPROFILE|APPDATA|LOCALAPPDATA|HOME|TMP|TEMP|TMPDIR|LANG)$/i.test(key)));
Object.assign(env, {
    FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9197', FIRESTORE_EMULATOR_HOST: '127.0.0.1:8197',
    // A strictly local project has no GCE metadata endpoint to discover.
    METADATA_SERVER_DETECTION: 'none',
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: 'demo-relu', NEXT_PUBLIC_FIREBASE_API_KEY: 'demo-relu-fake-key',
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: 'demo-relu.firebaseapp.com', NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: 'demo-relu.appspot.com',
    NEXT_PUBLIC_FIRESTORE_DATABASE_ID: 'demo-db', FIRESTORE_DATABASE_ID: 'demo-db',
    APP_ORIGIN: 'http://127.0.0.1:3427', ADMIN_ENTRY_SEGMENT: randomBytes(18).toString('hex'), NEXT_TELEMETRY_DISABLED: '1',
});
const restartDrill = process.argv.includes('--restart-drill');
const devPort = process.argv.includes('--dev-3000') ? '3000' : process.argv.includes('--dev-3429') ? '3429' : '3427';
env.APP_ORIGIN = `http://${devPort === '3000' ? 'localhost' : '127.0.0.1'}:${devPort}`;
const benchmark = process.argv.includes('--auction-benchmark');
const standaloneSmoke = benchmark || restartDrill || process.argv.includes('--standalone-smoke');
const sinkArg = process.argv.find(arg => arg.startsWith('--mail-sink='));
if (sinkArg) {
    const sink = sinkArg.slice('--mail-sink='.length);
    if (!isAbsolute(sink) || !existsSync(sink) || !lstatSync(sink).isDirectory()) {
        rmSync(target, { recursive: true, force: true });
        throw new Error('--mail-sink requires an existing absolute directory (use a native path on Windows).');
    }
    env.HACKOPOLY_LOCAL_MAIL_DIR = resolve(sink);
}
const build = standaloneSmoke || process.argv.includes('--build');
if (!build && process.env.HACKOPOLY_TEST_SCHEDULER_SECRET) env.HACKOPOLY_SCHEDULER_SECRET = process.env.HACKOPOLY_TEST_SCHEDULER_SECRET;
if (standaloneSmoke) env.APP_ORIGIN = 'http://127.0.0.1:3428';
if (restartDrill || benchmark) env.HACKOPOLY_SCHEDULER_SECRET = randomBytes(32).toString('hex');
let watcher;
const pendingSync = new Map();
const safe = file => !/(^|[\\/])\.env|\.(?:pem|key)$/i.test(file);
try {
    for (const name of ['src', 'public', 'tsconfig.json', 'package.json', 'package-lock.json', 'next.config.mjs', 'postcss.config.js', 'tailwind.config.ts']) {
        cpSync(join(root, name), join(target, name), { recursive: true, filter: safe });
    }
    // Build against the real dependency tree inside the scratch root. A junction
    // resolves back to the developer checkout and the standalone tracer omits it.
    if (build) cpSync(join(root, 'node_modules'), join(target, 'node_modules'), { recursive: true, verbatimSymlinks: true });
    else symlinkSync(join(root, 'node_modules'), join(target, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
    const next = join(target, 'node_modules', 'next', 'dist', 'bin', 'next');
    if (!build) {
        for (const port of [9197, 8197]) {
            const probe = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(3000) }).catch(() => null);
            if (!probe) throw new Error(`Hackopoly demo emulator is not listening on 127.0.0.1:${port}. Start the local Firebase configuration first.`);
        }
        watcher = watch(join(root, 'src'), { recursive: true }, (_event, file) => {
            if (!file || !safe(file) || isAbsolute(file) || normalize(file).startsWith('..')) return;
            clearTimeout(pendingSync.get(file));
            // Editors can truncate, replace, and write a file in separate steps.
            // Copy once the notifications settle so HMR sees a complete edit.
            pendingSync.set(file, setTimeout(() => {
                pendingSync.delete(file);
                const source = join(root, 'src', file);
                const destination = join(target, 'src', file);
                try {
                    if (existsSync(source)) {
                        const stat = lstatSync(source);
                        if (stat.isFile()) cpSync(source, destination, { filter: safe });
                        else if (stat.isDirectory()) cpSync(source, destination, { recursive: true, filter: safe });
                    } else rmSync(destination, { recursive: true, force: true });
                } catch (error) { console.warn(`Hackopoly source sync skipped ${file}: ${error.code ?? 'unknown error'}`); }
            }, 150));
        });
    }
    console.log(build ? 'Building isolated Hackopoly scratch app.' : `Starting isolated Hackopoly dev server at ${env.APP_ORIGIN} (source updates enabled).`);
    const args = build ? ['build', '--webpack'] : ['dev', '--webpack', '-H', '127.0.0.1', '-p', devPort];
    const child = spawn(process.execPath, [next, ...args], { cwd: target, env, stdio: 'inherit' });
    function stopNext(signal) {
        // Next dev launches a worker on Windows. Killing only its parent can
        // leave a listener pointing at a removed scratch directory.
        if (process.platform === 'win32' && child.pid) {
            const stop = spawn('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
            stop.once('error', () => child.kill(signal));
        } else child.kill(signal);
    }
    const onInterrupt = () => stopNext('SIGINT');
    const onTerminate = () => stopNext('SIGTERM');
    process.once('SIGINT', onInterrupt);
    process.once('SIGTERM', onTerminate);
    process.exitCode = await new Promise((done, reject) => { child.once('exit', code => done(code ?? 1)); child.once('error', reject); });
    process.removeListener('SIGINT', onInterrupt);
    process.removeListener('SIGTERM', onTerminate);
    if (standaloneSmoke && process.exitCode === 0) {
        const buildRoot = join(target, '.next');
        const bundle = join(buildRoot, 'standalone');
        cpSync(join(buildRoot, 'static'), join(bundle, '.next', 'static'), { recursive: true });
        cpSync(join(target, 'public'), join(bundle, 'public'), { recursive: true });
        // Relocate the bundle and remove the build tree's dependencies so Node
        // cannot mask a missing traced dependency by resolving it from a parent.
        const relocated = join(target, 'standalone-smoke');
        cpSync(bundle, relocated, { recursive: true });
        rmSync(join(target, 'node_modules'), { recursive: true, force: true });
        let server;
        let exited;
        const listening = () => new Promise(resolve => {
            const socket = createConnection({ host: '127.0.0.1', port: 3428 });
            socket.once('connect', () => { socket.destroy(); resolve(true); });
            socket.once('error', () => resolve(false));
            socket.setTimeout(1000, () => { socket.destroy(); resolve(false); });
        });
        const startServer = async () => {
            if (await listening()) throw new Error('Port 3428 is already in use; refusing to probe an unrelated server.');
            server = spawn(process.execPath, ['server.js'], { cwd: relocated, env: { ...env, HOSTNAME: '127.0.0.1', PORT: '3428' }, stdio: 'inherit' });
            exited = new Promise((done, reject) => { server.once('exit', done); server.once('error', reject); });
            const until = Date.now() + 20000;
            for (;;) {
                if (await listening()) return;
                if (server.exitCode !== null || Date.now() >= until) throw new Error('Relocated standalone listener did not become ready.');
                await new Promise(done => setTimeout(done, 150));
            }
        };
        const stopServer = async () => { if (server?.exitCode === null) server.kill(); if (exited) await exited; };
        try {
            await startServer();
            const archive = process.argv.find(arg => arg.startsWith('--archive='))?.slice('--archive='.length);
            if (archive && !/^TEST-[A-Z0-9-]{1,18}$/.test(archive)) throw new Error('Use a synthetic TEST edition code.');
            const paths = [['/robots.txt', 'User-Agent'], ['/api/hackopoly/banner', null], ['/hackopoly', 'Hackopoly'], ['/', '<html']];
            if (archive) paths.push([`/hackopoly/editions/${archive}`, 'Synthetic archive']);
            for (const [path, marker] of paths) {
                const end = Date.now() + 90_000;
                let result;
                let lastError;
                while (!result && Date.now() < end && server.exitCode === null) {
                    result = await fetch(`${env.APP_ORIGIN}${path}`, { signal: AbortSignal.timeout(80_000) }).catch(error => { lastError = error; return null; });
                    if (!result) await new Promise(done => setTimeout(done, 250));
                }
                if (!result?.ok) throw new Error(`Standalone ${path} did not return 200 (${result?.status ?? 'unreachable'}).`, { cause: lastError });
                if (marker && !(await result.text()).includes(marker)) throw new Error(`Standalone ${path} omitted ${marker}.`);
                if (!marker) {
                    await result.json();
                    if (!result.headers.get('cache-control')?.includes('no-store')) throw new Error('Banner response is cacheable.');
                }
                console.log(`Relocated standalone: ${path} HTTP 200`);
            }
            if (restartDrill) {
                const { verifyAuctionRestart } = await import('../tests/hackopolyRestart.mjs');
                await verifyAuctionRestart({ origin: env.APP_ORIGIN, secret: env.HACKOPOLY_SCHEDULER_SECRET, stopServer, startServer });
            }
            if (benchmark) {
                const drill = spawn(process.execPath, [join(root, 'tests', 'hackopolyAuctionFlow.mjs')], { cwd: root,
                    env: { ...env, HACKOPOLY_BENCHMARK_ORIGIN: env.APP_ORIGIN, HACKOPOLY_TEST_SCHEDULER_SECRET: env.HACKOPOLY_SCHEDULER_SECRET }, stdio: 'inherit' });
                const code = await new Promise((done, reject) => { drill.once('exit', done); drill.once('error', reject); });
                if (code !== 0) throw new Error(`Standalone auction rehearsal failed (exit ${code}).`);
            }
        } finally { await stopServer(); }
    }
} finally {
    watcher?.close();
    for (const timer of pendingSync.values()) clearTimeout(timer);
    rmSync(target, { recursive: true, force: true, maxRetries: 3 });
}
