import {
    AddressQuantity,
    AddressQuantityBooleans,
    AddressQuantityRegisters,
    AddressRegister,
    AddressBoolean,
    Booleans,
    REGISTER_DATA_TYPES,
    Registers,
    type RegisterDataType
} from "./data-field-strategy";
import type {Frame} from "./frame";

export type WatchFormat = RegisterDataType | 'Bool';

export const WATCH_FORMATS: readonly WatchFormat[] = [...REGISTER_DATA_TYPES, 'Bool'];

const FORMAT_BYTE_SIZES: Readonly<Record<WatchFormat, number>> = {
    Uint8: 1,
    Int8: 1,
    Uint16: 2,
    Int16: 2,
    Uint32: 4,
    Int32: 4,
    Float32: 4,
    Float64: 8,
    Bool: 1,
};

/** Number of Modbus data addresses (registers/coils) spanned by a watch format. */
export const formatRegisterSpan = (format: WatchFormat): number =>
    format === 'Bool' ? 1 : Math.ceil(FORMAT_BYTE_SIZES[format] / 2);

/** Number of data field bytes represented by a watch format (Bool is one bit). */
export const formatByteSize = (format: WatchFormat): number => FORMAT_BYTE_SIZES[format];

export interface AddressWatch {
    readonly label: string;
    /** Target slave address; `undefined` matches any slave. */
    readonly slaveAddress?: number;
    readonly address: number;
    readonly format: WatchFormat;
}

export interface AddressWatchInput {
    readonly label: string;
    readonly slaveAddress: string;
    readonly address: string;
    readonly format: string;
}

export interface WatchMatch {
    readonly label: string;
    readonly slaveAddress: number;
    readonly address: number;
    readonly format: WatchFormat;
    readonly value: string;
}

const MAX_WATCH_LABEL_LENGTH = 80;

const parseIntegerInRange = (text: string, min: number, max: number, name: string): number => {
    if (!/^\d+$/.test(text)) {
        throw new Error(`${name} must be an integer between ${min} and ${max}.`);
    }
    const value = Number(text);
    if (!Number.isSafeInteger(value) || value < min || value > max) {
        throw new Error(`${name} must be an integer between ${min} and ${max}.`);
    }
    return value;
};

export const parseAddressWatch = (input: AddressWatchInput): AddressWatch => {
    const label = input.label.trim();
    if (label.length === 0) {
        throw new Error('Watch label must not be empty.');
    }
    if (label.length > MAX_WATCH_LABEL_LENGTH) {
        throw new Error(`Watch label is too long (maximum ${MAX_WATCH_LABEL_LENGTH} characters).`);
    }
    const slaveText = input.slaveAddress.trim();
    let slaveAddress: number | undefined;
    if (slaveText !== '' && slaveText.toLowerCase() !== 'any') {
        slaveAddress = parseIntegerInRange(slaveText, 0, 0xff, 'Slave address');
    }
    const address = parseIntegerInRange(input.address.trim(), 0, 0xffff, 'Data address');
    if (!WATCH_FORMATS.includes(input.format as WatchFormat)) {
        throw new Error(`Unsupported data format "${input.format}".`);
    }
    return {label, slaveAddress, address, format: input.format as WatchFormat};
};

const decodeRegisterValue = (bytes: number[], byteOffset: number, format: RegisterDataType): string => {
    const view = new DataView(new Uint8Array(bytes).buffer);
    switch (format) {
        case 'Uint8':
            return view.getUint8(byteOffset).toString();
        case 'Int8':
            return view.getInt8(byteOffset).toString();
        case 'Uint16':
            return view.getUint16(byteOffset, false).toString();
        case 'Int16':
            return view.getInt16(byteOffset, false).toString();
        case 'Uint32':
            return view.getUint32(byteOffset, false).toString();
        case 'Int32':
            return view.getInt32(byteOffset, false).toString();
        case 'Float32':
            return view.getFloat32(byteOffset, false).toString();
        case 'Float64':
            return view.getFloat64(byteOffset, false).toString();
    }
};

interface PendingRead {
    readonly startAddress: number;
    readonly quantity: number;
}


export class AddressWatchMatcher {
    private readonly watches: AddressWatch[] = [];
    private readonly pendingReads = new Map<string, PendingRead>();

    constructor(private readonly maxWatches: number = MAX_WATCHES) {
        if (!Number.isInteger(maxWatches) || maxWatches <= 0) {
            throw new Error(`Invalid maxWatches: ${maxWatches}`);
        }
    }

    get list(): readonly AddressWatch[] {
        return this.watches;
    }

    add(watch: AddressWatch): void {
        if (this.watches.length >= this.maxWatches) {
            throw new Error(`Too many watched addresses (maximum ${this.maxWatches}).`);
        }
        this.watches.push({...watch, label: watch.label.trim()});
    }

    remove(index: number): void {
        if (!Number.isInteger(index) || index < 0 || index >= this.watches.length) {
            throw new Error(`Invalid watch index: ${index}`);
        }
        this.watches.splice(index, 1);
    }

    clearPending(): void {
        this.pendingReads.clear();
    }

