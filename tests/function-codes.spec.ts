import {FunctionCodes} from "../src/function-codes";

describe('FunctionCodes', () => {
    describe('getDescription', () => {
        test('returns an empty string for undefined', () => {
            expect(FunctionCodes.getDescription(undefined)).toBe('');
        });

        test('describes a known function code', () => {
            expect(FunctionCodes.getDescription(0x03)).toBe('3 = 0x03 => Read Holding Registers ');
        });

        test('marks a known function code with the error bit', () => {
            expect(FunctionCodes.getDescription(0x83)).toBe('131 = 0x83 => Read Holding Registers (ERROR)');
        });

        test('describes an unknown function code', () => {
            expect(FunctionCodes.getDescription(0x42)).toBe('66 = 0x42 => (UNKNOWN) ');
        });
    });

    describe('isError', () => {
        test('returns false without the error bit', () => {
            expect(FunctionCodes.isError(0x03)).toBe(false);
        });

        test('returns true with the error bit', () => {
            expect(FunctionCodes.isError(0x83)).toBe(true);
        });
    });

    describe('strategy decoding', () => {
        test('returns a decode error for an invalid master request', () => {
            expect(FunctionCodes.newMasterRequest(0x01, [0])).toEqual({
                error: 'Invalid data format for AddressQuantity!'
            });
        });

        test('returns undefined when no master request strategy exists', () => {
            expect(FunctionCodes.newMasterRequest(0x42, [])).toBeUndefined();
        });

        test('returns a decode error for an invalid exception response', () => {
            expect(FunctionCodes.newSlaveResponse(0x83, [])).toEqual({
                error: 'Only one byte of exception code is allowed!'
            });
        });
    });
});
