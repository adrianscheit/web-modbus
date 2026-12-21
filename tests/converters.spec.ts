import {Converters} from "../src/converters";

describe('Converters', () => {
    describe('byteToHex', () => {
        test('formats zero without changing the value', () => {
            expect(Converters.byteToHex(0x00)).toBe('00');
        });

        test('formats bytes as uppercase two-digit hex', () => {
            expect(Converters.byteToHex(0x0A)).toBe('0A');
            expect(Converters.byteToHex(0xFF)).toBe('FF');
        });

        describe('validation', () => {
            test('rejects negative values', () => {
                expect(() => Converters.byteToHex(-1)).toThrow(/Invalid byte value/);
            });

            test('rejects values above 0xFF', () => {
                expect(() => Converters.byteToHex(256)).toThrow(/Invalid byte value/);
            });

            test('rejects non-integer values', () => {
                expect(() => Converters.byteToHex(1.5)).toThrow(/Invalid byte value/);
            });

            test('rejects NaN', () => {
                expect(() => Converters.byteToHex(Number.NaN)).toThrow(/Invalid byte value/);
            });
        });
    });

    describe('bytesAsHex', () => {
        test('joins bytes as uppercase hex without separators', () => {
            expect(Converters.bytesAsHex([0x01, 0x02, 0xFF])).toBe('0102FF');
        });

        test('returns an empty string for no bytes', () => {
            expect(Converters.bytesAsHex([])).toBe('');
        });
    });

    describe('textAsUInt8Array', () => {
        test('encodes text as UTF-8 bytes', () => {
            expect(Converters.textAsUInt8Array('AB')).toEqual(new Uint8Array([0x41, 0x42]));
        });
    });
});
