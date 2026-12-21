import {MODBUS_ASCII_MAX_ADU_CHARS, MODBUS_MAX_DATA_FIELD_BYTES, modbusRtuT35Ms} from "../src/modbus-limits";

describe('modbus-limits', () => {
    describe('modbusRtuT35Ms', () => {
        test('uses 3.5 character times at 300 baud', () => {
            expect(modbusRtuT35Ms(300)).toBe(130);
        });

        test('uses 3.5 character times at 19200 baud', () => {
            expect(modbusRtuT35Ms(19200)).toBe(4);
        });

        test('uses the fixed value above 19200 baud', () => {
            expect(modbusRtuT35Ms(19201)).toBe(3);
        });

        test('uses the fixed value at very high baud rates', () => {
            expect(modbusRtuT35Ms(10_000_000)).toBe(3);
        });
    });

    describe('ASCII limits', () => {
        test('defines the maximum ASCII ADU as 513 characters', () => {
            expect(MODBUS_ASCII_MAX_ADU_CHARS).toBe(513);
        });

        test('defines the maximum data field as 252 bytes', () => {
            expect(MODBUS_MAX_DATA_FIELD_BYTES).toBe(252);
        });
    });
});
