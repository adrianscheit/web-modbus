import {
    parseConnectionSource,
    resolveSerialLineOptions,
    STANDARD_SETTING,
    standardDataBits,
    standardStopBits,
    type SerialLineFormSelection
} from "../src/serial-line-options";

const selection = (overrides: Partial<SerialLineFormSelection> = {}): SerialLineFormSelection => ({
    mode: 'RTU',
    baudRate: '9600',
    parity: 'none',
    dataBits: STANDARD_SETTING,
    stopBits: STANDARD_SETTING,
    ...overrides,
});

describe('serial-line-options', () => {
    describe('standard values', () => {
        test('uses 8 data bits for RTU', () => {
            expect(standardDataBits('RTU')).toBe(8);
        });

        test('uses 7 data bits for ASCII', () => {
            expect(standardDataBits('ASCII')).toBe(7);
        });

        test('uses 2 stop bits without parity', () => {
            expect(standardStopBits('none')).toBe(2);
        });

        test('uses 1 stop bit with even parity', () => {
            expect(standardStopBits('even')).toBe(1);
        });

        test('uses 1 stop bit with odd parity', () => {
            expect(standardStopBits('odd')).toBe(1);
        });
    });

    describe('parseConnectionSource', () => {
        test('accepts the serial source', () => {
            expect(parseConnectionSource('serial')).toBe('serial');
        });

        test('accepts the simulation source', () => {
            expect(parseConnectionSource('simulation')).toBe('simulation');
        });

        test('rejects an unknown source', () => {
            expect(() => parseConnectionSource('tcp')).toThrow('Invalid connection source: tcp');
        });
    });

    describe('resolveSerialLineOptions', () => {
        test('resolves standard RTU options with no parity', () => {
            expect(resolveSerialLineOptions(selection())).toEqual({
                mode: 'RTU',
                baudRate: 9600,
                parity: 'none',
                dataBits: 8,
                stopBits: 2,
            });
        });

        test('resolves standard RTU options with even parity', () => {
            expect(resolveSerialLineOptions(selection({parity: 'even'}))).toEqual({
                mode: 'RTU',
                baudRate: 9600,
                parity: 'even',
                dataBits: 8,
                stopBits: 1,
            });
        });

        test('resolves standard ASCII options to 7 data bits', () => {
            expect(resolveSerialLineOptions(selection({mode: 'ASCII'}))).toEqual({
                mode: 'ASCII',
                baudRate: 9600,
                parity: 'none',
                dataBits: 7,
                stopBits: 2,
            });
        });

        test('resolves standard ASCII options with odd parity', () => {
            expect(resolveSerialLineOptions(selection({mode: 'ASCII', parity: 'odd'}))).toEqual({
                mode: 'ASCII',
                baudRate: 9600,
                parity: 'odd',
                dataBits: 7,
                stopBits: 1,
            });
        });

        test('accepts non-standard 7 data bits for RTU', () => {
            expect(resolveSerialLineOptions(selection({dataBits: '7'})).dataBits).toBe(7);
        });

        test('accepts non-standard 8 data bits for ASCII', () => {
            expect(resolveSerialLineOptions(selection({mode: 'ASCII', dataBits: '8'})).dataBits).toBe(8);
        });

        test('accepts a non-standard stop bit count without parity', () => {
            expect(resolveSerialLineOptions(selection({stopBits: '1'})).stopBits).toBe(1);
        });

        test('accepts a non-standard stop bit count with parity', () => {
            expect(resolveSerialLineOptions(selection({parity: 'even', stopBits: '2'})).stopBits).toBe(2);
        });

        test('converts the baud rate string to a number', () => {
            expect(resolveSerialLineOptions(selection({baudRate: '115200'})).baudRate).toBe(115200);
        });

        describe('validation', () => {
            test('rejects a non-numeric baud rate', () => {
                expect(() => resolveSerialLineOptions(selection({baudRate: 'fast'}))).toThrow(/Invalid baud rate/);
            });

            test('rejects a zero baud rate', () => {
                expect(() => resolveSerialLineOptions(selection({baudRate: '0'}))).toThrow(/Invalid baud rate/);
            });

            test('rejects a negative baud rate', () => {
                expect(() => resolveSerialLineOptions(selection({baudRate: '-9600'}))).toThrow(/Invalid baud rate/);
            });

            test('rejects an unknown mode', () => {
                expect(() => resolveSerialLineOptions(selection({mode: 'TCP'}))).toThrow(/Invalid Modbus mode/);
            });

            test('rejects an unknown parity', () => {
                expect(() => resolveSerialLineOptions(selection({parity: 'mark'}))).toThrow(/Invalid parity/);
            });

            test('rejects unsupported data bits', () => {
                expect(() => resolveSerialLineOptions(selection({dataBits: '9'}))).toThrow(/Invalid data bits/);
            });

            test('rejects non-numeric data bits', () => {
                expect(() => resolveSerialLineOptions(selection({dataBits: 'eight'}))).toThrow(/Invalid data bits/);
            });

            test('rejects unsupported stop bits', () => {
                expect(() => resolveSerialLineOptions(selection({stopBits: '3'}))).toThrow(/Invalid stop bits/);
            });

            test('lists the allowed values in the error message', () => {
                expect(() => resolveSerialLineOptions(selection({dataBits: '6'})))
                    .toThrow('Invalid data bits: 6 (allowed: standard, 7, 8)');
            });
        });
    });
});
