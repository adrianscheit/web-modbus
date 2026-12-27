# WEB Modbus
https://adrianscheit.github.io/web-modbus/

Currently it is is only a "beta" version.

Currently it is without a license, so legally the default policy is applicable (where all author rights are reserved). 

## Goals: 
- simple "low-level" (regarding the Modbus protocol) Web Serial API Modbus toolset for most PC's (also MAC's), to easly debug a Modbus network, 
- that everyone could possible use it without a requirement to install a dedicated software (for browsers that supports Web Serial API)
- Does not matter if the phisical layer is:
    - RS485 (recomended)
    - RS422
    - RS232 (please do not)
    - TTL
    - or any other UART-type phisical network

## Notices:
- if the Modbus network does not work at all, this software will propably not help, first you should use a real osciloscope, where many problems, like missing terminators (typically 120 Ohm) are directly visible on the display (at edges of each bit are not squer), and where baud-rates can be also calculated (from distance between bits)
- obviously: all devices on a Modbus BUS, should be configured to the same Modbus mode, boud-rate and parity
- Modbus BUS will be empty if master is disconnected or malfunctioning
- the page requires JavaScript; browsers with JavaScript disabled show a `<noscript>` notice

### Done
- full-width layout so the sniffer table can use the whole window
- settings import/export as JSON while disconnected/connected (see below)
- opening serial port and disconnecting cleanly
- serial connection settings default to the Modbus standard (8 data bits for RTU, 7 for ASCII; 2 stop bits without parity, 1 with parity) while allowing non-standard data/stop bit overrides for diagnosing misconfigured devices
- sniffing functionality
- sending frames: known function codes are available in a select (with a custom function code option for any value 0-255), the hex data field is validated and framed with CRC (RTU) or LRC (ASCII) automatically
- UI sections for sending and sniffing are only shown while a serial connection is open
- handling errors in the incomming data
- handling fragmentation of the incoming frames
- protocol-bounded, error-tolerant framing for RTU and ASCII (see below)
- simulation mode: a local simulated Modbus network (no serial port is opened) with four demo slaves (energy meter, pump controller, valve actuator, temperature sensor), supporting read/write coils, discrete inputs, holding/input registers (FC 01, 02, 03, 04, 05, 06, 0F, 10), Modbus exception responses, broadcast writes, RTU/ASCII framing and optional background master polling traffic
- registers decoding support for types:
    - Uint8
    - Int8
    - Uint16
    - Int16
    - Uint32
    - Int32
    - Float32
    - Float64
- watched data addresses: define a label, a slave address (or any), a data address and a data format; matching values are extracted as additional rows and CSV entries
- sniffing table type column: frame received, frame sent, invalid frame and extracted user data are visually distinguished
- function code and data format lists in the UI (send form, watched addresses and decode options) are generated from a single source of truth in `src/` instead of being duplicated in `pages/index.html`

### Protocol behavior and sniffer limitations
This tool is a diagnostic sniffer, so framing is deliberately somewhat tolerant of noise while staying bounded by the Modbus serial-line limits:

- **RTU**: frames are found by scanning CRC-valid suffixes within a bounded candidate window of the maximum RTU ADU size (256 bytes). Leading garbage is reported as errored, valid frames embedded in noise are recovered, and fragmented or concatenated frames are reassembled. Invalid bytes cannot grow memory without bound. Because the scan is tolerant, CRC collisions in random noise are still possible (CRC is not a cryptographic check); results are a diagnostic aid, not a conformance test.
- **RTU timing**: the silence timeout is based on the standard t3.5 interval (`3.5 × 11 bits / baud` up to 19200 baud, fixed 1.75 ms above) with a small 1 ms guard for browser timer granularity. Web Serial and JavaScript timers are not real-time, so exact t3.5/t1.5 character timing cannot be guaranteed (also noted on the page).
- **ASCII**: frames must start with `:` and end with CR LF, use strict hexadecimal digits (lowercase accepted), validate LRC, and contain a payload of 2–254 bytes (address + function code + data). A new `:` resynchronizes after a malformed or incomplete frame, and untrusted input cannot grow the parser buffer beyond protocol bounds.

