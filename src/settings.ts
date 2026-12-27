import {MAX_WATCHES, parseAddressWatch, type AddressWatch, type WatchFormat} from "./address-watch";
import {REGISTER_DATA_TYPES, type RegisterDataType} from "./data-field-strategy";
import {FunctionCodes} from "./function-codes";
import {parseHexData} from "./send-frame";
import {
    parseConnectionSource,
    resolveSerialLineOptions,
    STANDARD_SETTING,
    type ConnectionSource,
    type ModbusMode,
    type SerialParity
} from "./serial-line-options";

export const SETTINGS_VERSION = 1;
export const MAX_SETTINGS_FILE_BYTES = 256 * 1024;

const MIN_BAUD_RATE = 300;
const MAX_BAUD_RATE = 10000000;
const MAX_HEX_DATA_LENGTH = 2048;

export interface ConnectionSettings {
    readonly source: ConnectionSource;
    readonly mode: ModbusMode;
    readonly baudRate: number;
    readonly parity: SerialParity;
    /** Connection form value: `standard`, `7` or `8`. */
    readonly dataBits: string;
    /** Connection form value: `standard`, `1` or `2`. */
    readonly stopBits: string;
    readonly simulateTraffic: boolean;
}

export interface SendSettings {
    readonly slaveAddress: string;
    readonly functionCodeChoice: string;
    readonly customFunctionCode: string;
    readonly hexData: string;
}

export interface DecodeSettings {
    readonly registerDataTypes: readonly RegisterDataType[];
}

export interface WatchSettings {
    readonly label: string;
    readonly slaveAddress?: number;
    readonly address: number;
    readonly format: WatchFormat;
}

export interface Settings {
    readonly version: number;
    readonly connection: ConnectionSettings;
    readonly send: SendSettings;
    readonly decode: DecodeSettings;
    readonly watches: readonly WatchSettings[];
}

/** Current UI form values (all strings, like the DOM forms) used to build a settings snapshot. */
export interface SettingsInput {
    readonly connection: {
        readonly source: string;
        readonly mode: string;
        readonly baudRate: string;
        readonly parity: string;
        readonly dataBits: string;
        readonly stopBits: string;
        readonly simulateTraffic: boolean;
    };
    readonly send: SendSettings;
    readonly registerDataTypes: readonly string[];
    readonly watches: readonly AddressWatch[];
}

const asRecord = (value: unknown, name: string): Record<string, unknown> => {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        throw new Error(`Invalid settings: ${name} must be an object.`);
    }
    return value as Record<string, unknown>;
};

const asString = (value: unknown, name: string): string => {
    if (typeof value !== 'string') {
        throw new Error(`Invalid settings: ${name} must be a string.`);
    }
    return value;
};

const asBoolean = (value: unknown, name: string): boolean => {
    if (typeof value !== 'boolean') {
        throw new Error(`Invalid settings: ${name} must be true or false.`);
    }
    return value;
};

const parseConnectionSettings = (value: unknown): ConnectionSettings => {
    const raw = asRecord(value, 'connection');
    const source = parseConnectionSource(asString(raw.source, 'connection.source'));
    const mode = asString(raw.mode, 'connection.mode');
    const baudRate = raw.baudRate;
    if (typeof baudRate !== 'number' || !Number.isInteger(baudRate) || baudRate < MIN_BAUD_RATE || baudRate > MAX_BAUD_RATE) {
        throw new Error(`Invalid settings: connection.baudRate must be an integer between ${MIN_BAUD_RATE} and ${MAX_BAUD_RATE}.`);
    }
    const parity = asString(raw.parity, 'connection.parity');
    const dataBits = asString(raw.dataBits, 'connection.dataBits');
    const stopBits = asString(raw.stopBits, 'connection.stopBits');
    const resolved = resolveSerialLineOptions({mode, baudRate: String(baudRate), parity, dataBits, stopBits});
    return {
        source,
        mode: resolved.mode,
        baudRate: resolved.baudRate,
        parity: resolved.parity,
        dataBits: dataBits === STANDARD_SETTING ? STANDARD_SETTING : String(resolved.dataBits),
        stopBits: stopBits === STANDARD_SETTING ? STANDARD_SETTING : String(resolved.stopBits),
        simulateTraffic: asBoolean(raw.simulateTraffic, 'connection.simulateTraffic'),
    };
};

const parseFunctionCodeChoice = (value: unknown): string => {
    const choice = asString(value, 'send.functionCodeChoice');
    if (choice === 'custom') {
        return choice;
    }
    if (!/^\d+$/.test(choice) || !FunctionCodes.descriptions.has(Number(choice))) {
        throw new Error(`Invalid settings: unsupported send.functionCodeChoice "${choice}".`);
    }
    return String(Number(choice));
};

