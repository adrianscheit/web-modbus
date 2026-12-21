import {Converters} from "./converters";
import {
    AddressBoolean,
    AddressQuantity,
    AddressQuantityBooleans,
    AddressQuantityRegisters,
    AddressRegister,
    Booleans,
    DataFieldStrategy,
    DecodeOptions,
    Exception,
    Registers
} from "./data-field-strategy";

/** Modbus application protocol function codes used by this tool. */
export const ModbusFunctionCode = {
    ReadCoils: 0x01,
    ReadDiscreteInputs: 0x02,
    ReadHoldingRegisters: 0x03,
    ReadInputRegisters: 0x04,
    WriteSingleCoil: 0x05,
    WriteSingleRegister: 0x06,
    ReadExceptionsStatus: 0x07,
    DiagnosticTest: 0x08,
    WriteMultipleCoils: 0x0f,
    WriteMultipleRegisters: 0x10,
    IdentifyDeviceServer: 0x11,
} as const;

/** Broad category of a function code, used to pick decoding and request handling. */
export type FunctionCodeKind =
    | 'read-bits'
    | 'read-registers'
    | 'write-single-coil'
    | 'write-single-register'
    | 'write-multiple-coils'
    | 'write-multiple-registers';

const BROADCASTABLE_KINDS: ReadonlySet<FunctionCodeKind> = new Set<FunctionCodeKind>([
    'write-single-coil',
    'write-single-register',
    'write-multiple-coils',
    'write-multiple-registers'
]);

interface FunctionCodeDetails {
    readonly code: number;
    readonly description: string;
    readonly kind?: FunctionCodeKind;
    readonly masterRequestStrategy?: DataFieldStrategy;
    readonly slaveResponseStrategy?: DataFieldStrategy;
}

const allFunctionCodeDetails: ReadonlySet<FunctionCodeDetails> = new Set<FunctionCodeDetails>([
    {
        code: ModbusFunctionCode.ReadCoils,
        description: 'Read Coils',
        kind: 'read-bits',
        masterRequestStrategy: AddressQuantity,
        slaveResponseStrategy: Booleans
    },
    {
        code: ModbusFunctionCode.ReadDiscreteInputs,
        description: 'Read Discrete Inputs',
        kind: 'read-bits',
        masterRequestStrategy: AddressQuantity,
        slaveResponseStrategy: Booleans
    },
    {
        code: ModbusFunctionCode.ReadHoldingRegisters,
        description: 'Read Holding Registers',
        kind: 'read-registers',
        masterRequestStrategy: AddressQuantity,
        slaveResponseStrategy: Registers
    },
    {
        code: ModbusFunctionCode.ReadInputRegisters,
        description: 'Read Input Registers',
        kind: 'read-registers',
        masterRequestStrategy: AddressQuantity,
        slaveResponseStrategy: Registers
    },
    {
        code: ModbusFunctionCode.WriteSingleCoil,
        description: 'Write Single Coil',
        kind: 'write-single-coil',
        masterRequestStrategy: AddressBoolean,
        slaveResponseStrategy: AddressBoolean
    },
    {
        code: ModbusFunctionCode.WriteSingleRegister,
        description: 'Write Single Register',
        kind: 'write-single-register',
        masterRequestStrategy: AddressRegister,
        slaveResponseStrategy: AddressRegister
    },
    {
        code: ModbusFunctionCode.ReadExceptionsStatus,
        description: 'Read Exceptions Status'
    },
    {
        code: ModbusFunctionCode.DiagnosticTest,
        description: 'Diagnostic Test'
    },
    {
        code: ModbusFunctionCode.WriteMultipleCoils,
        description: 'Write Multiple Coils',
        kind: 'write-multiple-coils',
        masterRequestStrategy: AddressQuantityBooleans,
        slaveResponseStrategy: AddressQuantity
    },
    {
        code: ModbusFunctionCode.WriteMultipleRegisters,
        description: 'Write Multiple Registers',
        kind: 'write-multiple-registers',
        masterRequestStrategy: AddressQuantityRegisters,
        slaveResponseStrategy: AddressQuantity
    },
    {
        code: ModbusFunctionCode.IdentifyDeviceServer,
        description: 'Identify Device Server'
    },
]);

export type StrategyResult = { object?: unknown, error?: string } | undefined;

export class FunctionCodes {
    static descriptions: ReadonlyMap<number, string> = new Map<number, string>([...allFunctionCodeDetails]
        .map((it) => [it.code, it.description])
    );
    static masterRequestStrategies: ReadonlyMap<number, DataFieldStrategy> = new Map<number, DataFieldStrategy>([...allFunctionCodeDetails]
        .filter((it) => it.masterRequestStrategy)
        .map((it) => [it.code, it.masterRequestStrategy!])
    );
    static slaveResponseStrategies: ReadonlyMap<number, DataFieldStrategy> = new Map<number, DataFieldStrategy>([...allFunctionCodeDetails]
        .filter((it) => it.slaveResponseStrategy)
        .map((it) => [it.code, it.slaveResponseStrategy!])
    );
    static kinds: ReadonlyMap<number, FunctionCodeKind> = new Map<number, FunctionCodeKind>([...allFunctionCodeDetails]
        .filter((it) => it.kind)
        .map((it) => [it.code, it.kind!])
    );

    static getKind(code: number): FunctionCodeKind | undefined {
        return this.kinds.get(code);
    }

    static isBroadcastable(code: number): boolean {
        const kind = this.kinds.get(code);
        return kind !== undefined && BROADCASTABLE_KINDS.has(kind);
    }

    static getDescription(code: number | undefined): string {
        if (code === undefined) {
            return '';
        }
        const description = this.descriptions.get(code & ~0x80);
        if (description) {
            return this._getDescription(code, description);
        }
        return this._getDescription(code, '(UNKNOWN)');
    }

    static isError(code: number): boolean {
        return !!(code & 0x80);
    }

    static newMasterRequest(code: number, dataFieldBytes: number[], options: DecodeOptions = {}): StrategyResult {
        return this._newDataFieldStrategy(this.masterRequestStrategies.get(code), dataFieldBytes, options);
    }

    static newSlaveResponse(code: number, dataFieldBytes: number[], options: DecodeOptions = {}): StrategyResult {
        return this._newDataFieldStrategy(
            this.isError(code) ? Exception : this.slaveResponseStrategies.get(code),
            dataFieldBytes,
            options
        );
    }

    private static _getDescription(code: number, description: string): string {
        return `${code} = 0x${Converters.byteToHex(code)} => ${description} ${this.isError(code) ? '(ERROR)' : ''}`;
    }

    private static _newDataFieldStrategy(
        strategy: DataFieldStrategy | undefined,
        dataFieldBytes: number[],
        options: DecodeOptions
    ): StrategyResult {
        if (strategy) {
            try {
                return {object: new strategy(dataFieldBytes, options)};
            } catch (e: any) {
                return {error: e.message};
            }
        }
        return undefined;
    }
}