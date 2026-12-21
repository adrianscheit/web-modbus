import {buildSendFrame, parseHexData} from "../src/send-frame";
import {MODBUS_MAX_DATA_FIELD_BYTES} from "../src/modbus-limits";

describe('send-frame', () => {
    describe('parseHexData', () => {
        test('parses whitespace-separated bytes', () => {
            expect(parseHexData('00 0A  00 0D')).toEqual([0x00, 0x0A, 0x00, 0x0D]);
        });

        test('parses comma-separated bytes', () => {
            expect(parseHexData('00,0A,00,0D')).toEqual([0x00, 0x0A, 0x00, 0x0D]);
        });

        test('parses continuous hex', () => {
            expect(parseHexData('0A0B0C')).toEqual([0x0A, 0x0B, 0x0C]);
        });

        test('accepts lowercase hex characters', () => {
            expect(parseHexData('0a0b0c')).toEqual([0x0a, 0x0b, 0x0c]);
        });

        test('accepts 0x prefixes per token', () => {
            expect(parseHexData('0x01 0XFF')).toEqual([0x01, 0xFF]);
        });

        test('returns an empty array for an empty string', () => {
            expect(parseHexData('')).toEqual([]);
        });

        test('returns an empty array for whitespace-only input', () => {
            expect(parseHexData('  \n ')).toEqual([]);
        });

        describe('invalid tokens', () => {
            test('rejects an odd-length single nibble', () => {
                expect(() => parseHexData('0 1')).toThrow(/whole bytes/);
            });

            test('rejects an odd-length token', () => {
                expect(() => parseHexData('ABC')).toThrow(/whole bytes/);
            });

            test('rejects non-hex letters', () => {
                expect(() => parseHexData('0G')).toThrow(/Invalid hex data/);
            });

            test('rejects alphabetic non-hex tokens', () => {
                expect(() => parseHexData('zz')).toThrow(/Invalid hex data/);
            });
        });

        describe('size limits', () => {
            const maxHex = '00'.repeat(MODBUS_MAX_DATA_FIELD_BYTES);

            test('accepts the maximum data field length', () => {
                expect(parseHexData(maxHex)).toHaveLength(MODBUS_MAX_DATA_FIELD_BYTES);
            });

            test('rejects data longer than the protocol limit', () => {
                expect(() => parseHexData(`${maxHex}00`)).toThrow(/too long/);
            });
        });
    });

    describe('buildSendFrame', () => {
        test('prefixes slave address and function code before the data field', () => {
            expect(buildSendFrame({slaveAddress: 1, functionCode: 3, hexData: '00 0A 00 0D'}))
                .toEqual([1, 3, 0x00, 0x0A, 0x00, 0x0D]);
        });

        test('allows the broadcast address 0', () => {
            expect(buildSendFrame({slaveAddress: 0, functionCode: 3, hexData: ''}))
                .toEqual([0, 3]);
        });

        test('allows an unknown function code', () => {
            expect(buildSendFrame({slaveAddress: 1, functionCode: 0x55, hexData: ''}))
                .toEqual([1, 0x55]);
        });

        test('allows the maximum byte value for address and function code', () => {
            expect(buildSendFrame({slaveAddress: 255, functionCode: 255, hexData: ''}))
                .toEqual([255, 255]);
        });

        describe('slave address validation', () => {
            test('rejects negative addresses', () => {
                expect(() => buildSendFrame({slaveAddress: -1, functionCode: 3, hexData: ''}))
                    .toThrow(/Slave address/);
            });

            test('rejects addresses above 255', () => {
                expect(() => buildSendFrame({slaveAddress: 256, functionCode: 3, hexData: ''}))
                    .toThrow(/Slave address/);
            });

            test('rejects non-integer addresses', () => {
                expect(() => buildSendFrame({slaveAddress: 1.5, functionCode: 3, hexData: ''}))
                    .toThrow(/Slave address/);
            });

            test('rejects NaN addresses', () => {
                expect(() => buildSendFrame({slaveAddress: Number.NaN, functionCode: 3, hexData: ''}))
                    .toThrow(/Slave address/);
            });
        });

        describe('function code validation', () => {
            test('rejects function codes above 255', () => {
                expect(() => buildSendFrame({slaveAddress: 1, functionCode: 256, hexData: ''}))
                    .toThrow(/Function code/);
            });

            test('rejects negative function codes', () => {
                expect(() => buildSendFrame({slaveAddress: 1, functionCode: -1, hexData: ''}))
                    .toThrow(/Function code/);
            });
        });
    });
});
