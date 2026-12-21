// Development runner: rebuilds pages/main.js on src/ changes and serves pages/.
// Run with: bun run dev (set PORT/HOST to change the address)
import {resolve} from "node:path";

const projectRoot = resolve(__dirname, '..');

const build = Bun.spawn([
    'bun', 'build', './src/main.ts',
    '--outdir', './pages',
    '--target', 'browser',
    '--watch',
    '--no-clear-screen',
], {cwd: projectRoot, stdout: 'inherit', stderr: 'inherit'});

const server = Bun.spawn([
    'bun', '--hot', 'scripts/serve.ts',
], {cwd: projectRoot, stdout: 'inherit', stderr: 'inherit'});

const stop = (): void => {
    build.kill();
    server.kill();
};

process.on('SIGINT', stop);
process.on('SIGTERM', stop);

const watchExit = async (): Promise<void> => {
    const exitCode = await Promise.race([build.exited, server.exited]);
    stop();
    process.exit(exitCode);
};

void watchExit();

