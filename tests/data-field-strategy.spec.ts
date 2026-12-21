import {
    AddressBoolean,
    AddressQuantity,
    AddressQuantityBooleans,
    AddressQuantityRegisters,
    AddressRegister,
    Booleans,
    DEFAULT_REGISTER_DECODE_TYPES,
    decodeRegisterValue,
    Exception,
    REGISTER_DATA_TYPE_INFO,
    REGISTER_DATA_TYPES,
    Registers,
    type RegisterDataType
} from "../src/data-field-strategy";

describe('data-field-strategy', () => {
    describe('register data type metadata', () => {
        test('defines metadata for every register data type in order', () => {
            expect(Object.keys(REGISTER_DATA_TYPE_INFO)).toEqual([...REGISTER_DATA_TYPES]);
        });

        test('exposes the default decoded register types', () => {
            expect(DEFAULT_REGISTER_DECODE_TYPES).toEqual(['Int16', 'Float32']);
        });

        test('decodes a single value at a byte offset', () => {
            expect(decodeRegisterValue([0x41, 0xA0, 0x00, 0x00], 0, 'Float32')).toBe(20);
            expect(decodeRegisterValue([0x00, 0x2A], 1, 'Uint8')).toBe(0x2A);
        });
    });

    describe('AddressQuantity', () => {
        test('decodes address and quantity as big-endian 16-bit values', () => {
            const result = new AddressQuantity([0x00, 0x10, 0x00, 0x02]);

            expect(result.address).toBe(16);
            expect(result.quantity).toBe(2);
        });

        test('rejects data with the wrong length', () => {
            expect(() => new AddressQuantity([0, 1])).toThrow(/AddressQuantity/);
        });
    });

    describe('Booleans', () => {
        test('decodes coil bits LSB-first like the Modbus specification', () => {
            const result = new Booleans([2, 0xCD, 0x01]);

            expect(result.booleans).toEqual([
                true, false, true, true, false, false, true, true,
                true, false, false, false, false, false, false, false,
            ]);
        });

        describe('validation', () => {
            test('rejects a zero byte count', () => {
                expect(() => new Booleans([0])).toThrow(/Booleans/);
            });

            test('rejects mismatched byte and data counts', () => {
                expect(() => new Booleans([2, 0x00])).toThrow(/Booleans/);
            });

            test('rejects data without a byte count', () => {
                expect(() => new Booleans([1])).toThrow(/Booleans/);
            });
        });
    });

    describe('Registers', () => {
        const fourBytes = [4, 0x41, 0xA0, 0x00, 0x00];
        const decodeFourBytes = (type: RegisterDataType) =>
            new Registers(fourBytes, {registerDataTypes: new Set([type])});

        describe('decoding', () => {
            test('decodes Uint8 values', () => {
                expect(decodeFourBytes('Uint8').Uint8).toEqual([0x41, 0xA0, 0x00, 0x00]);
            });

            test('decodes Int8 values', () => {
                expect(decodeFourBytes('Int8').Int8).toEqual([0x41, -96, 0, 0]);
            });

            test('decodes Uint16 values', () => {
                expect(decodeFourBytes('Uint16').Uint16).toEqual([0x41A0, 0]);
            });

            test('decodes Int16 values', () => {
                expect(decodeFourBytes('Int16').Int16).toEqual([0x41A0, 0]);
            });

            test('decodes Uint32 values', () => {
                expect(decodeFourBytes('Uint32').Uint32).toEqual([0x41A00000]);
            });

            test('decodes Int32 values', () => {
                expect(decodeFourBytes('Int32').Int32).toEqual([0x41A00000]);
            });

            test('decodes Float32 values', () => {
                expect(decodeFourBytes('Float32').Float32).toEqual([20]);
            });

            test('returns an empty Float64 list when there are not enough bytes', () => {
                expect(decodeFourBytes('Float64').Float64).toEqual([]);
            });

            test('decodes Float64 values when enough bytes are available', () => {
                const result = new Registers(
                    [8, 0x40, 0x14, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00],
                    {registerDataTypes: new Set(['Float64'])}
                );

                expect(result.Float64).toEqual([5]);
            });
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

        describe('validation', () => {
            test('rejects empty data', () => {
                expect(() => new Registers([])).toThrow(/Registers/);
            });

            test('rejects a mismatched byte count', () => {
                expect(() => new Registers([2, 0x00])).toThrow(/Registers/);
            });

            test('rejects a byte count below one register', () => {
                expect(() => new Registers([1, 0x00])).toThrow(/Registers/);
            });

            test('rejects odd byte counts', () => {
                expect(() => new Registers([3, 0x00, 0x01, 0x02])).toThrow(/Registers/);
            });
        });
    });

    describe('AddressBoolean', () => {
        test('decodes an ON coil state (0xFF00)', () => {
            const result = new AddressBoolean([0x00, 0x01, 0xFF, 0x00]);

            expect(result.address).toBe(1);
            expect(result.boolean).toBe(true);
        });

        test('decodes an OFF coil state (0x0000)', () => {
            expect(new AddressBoolean([0x00, 0x01, 0x00, 0x00]).boolean).toBe(false);
        });

        test('rejects the illegal coil value 0x00FF', () => {
            expect(() => new AddressBoolean([0x00, 0x01, 0x00, 0xFF])).toThrow(/coil state/);
        });

        test('rejects data with the wrong length', () => {
            expect(() => new AddressBoolean([0x00, 0x01])).toThrow(/AddressBoolean/);
        });
    });

    describe('AddressRegister', () => {
        test('decodes address and register values', () => {
            const result = new AddressRegister([0x00, 0x01, 0x12, 0x34]);

            expect(result.address).toBe(1);
            expect(result.register).toBe(0x1234);
        });

        test('rejects data with the wrong length', () => {
            expect(() => new AddressRegister([0x00, 0x01])).toThrow(/AddressRegister/);
        });
    });

    describe('AddressQuantityBooleans', () => {
        test('decodes address, quantity and boolean values', () => {
            const result = new AddressQuantityBooleans([0x00, 0x01, 0x00, 0x02, 0x01, 0x01]);

            expect(result.address).toBe(1);
            expect(result.quantity).toBe(2);
            expect(result.booleans.booleans[0]).toBe(true);
        });

        test('rejects data that is too short', () => {
            expect(() => new AddressQuantityBooleans([0, 1, 0, 2]))
                .toThrow(/AddressQuantityBooleans/);
        });
    });

    describe('AddressQuantityRegisters', () => {
        test('decodes address, quantity and register values', () => {
            const result = new AddressQuantityRegisters(
                [0x00, 0x01, 0x00, 0x01, 0x02, 0x00, 0x2A],
                {registerDataTypes: new Set(['Uint16'])}
            );

            expect(result.address).toBe(1);
            expect(result.quantity).toBe(1);
            expect(result.registers.Uint16).toEqual([42]);
        });

        test('rejects data that is too short', () => {
            expect(() => new AddressQuantityRegisters([0, 1, 0, 2]))
                .toThrow(/AddressQuantityRegisters/);
        });
    });

    describe('Exception', () => {
        test('describes a known exception code', () => {
            expect(new Exception([0x02]).exceptionDescription).toBe('Illegal Data Address');
        });

        test('describes an unknown exception code', () => {
            expect(new Exception([0x99]).exceptionDescription)
                .toBe('0x99 => UNKNOWN EXCEPTION CODE');
        });

        test('rejects empty data', () => {
            expect(() => new Exception([])).toThrow(/Only one byte/);
        });

        test('rejects more than one byte', () => {
            expect(() => new Exception([1, 2])).toThrow(/Only one byte/);
        });
    });
});

