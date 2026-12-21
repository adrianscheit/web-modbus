import {Converters} from "./converters";

export type RegisterDataType =
    | 'Uint8'
    | 'Int8'
    | 'Uint16'
    | 'Int16'
    | 'Uint32'
    | 'Int32'
    | 'Float32'
    | 'Float64';

export const REGISTER_DATA_TYPES: readonly RegisterDataType[] = [
    'Uint8',
    'Int8',
    'Uint16',
    'Int16',
    'Uint32',
    'Int32',
    'Float32',
    'Float64'
];

export interface DecodeOptions {
    readonly registerDataTypes?: ReadonlySet<RegisterDataType>;
}

export type DataFieldStrategy = new (data: number[], options?: DecodeOptions) => unknown;

const readUInt16BE = (data: number[], offset: number): number =>
    ((data[offset] & 0xff) << 8) | (data[offset + 1] & 0xff);

export class AddressQuantity {
    readonly address: number;
    readonly quantity: number;

    constructor(data: number[]) {
        if (data.length !== 4) {
            throw new Error(`Invalid data format for AddressQuantity!`);
        }
        this.address = readUInt16BE(data, 0);
        this.quantity = readUInt16BE(data, 2);
    }
}

export class Booleans {
    // Modbus packs coils/discrete inputs LSB-first: the lowest addressed item is bit 0 of the first byte.
    static readonly bitsInByte: readonly number[] = [0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80];
    readonly booleans: boolean[];

    constructor(data: number[]) {
        if (data.length < 2 || data[0] < 1 || data[0] !== data.length - 1) {
            throw new Error(`Invalid data format for Booleans!`);
        }
        this.booleans = data.slice(1).flatMap((byte) => Booleans.bitsInByte.map((bit) => !!(bit & byte)));
    }
}

export class Registers {
    readonly Uint8?: number[];
    readonly Int8?: number[];
    readonly Uint16?: number[];
    readonly Int16?: number[];
    readonly Uint32?: number[];
    readonly Int32?: number[];
    readonly Float32?: number[];
    readonly Float64?: number[];

    constructor(data: number[], options: DecodeOptions = {}) {
        if (data.length < 3 || data[0] < 2 || data[0] !== data.length - 1 || (data[0] & 0x1) !== 0) {
            throw new Error(`Invalid data format for Registers!`);
        }
        const dataView = new DataView(new Uint8Array(data).buffer);
        const enabled = options.registerDataTypes ?? new Set<RegisterDataType>();
        if (enabled.has('Uint8')) {
            this.Uint8 = Registers.decode(dataView, 1, (view, offset) => view.getUint8(offset));
        }
        if (enabled.has('Int8')) {
            this.Int8 = Registers.decode(dataView, 1, (view, offset) => view.getInt8(offset));
        }
        if (enabled.has('Uint16')) {
            this.Uint16 = Registers.decode(dataView, 2, (view, offset) => view.getUint16(offset, false));
        }
        if (enabled.has('Int16')) {
            this.Int16 = Registers.decode(dataView, 2, (view, offset) => view.getInt16(offset, false));
        }
        if (enabled.has('Uint32')) {
            this.Uint32 = Registers.decode(dataView, 4, (view, offset) => view.getUint32(offset, false));
        }
        if (enabled.has('Int32')) {
            this.Int32 = Registers.decode(dataView, 4, (view, offset) => view.getInt32(offset, false));
        }
        if (enabled.has('Float32')) {
            this.Float32 = Registers.decode(dataView, 4, (view, offset) => view.getFloat32(offset, false));
        }
        if (enabled.has('Float64')) {
            this.Float64 = Registers.decode(dataView, 8, (view, offset) => view.getFloat64(offset, false));
        }
    }

    private static decode(
        dataView: DataView,
        quantityOfBytes: 1 | 2 | 4 | 8,
        read: (view: DataView, offset: number) => number
    ): number[] {
        const result: number[] = [];
        for (let offset = 1; offset <= dataView.byteLength - quantityOfBytes; offset += quantityOfBytes) {
            result.push(read(dataView, offset));
        }
        return result;
    }
}

export class AddressBoolean {
    readonly address: number;
    readonly boolean: boolean;

    constructor(data: number[]) {
        if (data.length !== 4) {
            throw new Error(`Invalid data format for AddressBoolean!`);
        }
        this.address = readUInt16BE(data, 0);
        if (data[2] === 0x00 && data[3] === 0x00) {
            this.boolean = false;
        } else if (data[2] === 0xFF && data[3] === 0x00) {
            this.boolean = true;
        } else {
            throw new Error('Invalid data format for coil state... Allowed only: 0xFF00, 0x0000');
        }
    }
}

export class AddressRegister {
    readonly address: number;
    readonly register: number;

    constructor(data: number[]) {
        if (data.length !== 4) {
            throw new Error(`Invalid data format for AddressRegister!`);
        }
        this.address = readUInt16BE(data, 0);
        this.register = readUInt16BE(data, 2);
    }
}

export class AddressQuantityBooleans extends AddressQuantity {
    readonly booleans: Booleans;

    constructor(data: number[]) {
        if (data.length <= 4) {
            throw new Error(`Invalid data format for AddressQuantityBooleans!`);
        }
        super(data.slice(0, 4));
        this.booleans = new Booleans(data.slice(4));
    }
}

export class AddressQuantityRegisters extends AddressQuantity {
    readonly registers: Registers;

    constructor(data: number[], options: DecodeOptions = {}) {
        if (data.length <= 4) {
            throw new Error(`Invalid data format for AddressQuantityRegisters!`);
        }
        super(data.slice(0, 4));
        this.registers = new Registers(data.slice(4), options);
    }
}

export class Exception {
    static exceptionDescriptions: ReadonlyMap<number, string> = new Map<number, string>([
        [0x01, 'Illegal Function'],
        [0x02, 'Illegal Data Address'],
        [0x03, 'Illegal Data Value'],
        [0x04, 'Server Device Failure'],
        [0x05, 'Acknowledge'],
        [0x06, 'Server Device Busy'],
        [0x07, 'Negative Acknowledge'],
        [0x08, 'Memory Parity Error'],
        [0x10, 'Gateway Path Unavailable'],
        [0x11, 'Gateway Target Device Failed to Respond'],
    ]);
    readonly exceptionCode: number;
    readonly exceptionDescription: string;

    constructor(data: number[]) {
        if (data.length !== 1) {
            throw new Error('Only one byte of exception code is allowed!');
        }
        this.exceptionCode = data[0];
        this.exceptionDescription = Exception.exceptionDescriptions.get(this.exceptionCode) ??
            `0x${Converters.byteToHex(this.exceptionCode)} => UNKNOWN EXCEPTION CODE`;
    }
}

