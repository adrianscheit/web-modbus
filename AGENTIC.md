# AGENTIC.md — Security and quality guidance

Try to keep answers short if possible and BLUF.

This repository is a small, static, browser-based Modbus RTU/ASCII sniffer. It has no backend and no runtime dependencies. Changes by contributors and AI coding agents should preserve the existing security posture and protocol quality.

## Security practices

- **Static site and Content Security Policy**: `pages/index.html` defines a strict CSP (`default-src 'self'`, `script-src 'self'`, `style-src 'self'`, `object-src 'none'`, `base-uri 'none'`, `frame-src 'none'`) and `no-referrer`. Do not add inline scripts, inline styles, external scripts/styles/fonts, `eval`, `new Function`, or dynamic code execution. Keep the CSP at least as strict as it is now.
- **No data collection or exfiltration**: the page uses no cookies, analytics, remote requests, storage APIs or telemetry. Sniffed Modbus traffic may contain sensitive industrial data; never transmit it anywhere, never add remote logging or external calls, and keep the CSV download local-only.
- **DOM safety**: captured device bytes are untrusted input. Render UI text through DOM APIs with text nodes / `textContent` (the pattern used in `src/dom.ts`), never through raw `innerHTML` or string-built HTML. Keep CSV escaping in place.
- **Web Serial permissions**: access serial ports only through the user-initiated `navigator.serial.requestPort()` flow, keep the unsupported-browser fallback, and never bypass browser permission or auto-open ports.
- **Input and resource bounds**: validate numeric inputs and byte ranges, reject invalid baud rates, and keep parser buffers bounded by Modbus protocol limits. Never introduce unbounded arrays or loops driven by serial input.
- **Supply chain and CI**: avoid new runtime dependencies; keep development dependencies minimal and locked (`bun.lock`). Workflow-wide permissions stay least-privilege (`contents: read`); only the Pages deploy job adds `pages: write` and `id-token: write`. Dependabot updates (`.github/dependabot.yml`) are auto-merged by the pipeline's `auto-merge` job: it runs on `pull_request_target` only for open `dependabot/*` pull requests authored by `dependabot[bot]`, waits for the `pull_request` `Checks` check run on the PR head commit to succeed, and never checks out PR code; its `contents`/`pull-requests`/`actions` write and `checks` read permissions must not be reused elsewhere. Do not add secrets to the repository or workflows; use the built-in `GITHUB_TOKEN`.
- **External references**: link to official Modbus Organization documents for reference only; do not redistribute specification PDFs or large excerpts in the repository. Verify current official links and terms before redistributing anything.

## Quality and protocol practices

