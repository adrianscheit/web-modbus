import {
    MODBUS_ASCII_DATA_BITS,
    MODBUS_RTU_DATA_BITS,
    MODBUS_STOP_BITS_WITHOUT_PARITY,
    MODBUS_STOP_BITS_WITH_PARITY
} from "./modbus-limits";

export type ModbusMode = 'RTU' | 'ASCII';
export type SerialParity = 'none' | 'even' | 'odd';
export type ConnectionSource = 'serial' | 'simulation';

/** Form value meaning "use the standard Modbus setting for the selected mode/parity". */
export const STANDARD_SETTING = 'standard';

export interface SerialLineFormSelection {
    readonly mode: string;
    readonly baudRate: string;
    readonly parity: string;
    readonly dataBits: string;
    readonly stopBits: string;
}

export interface SerialLineOptions {
    readonly mode: ModbusMode;
    readonly baudRate: number;
    readonly parity: SerialParity;
    readonly dataBits: number;
    readonly stopBits: number;
}

export const standardDataBits = (mode: ModbusMode): number =>
    mode === 'ASCII' ? MODBUS_ASCII_DATA_BITS : MODBUS_RTU_DATA_BITS;

export const standardStopBits = (parity: SerialParity): number =>
    parity === 'none' ? MODBUS_STOP_BITS_WITHOUT_PARITY : MODBUS_STOP_BITS_WITH_PARITY;

const parseBaudRate = (raw: string): number => {
    const baudRate = Number(raw);
    if (!Number.isFinite(baudRate) || baudRate <= 0) {
        throw new Error(`Invalid baud rate: ${raw}`);
    }
    return baudRate;
};

const parseMode = (raw: string): ModbusMode => {
    if (raw !== 'RTU' && raw !== 'ASCII') {
        throw new Error(`Invalid Modbus mode: ${raw}`);
    }
    return raw;
};

export const parseConnectionSource = (raw: string): ConnectionSource => {
    if (raw !== 'serial' && raw !== 'simulation') {
        throw new Error(`Invalid connection source: ${raw}`);
    }
    return raw;
};

const parseParity = (raw: string): SerialParity => {
    if (raw !== 'none' && raw !== 'even' && raw !== 'odd') {
        throw new Error(`Invalid parity: ${raw}`);
    }
    return raw;
};

const parseOverride = (
    raw: string,
    standard: number,
    allowed: readonly number[],
    name: string
): number => {
    if (raw === STANDARD_SETTING) {
        return standard;
    }
    const value = Number(raw);
    if (!allowed.includes(value)) {
        throw new Error(`Invalid ${name}: ${raw} (allowed: ${STANDARD_SETTING}, ${allowed.join(', ')})`);
    }
    return value;
};

/**
 * Resolves the connection form selection to Web Serial options. Standard Modbus
 * values are the default, while non-standard data/stop bit overrides are
 * accepted for diagnosing misconfigured devices.
 */
export const resolveSerialLineOptions = (selection: SerialLineFormSelection): SerialLineOptions => {
    const mode = parseMode(selection.mode);
    const parity = parseParity(selection.parity);
    return {
        mode,
        baudRate: parseBaudRate(selection.baudRate),
        parity,
        dataBits: parseOverride(selection.dataBits, standardDataBits(mode), [7, 8], 'data bits'),
        stopBits: parseOverride(selection.stopBits, standardStopBits(parity), [1, 2], 'stop bits'),
    };
};
