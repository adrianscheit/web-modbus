import {
    MODBUS_ADDRESS_SPACE_SIZE,
    MODBUS_ASCII_DATA_BITS,
    MODBUS_ASCII_MAX_ADU_CHARS,
    MODBUS_BROADCAST_ADDRESS,
    MODBUS_EXCEPTION_ILLEGAL_DATA_ADDRESS,
    MODBUS_EXCEPTION_ILLEGAL_DATA_VALUE,
    MODBUS_EXCEPTION_ILLEGAL_FUNCTION,
    MODBUS_MAX_DATA_FIELD_BYTES,
    MODBUS_MAX_READ_COILS_QUANTITY,
    MODBUS_MAX_READ_REGISTERS_QUANTITY,
    MODBUS_MAX_SLAVE_ADDRESS,
    MODBUS_MAX_WRITE_COILS_QUANTITY,
    MODBUS_MAX_WRITE_REGISTERS_QUANTITY,
    MODBUS_MIN_SLAVE_ADDRESS,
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

    describe('addressing, quantities and exceptions', () => {
        test('defines broadcast and individual slave address bounds', () => {
            expect(MODBUS_BROADCAST_ADDRESS).toBe(0);
            expect(MODBUS_MIN_SLAVE_ADDRESS).toBe(1);
            expect(MODBUS_MAX_SLAVE_ADDRESS).toBe(247);
            expect(MODBUS_ADDRESS_SPACE_SIZE).toBe(65536);
        });

        test('defines request quantity limits', () => {
            expect(MODBUS_MAX_READ_COILS_QUANTITY).toBe(2000);
            expect(MODBUS_MAX_READ_REGISTERS_QUANTITY).toBe(125);
            expect(MODBUS_MAX_WRITE_COILS_QUANTITY).toBe(1968);
            expect(MODBUS_MAX_WRITE_REGISTERS_QUANTITY).toBe(123);
        });

        test('defines exception codes', () => {
            expect(MODBUS_EXCEPTION_ILLEGAL_FUNCTION).toBe(0x01);
            expect(MODBUS_EXCEPTION_ILLEGAL_DATA_ADDRESS).toBe(0x02);
            expect(MODBUS_EXCEPTION_ILLEGAL_DATA_VALUE).toBe(0x03);
        });
    });
});
