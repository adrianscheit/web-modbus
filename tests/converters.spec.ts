import {Converters} from "../src/converters";

describe('Converters', () => {
    test('formats bytes as uppercase hex', () => {
        expect(Converters.byteToHex(0x00)).toBe('00');
        expect(Converters.byteToHex(0x0A)).toBe('0A');
        expect(Converters.byteToHex(0xFF)).toBe('FF');
        expect(Converters.bytesAsHex([0x01, 0x02, 0xFF])).toBe('0102FF');
        expect(Converters.bytesAsHex([])).toBe('');
    });

    test('rejects invalid byte values', () => {
        expect(() => Converters.byteToHex(-1)).toThrow(/Invalid byte value/);
        expect(() => Converters.byteToHex(256)).toThrow(/Invalid byte value/);
        expect(() => Converters.byteToHex(1.5)).toThrow(/Invalid byte value/);
        expect(() => Converters.byteToHex(Number.NaN)).toThrow(/Invalid byte value/);
    });

    test('encodes text as UTF-8 bytes', () => {
        expect(Converters.textAsUInt8Array('AB')).toEqual(new Uint8Array([0x41, 0x42]));
    });
});