const parseSendSettings = (value: unknown): SendSettings => {
    const raw = asRecord(value, 'send');
    const slaveAddress = asString(raw.slaveAddress, 'send.slaveAddress');
    if (!/^\d+$/.test(slaveAddress) || Number(slaveAddress) > 0xff) {
        throw new Error('Invalid settings: send.slaveAddress must be an integer between 0 and 255.');
    }
    const functionCodeChoice = parseFunctionCodeChoice(raw.functionCodeChoice);
    const customFunctionCodeRaw = asString(raw.customFunctionCode, 'send.customFunctionCode');
    let customFunctionCode = '';
    if (functionCodeChoice === 'custom') {
        const trimmed = customFunctionCodeRaw.trim();
        if (!/^\d+$/.test(trimmed) || Number(trimmed) > 0xff) {
            throw new Error('Invalid settings: send.customFunctionCode must be an integer between 0 and 255.');
        }
        customFunctionCode = trimmed;
    }
    const hexData = asString(raw.hexData, 'send.hexData');
    if (hexData.length > MAX_HEX_DATA_LENGTH) {
        throw new Error(`Invalid settings: send.hexData is too long (maximum ${MAX_HEX_DATA_LENGTH} characters).`);
    }
    try {
        parseHexData(hexData);
    } catch (e: any) {
        throw new Error(`Invalid settings: send.hexData: ${e?.message || String(e)}`);
    }
    return {
        slaveAddress: String(Number(slaveAddress)),
        functionCodeChoice,
        customFunctionCode,
        hexData,
    };
};

const parseDecodeSettings = (value: unknown): DecodeSettings => {
    const raw = asRecord(value, 'decode');
    const rawTypes = raw.registerDataTypes;
    if (!Array.isArray(rawTypes)) {
        throw new Error('Invalid settings: decode.registerDataTypes must be a list.');
    }
    const registerDataTypes: RegisterDataType[] = [];
    rawTypes.forEach((item, index) => {
        if (typeof item !== 'string' || !(REGISTER_DATA_TYPES as readonly string[]).includes(item)) {
            throw new Error(`Invalid settings: unsupported decode.registerDataTypes[${index}] "${String(item)}".`);
        }
        const type = item as RegisterDataType;
        if (!registerDataTypes.includes(type)) {
            registerDataTypes.push(type);
        }
    });
    return {registerDataTypes};
};

const parseWatchSettings = (value: unknown, index: number): WatchSettings => {
    const raw = asRecord(value, `watches[${index}]`);
    const label = asString(raw.label, `watches[${index}].label`);
    let slaveText = 'any';
    const slaveAddress = raw.slaveAddress;
    if (slaveAddress !== undefined && slaveAddress !== null) {
        if (typeof slaveAddress !== 'number' || !Number.isInteger(slaveAddress) || slaveAddress < 0 || slaveAddress > 0xff) {
            throw new Error(`Invalid settings: watches[${index}].slaveAddress must be an integer between 0 and 255.`);
        }
        slaveText = String(slaveAddress);
    }
    const address = raw.address;
    if (typeof address !== 'number' || !Number.isInteger(address) || address < 0 || address > 0xffff) {
        throw new Error(`Invalid settings: watches[${index}].address must be an integer between 0 and 65535.`);
    }
    const format = asString(raw.format, `watches[${index}].format`);
    const watch = parseAddressWatch({label, slaveAddress: slaveText, address: String(address), format});
    return {label: watch.label, slaveAddress: watch.slaveAddress, address: watch.address, format: watch.format};
};

const parseWatches = (value: unknown): WatchSettings[] => {
    if (!Array.isArray(value)) {
        throw new Error('Invalid settings: watches must be a list.');
    }
    if (value.length > MAX_WATCHES) {
        throw new Error(`Invalid settings: too many watched addresses (maximum ${MAX_WATCHES}).`);
    }
    return value.map(parseWatchSettings);
};

/** Validates and normalizes a settings object read from untrusted JSON. */
export const parseSettings = (value: unknown): Settings => {
    const raw = asRecord(value, 'settings');
    if (raw.version !== SETTINGS_VERSION) {
        throw new Error(`Invalid settings: unsupported version "${String(raw.version)}" (expected ${SETTINGS_VERSION}).`);
    }
    return {
        version: SETTINGS_VERSION,
        connection: parseConnectionSettings(raw.connection),
        send: parseSendSettings(raw.send),
        decode: parseDecodeSettings(raw.decode),
        watches: parseWatches(raw.watches),
    };
};

/** Parses and validates settings file text (bounded in size). */
export const parseSettingsJson = (text: string): Settings => {
    if (text.length > MAX_SETTINGS_FILE_BYTES) {
        throw new Error(`Settings file is too large (maximum ${MAX_SETTINGS_FILE_BYTES} bytes).`);
    }
    let value: unknown;
    try {
        value = JSON.parse(text);
    } catch {
        throw new Error('Settings file is not valid JSON.');
    }
    return parseSettings(value);
};

/** Builds and validates a settings snapshot from the current UI values. */
export const createSettings = (input: SettingsInput): Settings => parseSettings({
    version: SETTINGS_VERSION,
    connection: {
        source: input.connection.source,
        mode: input.connection.mode,
        baudRate: Number(input.connection.baudRate),
        parity: input.connection.parity,
        dataBits: input.connection.dataBits,
        stopBits: input.connection.stopBits,
        simulateTraffic: input.connection.simulateTraffic,
    },
    send: {
        slaveAddress: input.send.slaveAddress,
        functionCodeChoice: input.send.functionCodeChoice,
        customFunctionCode: input.send.customFunctionCode,
        hexData: input.send.hexData,
    },
    decode: {registerDataTypes: [...input.registerDataTypes]},
    watches: input.watches.map((watch) => ({
        label: watch.label,
        ...(watch.slaveAddress === undefined ? {} : {slaveAddress: watch.slaveAddress}),
        address: watch.address,
        format: watch.format,
    })),
});

export const serializeSettings = (settings: Settings): string => JSON.stringify(settings, null, 2);

