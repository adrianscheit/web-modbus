import {buildSendFrame, parseHexData} from "../src/send-frame";
import {MODBUS_MAX_DATA_FIELD_BYTES} from "../src/modbus-limits";

describe('parseHexData', () => {
    test('parses whitespace and comma separated hex bytes', () => {
        expect(parseHexData('00 0A  00,0D')).toEqual([0x00, 0x0A, 0x00, 0x0D]);
    });

    test('parses continuous hex and lowercase characters', () => {
        expect(parseHexData('0a0b0c')).toEqual([0x0a, 0x0b, 0x0c]);
    });

    test('accepts 0x prefixes per token', () => {
        expect(parseHexData('0x01 0XFF')).toEqual([0x01, 0xFF]);
    });

    test('returns an empty array for an empty data field', () => {
        expect(parseHexData('')).toEqual([]);
        expect(parseHexData('  \n ')).toEqual([]);
    });

    test('rejects odd length tokens', () => {
        expect(() => parseHexData('0 1')).toThrow(/whole bytes/);
        expect(() => parseHexData('ABC')).toThrow(/whole bytes/);
    });

    test('rejects non-hex characters', () => {
        expect(() => parseHexData('0G')).toThrow(/Invalid hex data/);
        expect(() => parseHexData('zz')).toThrow(/Invalid hex data/);
    });

    test('rejects data longer than the protocol limit', () => {
        const maxHex = '00'.repeat(MODBUS_MAX_DATA_FIELD_BYTES);
        expect(parseHexData(maxHex)).toHaveLength(MODBUS_MAX_DATA_FIELD_BYTES);
        expect(() => parseHexData(`${maxHex}00`)).toThrow(/too long/);
    });
});

describe('buildSendFrame', () => {
    test('prefixes slave address and function code before the data field', () => {
        expect(buildSendFrame({slaveAddress: 1, functionCode: 3, hexData: '00 0A 00 0D'}))
            .toEqual([1, 3, 0x00, 0x0A, 0x00, 0x0D]);
    });

    test('allows broadcast address 0 and unknown function codes', () => {
        expect(buildSendFrame({slaveAddress: 0, functionCode: 0x55, hexData: ''}))
            .toEqual([0, 0x55]);
    });

    test('allows the maximum byte value 255 for address and function code', () => {
        expect(buildSendFrame({slaveAddress: 255, functionCode: 255, hexData: ''}))
            .toEqual([255, 255]);
    });

    test('rejects invalid slave addresses and function codes', () => {
        expect(() => buildSendFrame({slaveAddress: -1, functionCode: 3, hexData: ''})).toThrow(/Slave address/);
        expect(() => buildSendFrame({slaveAddress: 256, functionCode: 3, hexData: ''})).toThrow(/Slave address/);
        expect(() => buildSendFrame({slaveAddress: 1.5, functionCode: 3, hexData: ''})).toThrow(/Slave address/);
        expect(() => buildSendFrame({slaveAddress: Number.NaN, functionCode: 3, hexData: ''})).toThrow(/Slave address/);
        expect(() => buildSendFrame({slaveAddress: 1, functionCode: 256, hexData: ''})).toThrow(/Function code/);
        expect(() => buildSendFrame({slaveAddress: 1, functionCode: -1, hexData: ''})).toThrow(/Function code/);
    });
});