### Watched data addresses
In the **Watched addresses** fieldset of the sniffer section you can define labels for specific data addresses, each with a slave address (or **any**) and a data format (the register formats above plus **Bool**). Watches are kept in memory only and are cleared by reloading the page.

- The watch list is applied to every frame added to the sniffing table. When a frame covers a watched address, an additional **🎯 extracted** row is added with the label and the decoded value in the selected format.
- Write requests are decoded directly from the frame data: FC05/FC06 (single coil/register) and FC0F/FC10 (multiple coils/registers). Note that FC05/FC06 echoes from a slave carry the same address and value, so a sniffed write may produce extracted rows for both the request and the echo.
- Read requests (FC01–FC04) do not contain values, so the response is correlated with the most recent read request for the same slave and function code. If the sniffer starts in the middle of a transaction, a response without a pending request cannot be mapped to addresses and produces no extracted row. Broadcast reads have no response.
- Register formats apply to register functions (FC03/04/06/10) and map a watch address to register offset `(address - start) * 2` bytes; **Bool** applies to coil/discrete input functions (FC01/02/05/0F). Single-byte formats (Uint8/Int8) decode the high byte of the addressed register.
- The extra **Type** column in the table (and in the CSV export) distinguishes `↓ received`, `↑ sent`, `⚠ invalid` and `🎯 extracted` rows. Extracted rows are included in the CSV download.

### Settings import and export
The connection card has a JSON settings button whose behavior depends on the connection state:

- **Not connected** — **📂 Import settings** loads a JSON file with all user inputs (connection source, mode, baud rate, parity, data bits, stop bits, simulated traffic option, send form fields, register decode options and watched addresses) and starts the selected connection automatically. With **Connection source → Serial port** the browser still shows its port permission prompt; if the browser rejects the automatic port request, click **Connect**. Simulation mode starts immediately.
- **Connected** — **💾 Export settings** downloads the current settings as `web-modbus settings <timestamp>.json` without disconnecting or interrupting the session.

The imported file is untrusted input: the JSON is size-bounded and every field (function code, slave address, watch labels/addresses/formats, data decode types, hex data, baud rate) is validated before any value is applied to the forms. Invalid files show an error and leave the current configuration unchanged. Settings files are only read locally; nothing is uploaded.

### Simulation mode
Select **Connection source → Simulated network (no serial port)** in the connection form to try the app without any hardware. No serial port is requested or opened, and simulation mode also works in browsers without the Web Serial API.

- The simulated bus contains four demo slaves (addresses 1–4, each with a 10 000-item sparse address space; unwritten values read as 0 / false). The devices and their seeded values are listed in the connection form.
- Frames sent with the send form are handled by the simulated slaves and answered with real Modbus RTU (CRC) or ASCII (LRC) wire frames that are parsed back through the regular sniffer path, so decoding, table entries and CSV export behave as with a serial connection.
- Supported functions are 01 Read Coils, 02 Read Discrete Inputs, 03 Read Holding Registers, 04 Read Input Registers, 05 Write Single Coil, 06 Write Single Register, 0F Write Multiple Coils and 10 Write Multiple Registers. Unsupported functions and malformed requests return Modbus exception responses; unknown slave addresses and read broadcasts do not respond (like a real bus).
- Broadcast writes (address 0) are applied to every simulated slave without a response.
- The **Generate simulated master polling traffic** option periodically polls the demo slaves so the sniffer shows request/response traffic without manual sends.
- Response delays are approximated from the selected baud rate, and simulated responses are cancelled on disconnect.

### References
Links to the official specification documents published by the Modbus Organization (external links only; no standard documents are redistributed in this repository):

- Modbus Organization specifications: https://www.modbus.org/specs.php
- MODBUS over Serial Line Specification and Implementation Guide V1.02:
  - https://modbus.org/docs/Modbus_over_serial_line_V1_02.pdf
  - archived copy: https://web.archive.org/web/20250910152913if_/https://www.modbus.org/docs/Modbus_over_serial_line_V1_02.pdf