    processFrame(frame: Frame): WatchMatch[] {
        const matches: WatchMatch[] = [];
        if (this.watches.length === 0 || frame.type === 'error' ||
            frame.slaveAddress === undefined || frame.functionCode === undefined) {
            return matches;
        }
        const slave = frame.slaveAddress;
        switch (frame.functionCode) {
            case 0x01:
            case 0x02:
                this.processCoilRead(frame, slave, frame.functionCode, matches);
                break;
            case 0x03:
            case 0x04:
                this.processRegisterRead(frame, slave, frame.functionCode, matches);
                break;
            case 0x05:
                this.processWriteSingleCoil(frame, slave, matches);
                break;
            case 0x06:
                this.processWriteSingleRegister(frame, slave, matches);
                break;
            case 0x0f:
                this.processWriteMultipleCoils(frame, slave, matches);
                break;
            case 0x10:
                this.processWriteMultipleRegisters(frame, slave, matches);
                break;
            default:
                break;
        }
        return matches;
    }


    private processRegisterRead(frame: Frame, slave: number, functionCode: number, matches: WatchMatch[]): void {
        const key = `${slave}:${functionCode}`;
        if (frame.type !== 'send' && frame.slaveResponse?.object instanceof Registers) {
            const pending = this.pendingReads.get(key);
            this.pendingReads.delete(key);
            if (pending) {
                this.extractRegisters(frame.dataField, 1, pending.startAddress, pending.quantity, slave, matches);
            }
            return;
        }
        const request = frame.masterRequest?.object;
        if (request instanceof AddressQuantity) {
            this.pendingReads.set(key, {startAddress: request.address, quantity: request.quantity});
        }
    }

    private processCoilRead(frame: Frame, slave: number, functionCode: number, matches: WatchMatch[]): void {
        const key = `${slave}:${functionCode}`;
        const response = frame.slaveResponse?.object;
        const pending = this.pendingReads.get(key);
        if (frame.type !== 'send' && response instanceof Booleans && pending) {
            this.pendingReads.delete(key);
            this.extractBooleans(response, pending.startAddress, pending.quantity, slave, matches);
            return;
        }
        const request = frame.masterRequest?.object;
        if (request instanceof AddressQuantity) {
            this.pendingReads.set(key, {startAddress: request.address, quantity: request.quantity});
        }
    }

    private processWriteSingleCoil(frame: Frame, slave: number, matches: WatchMatch[]): void {
        const request = frame.masterRequest?.object;
        if (!(request instanceof AddressBoolean)) {
            return;
        }
        for (const watch of this.watches) {
            if (watch.format !== 'Bool' || watch.address !== request.address || !this.includesSlave(watch, slave)) {
                continue;
            }
            matches.push({
                label: watch.label,
                slaveAddress: slave,
                address: watch.address,
                format: watch.format,
                value: request.boolean ? 'true' : 'false',
            });
        }
    }

    private processWriteSingleRegister(frame: Frame, slave: number, matches: WatchMatch[]): void {
        const request = frame.masterRequest?.object;
        if (!(request instanceof AddressRegister)) {
            return;
        }
        const bytes = [(request.register >> 8) & 0xff, request.register & 0xff];
        for (const watch of this.watches) {
            if (watch.format === 'Bool' || formatRegisterSpan(watch.format) > 1 ||
                watch.address !== request.address || !this.includesSlave(watch, slave)) {
                continue;
            }
            matches.push({
                label: watch.label,
                slaveAddress: slave,
                address: watch.address,
                format: watch.format,
                value: decodeRegisterValue(bytes, 0, watch.format),
            });
        }
    }

    private processWriteMultipleCoils(frame: Frame, slave: number, matches: WatchMatch[]): void {
        const request = frame.masterRequest?.object;
        if (request instanceof AddressQuantityBooleans) {
            this.extractBooleans(request.booleans, request.address, request.quantity, slave, matches);
        }
    }

    private processWriteMultipleRegisters(frame: Frame, slave: number, matches: WatchMatch[]): void {
        const request = frame.masterRequest?.object;
        if (request instanceof AddressQuantityRegisters) {
            this.extractRegisters(frame.dataField, 5, request.address, request.quantity, slave, matches);
        }
    }


    private extractRegisters(
        dataField: number[],
        dataStart: number,
        startAddress: number,
        quantity: number,
        slave: number,
        matches: WatchMatch[]
    ): void {
        for (const watch of this.watches) {
            if (watch.format === 'Bool' || !this.includesSlave(watch, slave) ||
                !this.isCovered(watch, startAddress, quantity)) {
                continue;
            }
            const byteOffset = dataStart + (watch.address - startAddress) * 2;
            if (byteOffset + FORMAT_BYTE_SIZES[watch.format] > dataField.length) {
                continue;
            }
            matches.push({
                label: watch.label,
                slaveAddress: slave,
                address: watch.address,
                format: watch.format,
                value: decodeRegisterValue(dataField, byteOffset, watch.format),
            });
        }
    }

    private extractBooleans(
        booleans: Booleans,
        startAddress: number,
        quantity: number,
        slave: number,
        matches: WatchMatch[]
    ): void {
        for (const watch of this.watches) {
            if (watch.format !== 'Bool' || !this.includesSlave(watch, slave) ||
                !this.isCovered(watch, startAddress, quantity)) {
                continue;
            }
            const index = watch.address - startAddress;
            if (index >= booleans.booleans.length) {
                continue;
            }
            matches.push({
                label: watch.label,
                slaveAddress: slave,
                address: watch.address,
                format: watch.format,
                value: booleans.booleans[index] ? 'true' : 'false',
            });
        }
    }

    private includesSlave(watch: AddressWatch, slave: number): boolean {
        return watch.slaveAddress === undefined || watch.slaveAddress === slave;
    }

    private isCovered(watch: AddressWatch, startAddress: number, quantity: number): boolean {
        const span = formatRegisterSpan(watch.format);
        return watch.address >= startAddress && watch.address + span <= startAddress + quantity;
    }
}

const MAX_WATCHES = 100;