- **Protocol limits in one place**: keep Modbus limits and timing in `src/modbus-limits.ts` (RTU/ASCII sizes, t3.5 helper, exception codes and descriptions). Do not reintroduce arbitrary magic limits such as the old 2300-byte RTU buffer.
- **Single source of truth**: keep function code numbers/descriptions/classification in `src/function-codes.ts` and register data formats (list, byte sizes, decoding) in `src/data-field-strategy.ts`. Generate UI options (send form function codes, watched address formats, decode checkboxes) from those definitions instead of listing them in `pages/index.html`. The page requires JavaScript and shows a `<noscript>` notice when it is disabled.
- **Tolerant sniffer semantics**: RTU framing intentionally recovers CRC-valid frames embedded in noise within the maximum 256-byte ADU window and reports invalid/overflow bytes as errored. ASCII parsing is strict about hex digits, LRC, payload length and CR LF framing while resynchronizing on `:`. Document behavior changes in `README.md`.
- **Non-real-time limitations**: browser timers and Web Serial chunking cannot guarantee exact t3.5/t1.5 timing. Keep the small timer guard documented; do not claim strict conformance timing.
- **Pure protocol modules**: keep `src/mode/*`, `src/send-frame.ts`, `src/serial-line-options.ts`, `src/data-field-strategy.ts`, `src/function-codes.ts`, `src/frame.ts`, `src/address-watch.ts`, `src/sniffer-log.ts`, `src/simulated-network.ts` and `src/simulation-connection.ts` free of DOM dependencies. `ModeStrategy.receive()` must handle malformed wire data by reporting errors, not throwing. `send()` should validate byte values. Send frame input validation (slave address, function code, hex data field) belongs in `src/send-frame.ts` and is unit-tested. Watched address input parsing/validation and frame extraction belong in `src/address-watch.ts` and are unit-tested; keep watch lists bounded and never let serial data drive unbounded work.
- **Simulation mode**: never request or open a serial port in simulation mode, and keep it usable when `navigator.serial` is unavailable. Simulated responses must use the selected `ModeStrategy` framing and receive path. Simulated request handling must stay in the pure modules above, handle malformed input without throwing, bound quantities/addresses using `src/modbus-limits.ts`, and clear all simulated timers on disconnect or cleanup. Simulated slaves are in-memory demo devices only; they must not open network sockets or make remote requests.
- **TypeScript strictness**: the project uses `strict: true`. Run `bunx tsc --noEmit` via `bun run test` before finishing; do not weaken tsconfig or add `any` to silence real errors.
- **Tests**:
  - Place `*.spec.ts` files in `tests/` and use Bun's Jest-compatible globals (`describe`, `test`, `expect`, `jest.fn()`, fake timers).
  - Cover valid frames, malformed input, minimum/maximum boundaries, overflow, fragmentation, noise recovery and reconvergence.
  - Use fake timers for timeout tests and clean them up in `afterEach`/end of test; avoid real sleeps.
  - Keep 100% function/line coverage for the pure protocol modules (`bun test --coverage`).
  - Place Playwright tests in `e2e/` named `*.e2e.ts` (so `bun test` does not run them) and use `@playwright/test`. Prefer simulation mode for hardware-free browser flows. Do not add production test hooks: for Web Serial coverage, mock `navigator.serial` only from the test via `page.addInitScript`, or hide it to verify the fallback.
  - Keep E2E assertions independent of real timers/background polling where possible (disable simulated background traffic for deterministic rows); never require a physical serial device.
- **Build artifact and tooling**: `pages/main.js` is generated and gitignored. Do not edit it by hand; update `src/` and run `bun run build`. Browser code lives in `src/`, unit tests in `tests/`, Playwright end-to-end tests in `e2e/`, and local tooling such as `scripts/serve.ts` and `scripts/dev.ts` in `scripts/` (not bundled or deployed).
- **Docs and examples**: update `README.md`, `AGENTIC.md` and, when protocol behavior changes, the manual examples in `scripts/inline-int-example.ts`. Keep existing code style (4 spaces, semicolons, imports without spaces inside braces).

## Required validation before finishing

```sh
bun run test        # tsc --noEmit + bun test
bun test --coverage # protocol modules should remain at 100% lines/functions
bun run build       # verify browser bundle builds
bun run test:e2e    # Playwright E2E tests (requires Chromium; builds bundle + starts dev server)
git status/diff     # confirm only intended files changed, no generated/secrets
```

## Known limitations

- Browser/Web Serial is not real-time: t3.5 is approximated with a 1 ms guard and t1.5 violations cannot be detected reliably.
- RTU CRC-based resync is tolerant by design and can theoretically produce a CRC-collision false positive in heavy noise.
- DOM-coupled modules (`src/dom.ts`, `src/main.ts`) require a browser `document` at import time and are not unit-tested under Bun; keep protocol decoding and frame formatting in the pure modules (`src/data-field-strategy.ts`, `src/function-codes.ts`, `src/frame.ts`, `src/mode/*`, `src/send-frame.ts`) so it stays testable. Browser flows are covered by Playwright tests in `e2e/`.
- Playwright's Chromium has no usable fake Web Serial device flag; Web Serial E2E coverage relies on a test-only `navigator.serial` mock (and simulation mode covers the protocol/UI path without serial ports).

## References

- Modbus Organization specifications: https://www.modbus.org/specs.php
- MODBUS over Serial Line Specification and Implementation Guide V1.02 (official PDF): https://modbus.org/docs/Modbus_over_serial_line_V1_02.pdf
- MODBUS Application Protocol Specification V1.1b3 (official PDF): https://modbus.org/docs/Modbus_Application_Protocol_V1_1b3.pdf
