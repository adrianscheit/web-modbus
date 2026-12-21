import {Frame} from "../src/frame";
import type {Registers} from "../src/data-field-strategy";

describe('Frame', () => {
    describe('parsing', () => {
        test('exposes slave address, function code and data field', () => {
            const frame = new Frame([1, 3, 0, 10, 0, 13], '');

            expect(frame.type).toBe('');
            expect(frame.rawBytes).toEqual([1, 3, 0, 10, 0, 13]);
            expect(frame.rawHex).toBe('0103000A000D');
            expect(frame.slaveAddress).toBe(1);
            expect(frame.functionCode).toBe(3);
            expect(frame.dataField).toEqual([0, 10, 0, 13]);
            expect(frame.hexData).toBe('000A000D');
            expect(frame.getDataLength()).toBe(4);
        });

        test('does not mutate the input array', () => {
            const input = [1, 3, 0, 10, 0, 13];
            const frame = new Frame(input, '');

            expect(input).toEqual([1, 3, 0, 10, 0, 13]);
            expect(frame.rawBytes).not.toBe(input);
        });
    });

    describe('decoding and formatting', () => {
        test('formats a valid decoded frame', () => {
            const frame = new Frame([1, 3, 0, 10, 0, 13], '');

            expect(frame.getDataStatus()).toBe('valid');
            expect(frame.hasValidDataFormat()).toBe(true);
            expect(frame.getDataAsText()).toContain('masterRequest=');
            expect(frame.getDataAsText().endsWith(';')).toBe(false);
        });

        test('passes decode options through to register decoding', () => {
            const frame = new Frame([1, 3, 4, 0x41, 0xA0, 0x00, 0x00], '', {
                registerDataTypes: new Set(['Float32'])
            });

            expect((frame.slaveResponse?.object as Registers).Float32).toEqual([20]);
            expect(frame.getDataAsText()).toContain('Float32');
            expect(frame.getDataAsText()).toContain('20');
        });

        test('reports an unknown function code as unknown rather than invalid', () => {
            const frame = new Frame([1, 0x42, 0xAA], '');

            expect(frame.type).toBe('');
            expect(frame.functionCode).toBe(0x42);
            expect(frame.getDataStatus()).toBe('unknown');
            expect(frame.hasUnknownFunctionCodeStrategy()).toBe(true);
            expect(frame.getDataAsText()).toBe(
                'No strategy to format data field. Raw data field is: 0xAA'
            );
        });

        test('includes strategy errors for an invalid data format', () => {
            const frame = new Frame([1, 0x06, 0x00], '');
            const text = frame.getDataAsText();

            expect(frame.getDataStatus()).toBe('invalid');
            expect(text).toContain('masterRequestError=Invalid data format for AddressRegister!');
            expect(text).toContain('slaveResponseError=Invalid data format for AddressRegister!');
            expect(text).toContain('raw data: 0x00');
        });

        test('decodes exception responses', () => {
            const frame = new Frame([1, 0x83, 0x02], '');

            expect(frame.getDataStatus()).toBe('valid');
            expect(frame.getDataAsText()).toContain('Illegal Data Address');
        });

        test('supports sent frames', () => {
            const frame = new Frame([1, 6, 0, 1, 0, 2], 'send');

            expect(frame.type).toBe('send');
            expect(frame.getDataStatus()).toBe('valid');
            expect(frame.getDataLength()).toBe(4);
        });
    });

    describe('error frames', () => {
        test('preserves full raw bytes without inventing address and function fields', () => {
            const frame = new Frame([0x11, 0x22, 0x33, 0x44, 0x55], 'error');

            expect(frame.type).toBe('error');
            expect(frame.rawHex).toBe('1122334455');
            expect(frame.slaveAddress).toBeUndefined();
            expect(frame.functionCode).toBeUndefined();
            expect(frame.dataField).toEqual([]);
            expect(frame.getDataLength()).toBe(5);
            expect(frame.getDataStatus()).toBe('invalid');
            expect(frame.getDataAsText()).toBe('Invalid frame: 0x1122334455');
        });

        test('handles an empty frame without throwing', () => {
            const frame = new Frame([], 'error');

            expect(frame.type).toBe('error');
            expect(frame.getDataLength()).toBe(0);
            expect(frame.getDataAsText()).toBe('Invalid frame: 0x');
        });

        test('handles a single-byte frame as an error', () => {
            const frame = new Frame([0x01], '');

            expect(frame.type).toBe('error');
            expect(frame.getDataLength()).toBe(1);
            expect(frame.getDataAsText()).toBe('Invalid frame: 0x01');
        });
    });

    describe('timestamps', () => {
        test('formats display timestamps with milliseconds', () => {
            expect(Frame.getDateTime()).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3}$/);
        });

        test('formats filename-safe timestamps without colons', () => {
            expect(Frame.getSafeDateTime()).toMatch(
                /^\d{4}-\d{2}-\d{2} \d{2}-\d{2}-\d{2}\.\d{3}$/
            );
        });
    });
});
