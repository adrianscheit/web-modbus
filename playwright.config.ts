import {defineConfig} from "@playwright/test";

const port = 4173;
const baseURL = `http://127.0.0.1:${port}`;

// End-to-end tests run against the real page bundle served from pages/.
// Tests are named *.e2e.ts so Bun's `bun test` (which discovers *.spec.ts) never tries to run them.
export default defineConfig({
    testDir: './e2e',
    testMatch: '**/*.e2e.ts',
    fullyParallel: true,
    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 2 : 0,
    reporter: 'list',
    timeout: 30_000,
    use: {
        baseURL,
        trace: 'on-first-retry',
    },
    projects: [
        {
            name: 'chromium',
            use: {browserName: 'chromium'},
        },
    ],
    webServer: {
        command: 'bun run build && bun run scripts/serve.ts',
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 60_000,
        env: {PORT: String(port)},
    },
});
