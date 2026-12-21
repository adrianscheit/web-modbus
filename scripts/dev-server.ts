// Local development server with build-on-change and browser live reload.
// Run with: bun run dev
import {watch} from "node:fs";
import {extname, resolve, sep} from "node:path";

const projectRoot = resolve(__dirname, '..');
const srcDir = resolve(projectRoot, 'src');
const pagesDir = resolve(projectRoot, 'pages');
const encoder = new TextEncoder();
const clients = new Set<ReadableStreamDefaultController<Uint8Array>>();

const contentTypes: Record<string, string> = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.ico': 'image/x-icon',
};

const liveReloadScript = `(() => {
    const events = new EventSource('/__dev/events');
    events.onmessage = () => location.reload();
})();
`;

const buildBundle = async (): Promise<boolean> => {
    const result = await Bun.build({
        entrypoints: [resolve(srcDir, 'main.ts')],
        outdir: pagesDir,
        target: 'browser',
    });
    if (!result.success) {
        result.logs.forEach((log) => console.error(log));
        return false;
    }
    return true;
};

const notifyReload = (): void => {
    const message = encoder.encode('data: reload\n\n');
    clients.forEach((client) => {
        try {
            client.enqueue(message);
        } catch {
            clients.delete(client);
        }
    });
};

const createEventStream = (request: Request): Response => {
    let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
    const stream = new ReadableStream<Uint8Array>({
        start(c) {
            controller = c;
            clients.add(c);
            c.enqueue(encoder.encode(': connected\n\n'));
        },
        cancel() {
            if (controller) {
                clients.delete(controller);
            }
        },
    });
    request.signal.addEventListener('abort', () => {
        if (controller) {
            clients.delete(controller);
        }
    });
    return new Response(stream, {
        headers: {
            'content-type': 'text/event-stream',
            'cache-control': 'no-cache, no-transform',
            'x-accel-buffering': 'no',
        },
    });
};

const serveStatic = async (pathname: string): Promise<Response> => {
    let relativePath: string;
    try {
        relativePath = decodeURIComponent(pathname).replace(/^\/+/, '');
    } catch {
        return new Response('Bad request', {status: 400});
    }
    if (!relativePath) {
        relativePath = 'index.html';
    }
    const filePath = resolve(pagesDir, relativePath);
    if (filePath !== pagesDir && !filePath.startsWith(pagesDir + sep)) {
        return new Response('Not found', {status: 404});
    }
    const file = Bun.file(filePath);
    if (!(await file.exists())) {
        return new Response('Not found', {status: 404});
    }
    const headers: Record<string, string> = {'cache-control': 'no-store'};
    const type = contentTypes[extname(filePath)] ?? file.type;
    if (type) {
        headers['content-type'] = type;
    }
    if (extname(filePath) === '.html') {
        const html = await file.text();
        const liveScriptTag = '<script src="/__live-reload.js"></script>';
        const body = html.includes('</body>')
            ? html.replace('</body>', `${liveScriptTag}\n</body>`)
            : `${html}\n${liveScriptTag}`;
        return new Response(body, {headers});
    }
    return new Response(file, {headers});
};

const openInBrowser = (url: string): void => {
    const command = process.platform === 'darwin'
        ? ['open', url]
        : process.platform === 'win32'
            ? ['cmd', '/c', 'start', '', url]
            : ['xdg-open', url];
    try {
        const child = Bun.spawn(command, {stdout: 'ignore', stderr: 'ignore'});
        child.unref();
    } catch {
        console.log(`[dev] could not open a browser automatically; open ${url} manually`);
    }
};

const port = Number(process.env.PORT ?? 8080);
const hostname = process.env.HOST ?? '127.0.0.1';
const server = Bun.serve({
    port,
    hostname,
    async fetch(request) {
        const url = new URL(request.url);
        if (url.pathname === '/__live-reload.js') {
            return new Response(liveReloadScript, {
                headers: {
                    'content-type': 'text/javascript; charset=utf-8',
                    'cache-control': 'no-store',
                },
            });
        }
        if (url.pathname === '/__dev/events') {
            return createEventStream(request);
        }
        if (request.method !== 'GET' && request.method !== 'HEAD') {
            return new Response('Method not allowed', {status: 405});
        }
        return serveStatic(url.pathname);
    },
});

console.log(`[dev] serving ${pagesDir} at ${server.url}`);

if (process.argv.includes('--open')) {
    openInBrowser(server.url.toString());
}

let pendingTimer: ReturnType<typeof setTimeout> | undefined;
let building = false;
let rebuildQueued = false;

const rebuildAndReload = async (): Promise<void> => {
    if (building) {
        rebuildQueued = true;
        return;
    }
    building = true;
    try {
        console.log('[dev] source changed, rebuilding...');
        const ok = await buildBundle();
        if (ok) {
            console.log('[dev] build ok, reloading browser');
            notifyReload();
        } else {
            console.error('[dev] build failed, fix errors to reload');
        }
    } finally {
        building = false;
        if (rebuildQueued) {
            rebuildQueued = false;
            void rebuildAndReload();
        }
    }
};

const schedule = (action: () => void): void => {
    if (pendingTimer) {
        clearTimeout(pendingTimer);
    }
    pendingTimer = setTimeout(() => {
        pendingTimer = undefined;
        action();
    }, 120);
};

const fileName = (filename: string | Buffer | null | undefined): string => {
    if (!filename) {
        return '';
    }
    return typeof filename === 'string' ? filename : filename.toString();
};

watch(srcDir, {recursive: true}, (_event, filename) => {
    const name = fileName(filename);
    if (!name) {
        return;
    }
    schedule(() => void rebuildAndReload());
});

watch(pagesDir, (_event, filename) => {
    const name = fileName(filename);
    if (!name || name === 'main.js' || name.endsWith('.map')) {
        return;
    }
    schedule(notifyReload);
});

buildBundle().then((ok) => {
    if (ok) {
        console.log('[dev] initial build ok');
    } else {
        console.error('[dev] initial build failed');
    }
});

setInterval(() => {
    const ping = encoder.encode(': ping\n\n');
    clients.forEach((client) => {
        try {
            client.enqueue(ping);
        } catch {
            clients.delete(client);
        }
    });
}, 25_000);

