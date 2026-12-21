import {expect, test} from "@playwright/test";

const crc16 = (bytes: readonly number[]): number[] => {
    let crc = 0xffff;
    bytes.forEach((byte) => {
        crc ^= byte;
        for (let bit = 0; bit < 8; ++bit) {
            const xor = crc & 1;
            crc >>= 1;
            if (xor) {
                crc ^= 0xa001;
            }
        }
    });
    return [crc & 0xff, (crc >> 8) & 0xff];
};

const rtuFrame = (payload: readonly number[]): number[] => [...payload, ...crc16(payload)];

test('shows the Web Serial fallback when navigator.serial is unavailable', async ({page}) => {
    await page.addInitScript(() => {
        Object.defineProperty(navigator, 'serial', {configurable: true, get: () => undefined});
    });
    await page.goto('/');

    await expect(page.locator('p.error')).toContainText('No Web Serial API support in this browser');
    await expect(page.locator('p.error')).toContainText('simulation mode');

    await page.locator('select[name=source]').selectOption('simulation');
    await page.locator('input[name=simulateTraffic]').uncheck();
    await page.locator('form[name=serial] button[type=submit]').click();
    await expect(page.locator('p.success')).toContainText('Simulated network');
    await expect(page.locator('#sendSection')).toBeVisible();
});

test('opens, writes to, reads from and closes a mocked Web Serial port', async ({page}) => {
    // Valid RTU response: slave 1, FC 03, 2 registers (Float32 10.0), CRC.
    const response = rtuFrame([0x01, 0x03, 0x04, 0x41, 0x20, 0x00, 0x00]);
    await page.addInitScript((responseBytes: number[]) => {
        const mock = {
            writes: [] as number[][],
            requestedPorts: 0,
            closed: 0,
            openOptions: undefined as unknown,
        };
        (window as unknown as {__serialMock: typeof mock}).__serialMock = mock;

        let controller: ReadableStreamDefaultController<Uint8Array>;
        const readable = new ReadableStream<Uint8Array>({
            start(c) {
                controller = c;
            },
        });
        const writable = new WritableStream<Uint8Array>({
            write(chunk) {
                mock.writes.push(Array.from(chunk));
                setTimeout(() => controller.enqueue(new Uint8Array(responseBytes)), 5);
            },
        });
        const port = {
            readable,
            writable,
            async open(options: unknown) {
                mock.openOptions = options;
            },
            async close() {
                mock.closed += 1;
            },
            async forget() {
            },
        };
        const serial = {
            async requestPort() {
                mock.requestedPorts += 1;
                return port;
            },
            getPorts: async () => [],
            addEventListener: () => undefined,
            removeEventListener: () => undefined,
        };
        Object.defineProperty(navigator, 'serial', {configurable: true, get: () => serial});
    }, response);

    await page.goto('/');
    await expect(page.locator('p.error')).toBeHidden();

    await page.locator('form[name=serial] button[type=submit]').click();
    await expect(page.locator('p.success')).toContainText('RTU · 9600 baud');
    await expect(page.locator('#sendSection')).toBeVisible();

    const sendForm = page.locator('form[name=send]');
    await sendForm.locator('input[name=slaveAddress]').fill('1');
    await sendForm.locator('select[name=functionCodeChoice]').selectOption('3');
    await sendForm.locator('textarea[name=hexData]').fill('00 00 00 02');
    await sendForm.locator('button[type=submit]').click();

    const receivedRow = page.locator('tbody tr').filter({hasText: '↓ received'});
    await expect(receivedRow).toHaveCount(1);
    await expect(receivedRow).toContainText('"Float32":[10]');

    const mock = await page.evaluate(() => {
        const state = (window as unknown as {
            __serialMock: {
                writes: number[][];
                requestedPorts: number;
                closed: number;
                openOptions: unknown;
            };
        }).__serialMock;
        return {
            writes: state.writes,
            requestedPorts: state.requestedPorts,
            closed: state.closed,
            openOptions: state.openOptions,
        };
    });
    expect(mock.requestedPorts).toBe(1);
    expect(mock.openOptions).toMatchObject({baudRate: 9600, parity: 'none', dataBits: 8, stopBits: 2});
    expect(mock.writes).toEqual([rtuFrame([0x01, 0x03, 0x00, 0x00, 0x00, 0x02])]);

    await page.locator('#disconnectButton').click();
    await expect(page.locator('#sendSection')).toBeHidden();
    const closed = await page.evaluate(() => (window as unknown as {__serialMock: {closed: number}}).__serialMock.closed);
    expect(closed).toBe(1);
});
