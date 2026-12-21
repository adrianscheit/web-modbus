import {
    AddressBoolean,
    AddressQuantity,
    AddressQuantityBooleans,
    AddressQuantityRegisters,
    AddressRegister,
    Booleans,
    Exception,
    Registers
} from "../src/data-field-strategy";

describe('Booleans', () => {
    test('decodes coil bits LSB-first like the Modbus specification', () => {
        const result = new Booleans([2, 0xCD, 0x01]);

        expect(result.booleans).toEqual([
            true, false, true, true, false, false, true, true,
            true, false, false, false, false, false, false, false,
        ]);
    });

    test('rejects malformed boolean data', () => {
        expect(() => new Booleans([0])).toThrow(/Booleans/);
        expect(() => new Booleans([2, 0x00])).toThrow(/Booleans/);
        expect(() => new Booleans([1])).toThrow(/Booleans/);
    });
});

describe('address/value strategies', () => {
    test('decodes AddressQuantity as big-endian 16-bit values', () => {
        const result = new AddressQuantity([0x00, 0x10, 0x00, 0x02]);

        expect(result.address).toBe(16);
        expect(result.quantity).toBe(2);
        expect(() => new AddressQuantity([0, 1])).toThrow(/AddressQuantity/);
    });

    test('decodes AddressBoolean and accepts only 0xFF00 / 0x0000', () => {
        expect(new AddressBoolean([0x00, 0x01, 0xFF, 0x00]).boolean).toBe(true);
        expect(new AddressBoolean([0x00, 0x01, 0x00, 0x00]).boolean).toBe(false);
        expect(() => new AddressBoolean([0x00, 0x01, 0x00, 0xFF])).toThrow(/coil state/);
        expect(() => new AddressBoolean([0x00, 0x01])).toThrow(/AddressBoolean/);
    });

    test('decodes AddressRegister', () => {
        const result = new AddressRegister([0x00, 0x01, 0x12, 0x34]);

        expect(result.address).toBe(1);
        expect(result.register).toBe(0x1234);
        expect(() => new AddressRegister([0x00, 0x01])).toThrow(/AddressRegister/);
    });

    test('decodes AddressQuantityBooleans and AddressQuantityRegisters', () => {
        const booleans = new AddressQuantityBooleans([0x00, 0x01, 0x00, 0x02, 0x01, 0x01]);
        expect(booleans.address).toBe(1);
        expect(booleans.quantity).toBe(2);
        expect(booleans.booleans.booleans[0]).toBe(true);

        const registers = new AddressQuantityRegisters(
            [0x00, 0x01, 0x00, 0x01, 0x02, 0x00, 0x2A],
            {registerDataTypes: new Set(['Uint16'])}
        );
        expect(registers.address).toBe(1);
        expect(registers.quantity).toBe(1);
        expect(registers.registers.Uint16).toEqual([42]);

        expect(() => new AddressQuantityBooleans([0, 1, 0, 2])).toThrow(/AddressQuantityBooleans/);
        expect(() => new AddressQuantityRegisters([0, 1, 0, 2])).toThrow(/AddressQuantityRegisters/);
    });
});

describe('Registers', () => {
    const fourBytes = [4, 0x41, 0xA0, 0x00, 0x00];

    test('decodes every configured register type big-endian', () => {
        const result = new Registers(fourBytes, {
            registerDataTypes: new Set([
                'Uint8', 'Int8', 'Uint16', 'Int16', 'Uint32', 'Int32', 'Float32', 'Float64'
            ])
        });

        expect(result.Uint8).toEqual([0x41, 0xA0, 0x00, 0x00]);
        expect(result.Int8).toEqual([0x41, -96, 0, 0]);
        expect(result.Uint16).toEqual([0x41A0, 0]);
        expect(result.Int16).toEqual([0x41A0, 0]);
        expect(result.Uint32).toEqual([0x41A00000]);
        expect(result.Int32).toEqual([0x41A00000]);
        expect(result.Float32).toEqual([20]);
        expect(result.Float64).toEqual([]);
    });

    test('decodes Float64 when enough bytes are available', () => {
        const result = new Registers(
            [8, 0x40, 0x14, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00],
            {registerDataTypes: new Set(['Float64'])}
        );

        expect(result.Float64).toEqual([5]);
    });

    test('does not attach decoded fields when no options are provided', () => {
        const result = new Registers(fourBytes);

        expect(result.Uint8).toBeUndefined();
        expect(result.Int8).toBeUndefined();
        expect(result.Uint16).toBeUndefined();
        expect(result.Int16).toBeUndefined();
        expect(result.Uint32).toBeUndefined();
        expect(result.Int32).toBeUndefined();
        expect(result.Float32).toBeUndefined();
        expect(result.Float64).toBeUndefined();
        expect(Object.values(result).every((value) => value === undefined)).toBe(true);
    });

    test('rejects malformed register data', () => {
        expect(() => new Registers([])).toThrow(/Registers/);
        expect(() => new Registers([2, 0x00])).toThrow(/Registers/);
        expect(() => new Registers([1, 0x00])).toThrow(/Registers/);
        expect(() => new Registers([3, 0x00, 0x01, 0x02])).toThrow(/Registers/);
    });
});

describe('Exception', () => {
    test('describes known and unknown exception codes', () => {
        expect(new Exception([0x02]).exceptionDescription).toBe('Illegal Data Address');
        expect(new Exception([0x99]).exceptionDescription).toBe('0x99 => UNKNOWN EXCEPTION CODE');
    });

    test('rejects malformed exception data', () => {
        expect(() => new Exception([])).toThrow(/Only one byte/);
        expect(() => new Exception([1, 2])).toThrow(/Only one byte/);
    });
});
