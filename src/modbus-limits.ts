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

// Standard serial-line character framing: RTU sends raw binary (8 data bits),
// ASCII sends hex characters that fit in 7 bits.
export const MODBUS_RTU_DATA_BITS = 8;
export const MODBUS_ASCII_DATA_BITS = 7;

// Slave addressing: 0 is the broadcast address, 1-247 are individual slaves and
// 248-255 are reserved.
export const MODBUS_BROADCAST_ADDRESS = 0;
export const MODBUS_MIN_SLAVE_ADDRESS = 1;
export const MODBUS_MAX_SLAVE_ADDRESS = 247;
export const MODBUS_ADDRESS_SPACE_SIZE = 65536;

// Maximum item quantities per request from the Modbus application protocol.
export const MODBUS_MAX_READ_COILS_QUANTITY = 2000;
export const MODBUS_MAX_READ_REGISTERS_QUANTITY = 125;
export const MODBUS_MAX_WRITE_COILS_QUANTITY = 1968;
export const MODBUS_MAX_WRITE_REGISTERS_QUANTITY = 123;

// Modbus exception response codes and their standard descriptions.
export const MODBUS_EXCEPTION_ILLEGAL_FUNCTION = 0x01;
export const MODBUS_EXCEPTION_ILLEGAL_DATA_ADDRESS = 0x02;
export const MODBUS_EXCEPTION_ILLEGAL_DATA_VALUE = 0x03;
export const MODBUS_EXCEPTION_SERVER_DEVICE_FAILURE = 0x04;
export const MODBUS_EXCEPTION_ACKNOWLEDGE = 0x05;
export const MODBUS_EXCEPTION_SERVER_DEVICE_BUSY = 0x06;
export const MODBUS_EXCEPTION_NEGATIVE_ACKNOWLEDGE = 0x07;
export const MODBUS_EXCEPTION_MEMORY_PARITY_ERROR = 0x08;
export const MODBUS_EXCEPTION_GATEWAY_PATH_UNAVAILABLE = 0x10;
export const MODBUS_EXCEPTION_GATEWAY_TARGET_FAILED = 0x11;

export const MODBUS_EXCEPTION_DESCRIPTIONS: ReadonlyMap<number, string> = new Map<number, string>([
    [MODBUS_EXCEPTION_ILLEGAL_FUNCTION, 'Illegal Function'],
    [MODBUS_EXCEPTION_ILLEGAL_DATA_ADDRESS, 'Illegal Data Address'],
    [MODBUS_EXCEPTION_ILLEGAL_DATA_VALUE, 'Illegal Data Value'],
    [MODBUS_EXCEPTION_SERVER_DEVICE_FAILURE, 'Server Device Failure'],
    [MODBUS_EXCEPTION_ACKNOWLEDGE, 'Acknowledge'],
    [MODBUS_EXCEPTION_SERVER_DEVICE_BUSY, 'Server Device Busy'],
    [MODBUS_EXCEPTION_NEGATIVE_ACKNOWLEDGE, 'Negative Acknowledge'],
    [MODBUS_EXCEPTION_MEMORY_PARITY_ERROR, 'Memory Parity Error'],
    [MODBUS_EXCEPTION_GATEWAY_PATH_UNAVAILABLE, 'Gateway Path Unavailable'],
    [MODBUS_EXCEPTION_GATEWAY_TARGET_FAILED, 'Gateway Target Device Failed to Respond'],
]);

// Standard stop bits: 2 when no parity is used, 1 when parity is used.
export const MODBUS_STOP_BITS_WITHOUT_PARITY = 2;
export const MODBUS_STOP_BITS_WITH_PARITY = 1;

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
