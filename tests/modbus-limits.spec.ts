import {MODBUS_ASCII_MAX_ADU_CHARS, MODBUS_MAX_DATA_FIELD_BYTES, modbusRtuT35Ms} from "../src/modbus-limits";

describe('modbusRtuT35Ms', () => {
    test('uses 3.5 character times up to 19200 baud', () => {
        // 3.5 * 11 * 1000 / 300 = 128.33 ms + 1 ms timer guard
        expect(modbusRtuT35Ms(300)).toBe(130);
        // 3.5 * 11 * 1000 / 19200 = 2.005 ms + 1 ms timer guard
        expect(modbusRtuT35Ms(19200)).toBe(4);
    });

    test('uses the fixed standard value above 19200 baud', () => {
        expect(modbusRtuT35Ms(19201)).toBe(3);
        expect(modbusRtuT35Ms(10_000_000)).toBe(3);
    });
});

describe('Modbus ASCII limits', () => {
    test('maximum ASCII ADU is 513 characters', () => {
        expect(MODBUS_ASCII_MAX_ADU_CHARS).toBe(513);
    });

    test('maximum data field is 252 bytes', () => {
        expect(MODBUS_MAX_DATA_FIELD_BYTES).toBe(252);
    });
});
