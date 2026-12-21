import {MODBUS_MAX_DATA_FIELD_BYTES} from "./modbus-limits";

export interface SendFrameInput {
    readonly slaveAddress: number;
    readonly functionCode: number;
    readonly hexData: string;
}

const parseHexToken = (token: string): number[] => {
    const digits = token.startsWith('0x') || token.startsWith('0X') ? token.slice(2) : token;
    if (digits.length === 0 || digits.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(digits)) {
        throw new Error(`Invalid hex data "${token}": expected whole bytes like "0A" or "0A0B"`);
    }
    const bytes: number[] = [];
    for (let i = 0; i < digits.length; i += 2) {
        bytes.push(parseInt(digits.substring(i, i + 2), 16));
    }
    return bytes;
};

export const parseHexData = (hexData: string): number[] => {
    const bytes = hexData
        .split(/[\s,;]+/)
        .filter((token) => token.length > 0)
        .flatMap(parseHexToken);
    if (bytes.length > MODBUS_MAX_DATA_FIELD_BYTES) {
        throw new Error(`Data field is too long: ${bytes.length} bytes (maximum is ${MODBUS_MAX_DATA_FIELD_BYTES})`);
    }
    return bytes;
};

const validateByte = (value: number, name: string): void => {
    if (!Number.isInteger(value) || value < 0 || value > 0xff) {
        throw new Error(`${name} must be an integer between 0 and 255`);
    }
};

/** Builds the raw Modbus PDU payload (slave address + function code + data field) before mode framing. */
export const buildSendFrame = (input: SendFrameInput): number[] => {
    validateByte(input.slaveAddress, 'Slave address');
    validateByte(input.functionCode, 'Function code');
    return [input.slaveAddress, input.functionCode, ...parseHexData(input.hexData)];
};