- MODBUS Application Protocol Specification V1.1b3:
  - https://modbus.org/docs/Modbus_Application_Protocol_V1_1b3.pdf
  - archived copy: https://web.archive.org/web/20250825211935/https://www.modbus.org/docs/Modbus_Application_Protocol_V1_1b3.pdf

Check the Modbus Organization site for the current official versions and terms before reusing or redistributing any specification document.

### TODO
- deeper unit testing for the DOM layer (`src/dom.ts`, `src/main.ts`) (decoding, framing, frame model, watched address extraction and CSV-safe formatting are covered with `bun test --coverage`; the main browser flows, including simulation RTU/ASCII, watched addresses, CSV download, the Web Serial fallback and a mocked Web Serial port, are covered by Playwright end-to-end tests)

### Security
`pages/index.html` sets a strict Content-Security-Policy (no inline scripts or styles) and a `no-referrer` referrer policy via `<meta>` tags.
Headers that browsers only accept as HTTP response headers (`X-Content-Type-Options`, `Permissions-Policy`, `Strict-Transport-Security`, `X-Frame-Options`/CSP `frame-ancestors`) cannot be set from HTML and must be configured on the web server or hosting platform when it supports custom response headers. GitHub Pages does not support custom response headers.

### Local development
Requires [Bun](https://bun.sh/).

```sh
bun install # dependencies
bun test # unit tests
bun run test # typecheck + unit tests
bun test --coverage # unit tests with coverage
bunx playwright install chromium # one-time browser download for E2E tests (use --with-deps on Linux CI)
bun run test:e2e # Playwright E2E tests (builds the bundle and starts the dev server on port 4173)
bun run build # bundle src/main.ts -> pages/main.js
bun start # build and serve pages on http://localhost:8080, then open the browser
bun run dev # rebuild pages/main.js on change and serve pages/ (set PORT to change port)
```

`scripts/serve.ts` is a minimal static server for `pages/` with no build step, watchers or injected scripts, so `bun start`, `bun run dev` and the Playwright e2e server all serve the same production-like files (and the page CSP stays strict). `bun run dev` runs `bun build --watch` alongside `bun --hot scripts/serve.ts`; changes to `src/` rebuild `pages/main.js`, but there is no browser HMR/live reload, so refresh the browser manually. `pages/index.html` loads the generated bundle with a `?v=` query: bump it whenever `main.js` and the HTML contract change (table columns, form fields, options) so browsers do not mix an older cached bundle with the updated page.

Playwright tests live in `e2e/` as `*.e2e.ts` (not `*.spec.ts`, so Bun's test runner does not pick them up). They use the built-in simulation mode for the main Modbus RTU/ASCII flows, so no serial hardware is needed; the Web Serial path is covered with a test-only mocked `navigator.serial` injected before page load, plus a test that hides `navigator.serial` to verify the unsupported-browser fallback.

Project layout: browser code is in `src/`, unit tests are in `tests/`, Playwright end-to-end tests are in `e2e/`, local dev/tooling scripts are in `scripts/`, and the deployable static site is `pages/`.

### Continuous integration and deployment
GitHub Actions runs `bun run test` (typecheck + tests), `bun run build` and `bun run test:e2e` for every pull request and push to `main` (`.github/workflows/pipeline.yml`). Push and manually dispatched runs on `main` that pass the checks are deployed to GitHub Pages. Dependabot keeps the Bun lockfile and GitHub Actions versions up to date (`.github/dependabot.yml`); its pull requests are reviewed and merged manually after the checks pass.

Contributors and AI agents should also follow [AGENTIC.md](AGENTIC.md) for security, protocol-quality and testing practices.

```sh
git config --global user.name "<First Last>"
git config --global user.email "<address@server.domain>"
ssh-keygen -t ed25519
cat ~/.ssh/id_ecdsa.pub # copy to GitHub
```
