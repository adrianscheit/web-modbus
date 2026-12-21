import {expect, test, type Page} from "@playwright/test";

const connectSimulation = async (page: Page, mode: 'RTU' | 'ASCII' = 'RTU'): Promise<void> => {
    await page.locator('select[name=source]').selectOption('simulation');
    await page.locator('select[name=mode]').selectOption(mode);
    // Background polling would add nondeterministic rows to the sniffer table.
    await page.locator('input[name=simulateTraffic]').uncheck();
    await page.locator('form[name=serial] button[type=submit]').click();
    await expect(page.locator('p.success')).toContainText('Simulated network');
    await expect(page.locator('#sendSection')).toBeVisible();
    await expect(page.locator('#snifferSection')).toBeVisible();
};

const sendFrame = async (page: Page, slaveAddress: string, functionCode: string, hexData: string): Promise<void> => {
    const sendForm = page.locator('form[name=send]');
    await sendForm.locator('input[name=slaveAddress]').fill(slaveAddress);
    await sendForm.locator('select[name=functionCodeChoice]').selectOption(functionCode);
    await sendForm.locator('textarea[name=hexData]').fill(hexData);
    await sendForm.locator('button[type=submit]').click();
};

const addWatch = async (
    page: Page,
    label: string,
    slaveAddress: string,
    address: string,
    format: string
): Promise<void> => {
    const watchForm = page.locator('form[name=watch]');
    await watchForm.locator('input[name=label]').fill(label);
    await watchForm.locator('input[name=slaveAddress]').fill(slaveAddress);
    await watchForm.locator('input[name=address]').fill(address);
    await watchForm.locator('select[name=format]').selectOption(format);
    await watchForm.locator('button[type=submit]').click();
};

test.describe('WEB Modbus page', () => {
    test('renders generated options and reveals simulation details only for simulation mode', async ({page}) => {
        await page.goto('/');

        await expect(page.locator('#sendSection')).toBeHidden();
        await expect(page.locator('#snifferSection')).toBeHidden();
        await expect(page.locator('#disconnectButton')).toBeHidden();
        await expect(page.locator('#simulationInfo')).toBeHidden();

        const functionOptions = page.locator('select[name=functionCodeChoice] option');
        expect(await functionOptions.count()).toBeGreaterThan(5);
        await expect(page.locator('select[name=functionCodeChoice]')).toHaveValue('3');
        await expect(functionOptions.filter({hasText: 'Read Holding Registers'})).toHaveCount(1);

        const formatOptions = page.locator('select[name=format] option');
        expect(await formatOptions.count()).toBeGreaterThan(5);
        await expect(page.locator('select[name=format]')).toHaveValue('Uint16');

        expect(await page.locator('#decodeFormatOptions input[type=checkbox]').count()).toBeGreaterThan(3);

        await page.locator('select[name=source]').selectOption('simulation');
        await expect(page.locator('#simulationInfo')).toBeVisible();
        await expect(page.locator('#simulatedDevices')).toContainText('Energy meter');
        await expect(page.locator('#simulatedDevices')).toContainText('Temperature sensor');
    });

    test('simulates an RTU read, extracts a watched value, validates input and disconnects cleanly', async ({page}) => {
        await page.goto('/');
        await connectSimulation(page);

        await addWatch(page, 'Meter float', '1', '0', 'Float32');
        await expect(page.locator('#watchList')).toBeVisible();
        await expect(page.locator('#watchList')).toContainText('Meter float — slave 1, address 0 (0x0000), Float32');

        await sendFrame(page, '1', '3', '00 00 00 02');

        const rows = page.locator('tbody tr');
        const sentRow = rows.filter({hasText: '↑ sent'});
        await expect(sentRow).toHaveCount(1);
        await expect(sentRow).toContainText('1 = 0x01');
        await expect(sentRow).toContainText('Read Holding Registers');
        await expect(sentRow).toContainText('masterRequest=');

        const receivedRow = rows.filter({hasText: '↓ received'});
        await expect(receivedRow).toHaveCount(1);
        await expect(receivedRow).toContainText('Valid frame');
        await expect(receivedRow).toContainText('"Float32":[10]');

        const extractedRow = rows.filter({hasText: '🎯 extracted'});
        await expect(extractedRow).toHaveCount(1);
        await expect(extractedRow).toContainText('watch: Meter float');
        await expect(extractedRow).toContainText('Float32 @ 0 (0x0000) = 10');

        await sendFrame(page, '1', '3', 'zz');
        await expect(page.locator('p.error')).toContainText('Invalid hex data');
        await expect(rows).toHaveCount(3);

        await page.locator('#disconnectButton').click();
        await expect(page.locator('#sendSection')).toBeHidden();
        await expect(page.locator('#snifferSection')).toBeHidden();
        await expect(page.locator('#disconnectButton')).toBeHidden();
        await expect(page.locator('form[name=serial] fieldset')).toBeEnabled();
    });

    test('simulates an ASCII read response', async ({page}) => {
        await page.goto('/');
        await connectSimulation(page, 'ASCII');

        await sendFrame(page, '1', '3', '00 00 00 02');

        const receivedRow = page.locator('tbody tr').filter({hasText: '↓ received'});
        await expect(receivedRow).toHaveCount(1);
        await expect(receivedRow).toContainText('Valid frame');
        await expect(receivedRow).toContainText('"Float32":[10]');
    });

    test('downloads sniffed entries as a local CSV', async ({page}) => {
        await page.goto('/');
        await connectSimulation(page);
        await addWatch(page, 'Meter float', '1', '0', 'Float32');
        await sendFrame(page, '1', '3', '00 00 00 02');
        await expect(page.locator('tbody tr').filter({hasText: '🎯 extracted'})).toHaveCount(1);

        const downloadPromise = page.waitForEvent('download');
        await page.locator('#downloadSnifferButton').click();
        const download = await downloadPromise;

        expect(download.suggestedFilename()).toMatch(/^sniffed data .*\.csv$/);
        const stream = await download.createReadStream();
        const chunks: Buffer[] = [];
        for await (const chunk of stream) {
            chunks.push(Buffer.from(chunk));
        }
        const csv = Buffer.concat(chunks).toString('utf8');
        expect(csv).toContain('"Timestamp","Type","Slave address","Function / label","Data length","Data"');
        expect(csv).toContain('"↑ sent"');
        expect(csv).toContain('"↓ received"');
        expect(csv).toContain('"watch: Meter float"');
        expect(csv).toContain('Float32 @ 0 (0x0000) = 10');
    });
});
