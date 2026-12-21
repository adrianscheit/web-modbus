import {
    MODBUS_ASCII_DATA_BITS,
    MODBUS_ASCII_MAX_ADU_CHARS,
    MODBUS_MAX_DATA_FIELD_BYTES,
    MODBUS_RTU_DATA_BITS,
    MODBUS_STOP_BITS_WITHOUT_PARITY,
    MODBUS_STOP_BITS_WITH_PARITY,
    modbusRtuT35Ms
} from "../src/modbus-limits";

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

    describe('standard serial-line framing', () => {
        test('defines 8 data bits for RTU and 7 for ASCII', () => {
            expect(MODBUS_RTU_DATA_BITS).toBe(8);
            expect(MODBUS_ASCII_DATA_BITS).toBe(7);
        });

        test('defines 2 stop bits without parity and 1 with parity', () => {
            expect(MODBUS_STOP_BITS_WITHOUT_PARITY).toBe(2);
            expect(MODBUS_STOP_BITS_WITH_PARITY).toBe(1);
        });
    });
});
