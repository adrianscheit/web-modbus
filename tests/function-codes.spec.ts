import {FunctionCodes} from "../src/function-codes";

describe('FunctionCodes', () => {
    test('describes known, unknown and exception function codes', () => {
        expect(FunctionCodes.getDescription(undefined)).toBe('');
        expect(FunctionCodes.getDescription(0x03)).toBe('3 = 0x03 => Read Holding Registers ');
        expect(FunctionCodes.getDescription(0x83)).toBe('131 = 0x83 => Read Holding Registers (ERROR)');
        expect(FunctionCodes.getDescription(0x42)).toBe('66 = 0x42 => (UNKNOWN) ');
    });

    test('identifies error-bit function codes', () => {
        expect(FunctionCodes.isError(0x03)).toBe(false);
        expect(FunctionCodes.isError(0x83)).toBe(true);
    });

    test('returns strategy decode errors instead of throwing', () => {
        expect(FunctionCodes.newMasterRequest(0x01, [0])).toEqual({
            error: 'Invalid data format for AddressQuantity!'
        });
        expect(FunctionCodes.newMasterRequest(0x42, [])).toBeUndefined();
        expect(FunctionCodes.newSlaveResponse(0x83, [])).toEqual({
            error: 'Only one byte of exception code is allowed!'
        });
    });
});
