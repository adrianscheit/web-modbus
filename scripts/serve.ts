// Minimal static server for the deployable pages/ directory (no build, no watchers, no injection).
// Run with: bun run scripts/serve.ts [--open] (set PORT/HOST to change the address)
import {extname, resolve, sep} from "node:path";

const projectRoot = resolve(__dirname, '..');
const pagesDir = resolve(projectRoot, 'pages');

const contentTypes: Record<string, string> = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.ico': 'image/x-icon',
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
        console.log(`[serve] could not open a browser automatically; open ${url} manually`);
    }
};

const port = Number(process.env.PORT ?? 8080);
const hostname = process.env.HOST ?? '127.0.0.1';
const server = Bun.serve({
    port,
    hostname,
    fetch(request) {
        if (request.method !== 'GET' && request.method !== 'HEAD') {
            return new Response('Method not allowed', {status: 405});
        }
        return serveStatic(new URL(request.url).pathname);
    },
});

console.log(`[serve] serving ${pagesDir} at ${server.url}`);

if (process.argv.includes('--open')) {
    openInBrowser(server.url.toString());
}
