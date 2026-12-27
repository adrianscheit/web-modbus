import {MAX_WATCHES} from "../src/address-watch";
import {
    createSettings,
    MAX_SETTINGS_FILE_BYTES,
    parseSettings,
    parseSettingsJson,
    serializeSettings,
    SETTINGS_VERSION,
    type SettingsInput
} from "../src/settings";

const validSettings = (): Record<string, any> => ({
    version: SETTINGS_VERSION,
    connection: {
        source: 'simulation',
        mode: 'RTU',
        baudRate: 9600,
        parity: 'none',
        dataBits: 'standard',
        stopBits: 'standard',
        simulateTraffic: true,
    },
    send: {
        slaveAddress: '1',
        functionCodeChoice: '3',
        customFunctionCode: '',
        hexData: '00 00 00 02',
    },
    decode: {registerDataTypes: ['Uint16', 'Float32']},
    watches: [
        {label: 'Meter float', slaveAddress: 1, address: 0, format: 'Float32'},
        {label: 'Any coil', address: 5, format: 'Bool'},
    ],
});

const withPatched = (patch: (settings: Record<string, any>) => void): Record<string, any> => {
    const settings = validSettings();
    patch(settings);
    return settings;
};

describe('settings', () => {
    describe('parseSettings', () => {
        test('accepts and normalizes valid settings', () => {
            const parsed = parseSettings(validSettings());
            expect(parsed).toEqual({
                version: 1,
                connection: {
                    source: 'simulation',
                    mode: 'RTU',
                    baudRate: 9600,
                    parity: 'none',
                    dataBits: 'standard',
                    stopBits: 'standard',
                    simulateTraffic: true,
                },
                send: {
                    slaveAddress: '1',
                    functionCodeChoice: '3',
                    customFunctionCode: '',
                    hexData: '00 00 00 02',
                },
                decode: {registerDataTypes: ['Uint16', 'Float32']},
                watches: [
                    {label: 'Meter float', slaveAddress: 1, address: 0, format: 'Float32'},
                    {label: 'Any coil', slaveAddress: undefined, address: 5, format: 'Bool'},
                ],
            });
        });

        test('rejects non-object settings and unsupported versions', () => {
            expect(() => parseSettings(null)).toThrow(/settings must be an object/);
            expect(() => parseSettings([])).toThrow(/settings must be an object/);
            expect(() => parseSettings(withPatched((s) => s.version = 2))).toThrow(/unsupported version/);
        });

        test('normalizes non-standard data/stop bit overrides and trims leading zeros', () => {
            const parsed = parseSettings(withPatched((s) => {
                s.connection.dataBits = '08';
                s.connection.stopBits = '1';
                s.send.slaveAddress = '01';
                s.send.functionCodeChoice = '03';
            }));
            expect(parsed.connection.dataBits).toBe('8');
            expect(parsed.connection.stopBits).toBe('1');
            expect(parsed.send.slaveAddress).toBe('1');
            expect(parsed.send.functionCodeChoice).toBe('3');
        });

        test('validates connection fields', () => {
            expect(() => parseSettings(withPatched((s) => s.connection = 1))).toThrow(/connection must be an object/);
            expect(() => parseSettings(withPatched((s) => s.connection.source = 'tcp'))).toThrow(/Invalid connection source/);
            expect(() => parseSettings(withPatched((s) => s.connection.mode = 'TCP'))).toThrow(/Invalid Modbus mode/);
            expect(() => parseSettings(withPatched((s) => s.connection.baudRate = '9600'))).toThrow(/baudRate must be an integer/);
            expect(() => parseSettings(withPatched((s) => s.connection.baudRate = 9600.5))).toThrow(/baudRate must be an integer/);
            expect(() => parseSettings(withPatched((s) => s.connection.baudRate = 1))).toThrow(/baudRate must be an integer/);
            expect(() => parseSettings(withPatched((s) => s.connection.baudRate = 10000001))).toThrow(/baudRate must be an integer/);
            expect(() => parseSettings(withPatched((s) => s.connection.parity = 'mark'))).toThrow(/Invalid parity/);
            expect(() => parseSettings(withPatched((s) => s.connection.dataBits = '9'))).toThrow(/Invalid data bits/);
            expect(() => parseSettings(withPatched((s) => s.connection.stopBits = '3'))).toThrow(/Invalid stop bits/);
            expect(() => parseSettings(withPatched((s) => s.connection.mode = 3))).toThrow(/connection.mode must be a string/);
            expect(() => parseSettings(withPatched((s) => s.connection.simulateTraffic = 'yes'))).toThrow(/simulateTraffic must be true or false/);
        });

        test('validates send fields', () => {
            expect(() => parseSettings(withPatched((s) => s.send = null))).toThrow(/send must be an object/);
            expect(() => parseSettings(withPatched((s) => s.send.slaveAddress = 1))).toThrow(/slaveAddress must be a string/);
            expect(() => parseSettings(withPatched((s) => s.send.slaveAddress = 'x'))).toThrow(/send.slaveAddress must be an integer/);
            expect(() => parseSettings(withPatched((s) => s.send.slaveAddress = '256'))).toThrow(/send.slaveAddress must be an integer/);
            expect(() => parseSettings(withPatched((s) => s.send.functionCodeChoice = 3))).toThrow(/functionCodeChoice must be a string/);
            expect(() => parseSettings(withPatched((s) => s.send.functionCodeChoice = 'abc'))).toThrow(/unsupported send.functionCodeChoice/);
            expect(() => parseSettings(withPatched((s) => s.send.functionCodeChoice = '99'))).toThrow(/unsupported send.functionCodeChoice/);
            expect(() => parseSettings(withPatched((s) => s.send.customFunctionCode = 5))).toThrow(/customFunctionCode must be a string/);
            expect(() => parseSettings(withPatched((s) => s.send.hexData = 5))).toThrow(/hexData must be a string/);
            expect(() => parseSettings(withPatched((s) => s.send.hexData = 'z6'))).toThrow(/send.hexData/);
            expect(() => parseSettings(withPatched((s) => s.send.hexData = '00 '.repeat(700)))).toThrow(/hexData is too long/);
        });

        test('normalizes the custom function code and ignores it for known codes', () => {
            const custom = parseSettings(withPatched((s) => {
                s.send.functionCodeChoice = 'custom';
                s.send.customFunctionCode = ' 65 ';
            }));
            expect(custom.send.functionCodeChoice).toBe('custom');
            expect(custom.send.customFunctionCode).toBe('65');

            const known = parseSettings(withPatched((s) => {
                s.send.customFunctionCode = '65';
            }));
            expect(known.send.customFunctionCode).toBe('');

            expect(() => parseSettings(withPatched((s) => {
                s.send.functionCodeChoice = 'custom';
                s.send.customFunctionCode = '';
            }))).toThrow(/customFunctionCode must be an integer/);
            expect(() => parseSettings(withPatched((s) => {
                s.send.functionCodeChoice = 'custom';
                s.send.customFunctionCode = '256';
            }))).toThrow(/customFunctionCode must be an integer/);
        });

        test('validates decode options and de-duplicates data types', () => {
            expect(() => parseSettings(withPatched((s) => s.decode = []))).toThrow(/decode must be an object/);
            expect(() => parseSettings(withPatched((s) => s.decode.registerDataTypes = 'Uint16'))).toThrow(/must be a list/);
            expect(() => parseSettings(withPatched((s) => s.decode.registerDataTypes = [5]))).toThrow(/unsupported decode.registerDataTypes\[0\]/);
            expect(() => parseSettings(withPatched((s) => s.decode.registerDataTypes = ['Bogus']))).toThrow(/unsupported decode.registerDataTypes\[0\]/);
            const deduped = parseSettings(withPatched((s) => s.decode.registerDataTypes = ['Uint16', 'Uint16', 'Float32']));
            expect(deduped.decode.registerDataTypes).toEqual(['Uint16', 'Float32']);
        });

        test('validates watched addresses', () => {
            expect(() => parseSettings(withPatched((s) => s.watches = {}))).toThrow(/watches must be a list/);
            expect(() => parseSettings(withPatched((s) => s.watches = []))).not.toThrow();
            expect(() => parseSettings(withPatched((s) => s.watches = new Array(MAX_WATCHES + 1).fill({
                label: 'x', address: 0, format: 'Uint16',
            })))).toThrow(/too many watched addresses/);
            expect(() => parseSettings(withPatched((s) => s.watches = ['x']))).toThrow(/watches\[0\] must be an object/);
            expect(() => parseSettings(withPatched((s) => s.watches[0].label = 5))).toThrow(/label must be a string/);
            expect(() => parseSettings(withPatched((s) => s.watches[0].label = ''))).toThrow(/Watch label must not be empty/);
            expect(() => parseSettings(withPatched((s) => s.watches[0].slaveAddress = '1'))).toThrow(/slaveAddress must be an integer/);
            expect(() => parseSettings(withPatched((s) => s.watches[0].slaveAddress = 256))).toThrow(/slaveAddress must be an integer/);
            expect(() => parseSettings(withPatched((s) => s.watches[0].address = '0'))).toThrow(/address must be an integer/);
            expect(() => parseSettings(withPatched((s) => s.watches[0].address = 65536))).toThrow(/address must be an integer/);
            expect(() => parseSettings(withPatched((s) => s.watches[0].address = 1.5))).toThrow(/address must be an integer/);
            expect(() => parseSettings(withPatched((s) => s.watches[0].format = 1))).toThrow(/format must be a string/);
            expect(() => parseSettings(withPatched((s) => s.watches[0].format = 'Bogus'))).toThrow(/Unsupported data format/);
            const nullSlave = parseSettings(withPatched((s) => s.watches[0].slaveAddress = null));
            expect(nullSlave.watches[0].slaveAddress).toBeUndefined();
            const trimmed = parseSettings(withPatched((s) => s.watches[0].label = '  Meter  '));
            expect(trimmed.watches[0].label).toBe('Meter');
        });
    });

    describe('parseSettingsJson', () => {
        test('parses valid JSON', () => {
            const parsed = parseSettingsJson(JSON.stringify(validSettings()));
            expect(parsed.connection.source).toBe('simulation');
        });

        test('rejects invalid JSON and oversized input', () => {
            expect(() => parseSettingsJson('{')).toThrow(/not valid JSON/);
            expect(() => parseSettingsJson('x'.repeat(MAX_SETTINGS_FILE_BYTES + 1))).toThrow(/too large/);
        });
    });

    describe('createSettings and serializeSettings', () => {
        const input = (): SettingsInput => ({
            connection: {
                source: 'serial',
                mode: 'ASCII',
                baudRate: '19200',
                parity: 'even',
                dataBits: '7',
                stopBits: '1',
                simulateTraffic: false,
            },
            send: {
                slaveAddress: '2',
                functionCodeChoice: 'custom',
                customFunctionCode: '65',
                hexData: '00 01',
            },
            registerDataTypes: ['Uint16', 'Float32'],
            watches: [
                {label: 'Meter float', slaveAddress: 1, address: 0, format: 'Float32'},
                {label: 'Any coil', address: 5, format: 'Bool'},
            ],
        });

        test('builds a validated snapshot omitting undefined slave addresses', () => {
            const settings = createSettings(input());
            expect(settings.connection.baudRate).toBe(19200);
            expect(settings.connection.dataBits).toBe('7');
            expect(settings.watches[0].slaveAddress).toBe(1);
            expect(settings.watches[1].slaveAddress).toBeUndefined();
            const serialized = serializeSettings(settings);
            expect(JSON.parse(serialized).watches[1]).not.toHaveProperty('slaveAddress');
            expect(parseSettingsJson(serialized)).toEqual(settings);
        });

        test('rejects invalid UI values', () => {
            const invalidInput = input();
            (invalidInput.connection as {baudRate: string}).baudRate = 'abc';
            expect(() => createSettings(invalidInput)).toThrow(/baudRate must be an integer/);

            const invalidHex = input();
            (invalidHex.send as {hexData: string}).hexData = 'zz';
            expect(() => createSettings(invalidHex)).toThrow(/send.hexData/);
        });
    });
});


