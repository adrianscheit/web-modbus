// Protocol limits and timing derived from the Modbus over Serial Line specification.

// RTU ADU: address (1) + function code (1) + data (0..252) + CRC (2)
export const MODBUS_RTU_MIN_ADU_BYTES = 4;
export const MODBUS_RTU_MAX_ADU_BYTES = 256;

// ASCII ADU payload without LRC: address (1) + function code (1) + data (0..252)
export const MODBUS_ASCII_MIN_PAYLOAD_BYTES = 2;
export const MODBUS_ASCII_MAX_PAYLOAD_BYTES = 254;

// Maximum data field bytes: RTU ADU (256) minus address, function code and CRC (4),
// or ASCII payload (254) minus address and function code (2) — both 252.
export const MODBUS_MAX_DATA_FIELD_BYTES = Math.min(
    MODBUS_RTU_MAX_ADU_BYTES - 4,
    MODBUS_ASCII_MAX_PAYLOAD_BYTES - 2
);
// ':' + (payload + LRC) * 2 hex chars + CR LF
export const MODBUS_ASCII_MAX_ADU_CHARS = 513;

export const MODBUS_ASCII_START = 0x3A;
export const MODBUS_ASCII_CR = 0x0D;
export const MODBUS_ASCII_LF = 0x0A;

const RTU_CHARACTER_BITS = 11;
const RTU_T35_CHARACTERS = 3.5;
const RTU_HIGH_BAUD_RATE = 19200;
const RTU_HIGH_BAUD_T35_MS = 1.75;
const TIMER_GRANULARITY_MS = 1;

/**
 * Standard Modbus RTU inter-frame silent interval (t3.5), with a small guard
 * for JS timer granularity and non-real-time Web Serial chunk delivery.
 */
export const modbusRtuT35Ms = (baudRate: number): number => {
    const standardMs = baudRate > RTU_HIGH_BAUD_RATE
        ? RTU_HIGH_BAUD_T35_MS
        : RTU_T35_CHARACTERS * RTU_CHARACTER_BITS * 1000 / baudRate;
    return Math.max(2, Math.ceil(standardMs) + TIMER_GRANULARITY_MS);
};
