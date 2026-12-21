import {FunctionCodes, ModbusFunctionCode} from "./function-codes";
import {
    MODBUS_ADDRESS_SPACE_SIZE,
    MODBUS_BROADCAST_ADDRESS,
    MODBUS_EXCEPTION_ILLEGAL_DATA_ADDRESS,
    MODBUS_EXCEPTION_ILLEGAL_DATA_VALUE,
    MODBUS_EXCEPTION_ILLEGAL_FUNCTION,
    MODBUS_MAX_READ_COILS_QUANTITY,
    MODBUS_MAX_READ_REGISTERS_QUANTITY,
    MODBUS_MAX_SLAVE_ADDRESS,
    MODBUS_MAX_WRITE_COILS_QUANTITY,
    MODBUS_MAX_WRITE_REGISTERS_QUANTITY,
    MODBUS_MIN_SLAVE_ADDRESS
} from "./modbus-limits";

export const SIMULATED_DEFAULT_ADDRESS_SPACE = 10000;

const FUNCTION_READ_COILS = ModbusFunctionCode.ReadCoils;
const FUNCTION_READ_DISCRETE_INPUTS = ModbusFunctionCode.ReadDiscreteInputs;
const FUNCTION_READ_HOLDING_REGISTERS = ModbusFunctionCode.ReadHoldingRegisters;
const FUNCTION_READ_INPUT_REGISTERS = ModbusFunctionCode.ReadInputRegisters;
const FUNCTION_WRITE_SINGLE_COIL = ModbusFunctionCode.WriteSingleCoil;
const FUNCTION_WRITE_SINGLE_REGISTER = ModbusFunctionCode.WriteSingleRegister;
const FUNCTION_WRITE_MULTIPLE_COILS = ModbusFunctionCode.WriteMultipleCoils;
const FUNCTION_WRITE_MULTIPLE_REGISTERS = ModbusFunctionCode.WriteMultipleRegisters;

const COIL_ON = 0xff00;
const COIL_OFF = 0x0000;

const isValidByte = (value: number): boolean =>
    Number.isInteger(value) && value >= 0 && value <= 0xff;

const isValidRegisterValue = (value: number): boolean =>
    Number.isInteger(value) && value >= 0 && value <= 0xffff;

const readUInt16 = (data: readonly number[], offset: number): number =>
    ((data[offset] & 0xff) << 8) | (data[offset + 1] & 0xff);

const exceptionResponse = (functionCode: number, exceptionCode: number): number[] =>
    [functionCode | 0x80, exceptionCode];

const packBits = (values: readonly boolean[]): number[] => {
    const bytes: number[] = [];
    for (let offset = 0; offset < values.length; offset += 8) {
        let value = 0;
        for (let bit = 0; bit < 8 && offset + bit < values.length; ++bit) {
            if (values[offset + bit]) {
                value |= 1 << bit;
            }
        }
        bytes.push(value);
    }
    return bytes;
};

const packRegisters = (values: readonly number[]): number[] =>
    values.flatMap((value) => [(value >> 8) & 0xff, value & 0xff]);

const isBroadcastFunctionCode = (functionCode: number): boolean =>
    FunctionCodes.isBroadcastable(functionCode);

export interface SimulatedSlaveOptions {
    readonly name?: string;
    readonly addressSpace?: number;
    readonly coils?: readonly boolean[];
    readonly discreteInputs?: readonly boolean[];
    readonly holdingRegisters?: readonly number[];
    readonly inputRegisters?: readonly number[];
}

/**
 * A simulated Modbus slave with an in-memory data model. The address space is
 * sparse: unwritten values read as 0 / false, and writes are stored by address.
 */
export class SimulatedSlave {
    readonly address: number;
    readonly name: string;
    readonly addressSpace: number;
    private readonly coils = new Map<number, boolean>();
    private readonly discreteInputs = new Map<number, boolean>();
    private readonly holdingRegisters = new Map<number, number>();
    private readonly inputRegisters = new Map<number, number>();

    constructor(address: number, options: SimulatedSlaveOptions = {}) {
        if (!Number.isInteger(address) || address < MODBUS_MIN_SLAVE_ADDRESS || address > MODBUS_MAX_SLAVE_ADDRESS) {
            throw new Error(`Invalid slave address: ${address} (allowed: ${MODBUS_MIN_SLAVE_ADDRESS}-${MODBUS_MAX_SLAVE_ADDRESS})`);
        }
        const addressSpace = options.addressSpace ?? SIMULATED_DEFAULT_ADDRESS_SPACE;
        if (!Number.isInteger(addressSpace) || addressSpace < 1 || addressSpace > MODBUS_ADDRESS_SPACE_SIZE) {
            throw new Error(`Invalid address space: ${addressSpace} (allowed: 1-${MODBUS_ADDRESS_SPACE_SIZE})`);
        }
        this.address = address;
        this.name = options.name ?? `Slave ${address}`;
        this.addressSpace = addressSpace;
        this.loadBits(options.coils, this.coils);
        this.loadBits(options.discreteInputs, this.discreteInputs);
        this.loadRegisters(options.holdingRegisters, this.holdingRegisters);
        this.loadRegisters(options.inputRegisters, this.inputRegisters);
    }

    handleRequest(functionCode: number, dataField: readonly number[]): number[] {
        switch (functionCode) {
            case FUNCTION_READ_COILS:
                return this.readBits(functionCode, dataField, this.coils);
            case FUNCTION_READ_DISCRETE_INPUTS:
                return this.readBits(functionCode, dataField, this.discreteInputs);
            case FUNCTION_READ_HOLDING_REGISTERS:
                return this.readRegisters(functionCode, dataField, this.holdingRegisters);
            case FUNCTION_READ_INPUT_REGISTERS:
                return this.readRegisters(functionCode, dataField, this.inputRegisters);
            case FUNCTION_WRITE_SINGLE_COIL:
                return this.writeSingleCoil(dataField);
            case FUNCTION_WRITE_SINGLE_REGISTER:
                return this.writeSingleRegister(dataField);
            case FUNCTION_WRITE_MULTIPLE_COILS:
                return this.writeMultipleCoils(dataField);
            case FUNCTION_WRITE_MULTIPLE_REGISTERS:
                return this.writeMultipleRegisters(dataField);
            default:
                return exceptionResponse(functionCode, MODBUS_EXCEPTION_ILLEGAL_FUNCTION);
        }
    }

    private loadBits(seed: readonly boolean[] | undefined, target: Map<number, boolean>): void {
        if (!seed) {
            return;
        }
        if (seed.length > this.addressSpace) {
            throw new Error(`Bit seed length ${seed.length} exceeds address space ${this.addressSpace}`);
        }
        seed.forEach((value, address) => target.set(address, value));
    }

    private loadRegisters(seed: readonly number[] | undefined, target: Map<number, number>): void {
        if (!seed) {
            return;
        }
        if (seed.length > this.addressSpace) {
            throw new Error(`Register seed length ${seed.length} exceeds address space ${this.addressSpace}`);
        }
        seed.forEach((value, address) => {
            if (!isValidRegisterValue(value)) {
                throw new Error(`Invalid register seed value at address ${address}: ${value} (allowed: 0-65535)`);
            }
            target.set(address, value);
        });
    }

    private isInRange(address: number, quantity: number): boolean {
        return address + quantity <= this.addressSpace;
    }

    private getBit(store: Map<number, boolean>, address: number): boolean {
        return store.get(address) ?? false;
    }

    private getRegister(store: Map<number, number>, address: number): number {
        return store.get(address) ?? 0;
    }

    private readBits(
        functionCode: number,
        dataField: readonly number[],
        store: Map<number, boolean>
    ): number[] {
        if (dataField.length !== 4) {
            return exceptionResponse(functionCode, MODBUS_EXCEPTION_ILLEGAL_DATA_VALUE);
        }
        const address = readUInt16(dataField, 0);
        const quantity = readUInt16(dataField, 2);
        if (quantity < 1 || quantity > MODBUS_MAX_READ_COILS_QUANTITY) {
            return exceptionResponse(functionCode, MODBUS_EXCEPTION_ILLEGAL_DATA_VALUE);
        }
        if (!this.isInRange(address, quantity)) {
            return exceptionResponse(functionCode, MODBUS_EXCEPTION_ILLEGAL_DATA_ADDRESS);
        }
        const values: boolean[] = [];
        for (let offset = 0; offset < quantity; ++offset) {
            values.push(this.getBit(store, address + offset));
        }
        const packed = packBits(values);
        return [functionCode, packed.length, ...packed];
    }

    private readRegisters(
        functionCode: number,
        dataField: readonly number[],
        store: Map<number, number>
    ): number[] {
        if (dataField.length !== 4) {
            return exceptionResponse(functionCode, MODBUS_EXCEPTION_ILLEGAL_DATA_VALUE);
        }
        const address = readUInt16(dataField, 0);
        const quantity = readUInt16(dataField, 2);
        if (quantity < 1 || quantity > MODBUS_MAX_READ_REGISTERS_QUANTITY) {
            return exceptionResponse(functionCode, MODBUS_EXCEPTION_ILLEGAL_DATA_VALUE);
        }
        if (!this.isInRange(address, quantity)) {
            return exceptionResponse(functionCode, MODBUS_EXCEPTION_ILLEGAL_DATA_ADDRESS);
        }
        const values: number[] = [];
        for (let offset = 0; offset < quantity; ++offset) {
            values.push(this.getRegister(store, address + offset));
        }
        const bytes = packRegisters(values);
        return [functionCode, bytes.length, ...bytes];
    }

    private writeSingleCoil(dataField: readonly number[]): number[] {
        if (dataField.length !== 4) {
            return exceptionResponse(FUNCTION_WRITE_SINGLE_COIL, MODBUS_EXCEPTION_ILLEGAL_DATA_VALUE);
        }
        const address = readUInt16(dataField, 0);
        const value = readUInt16(dataField, 2);
        if (value !== COIL_ON && value !== COIL_OFF) {
            return exceptionResponse(FUNCTION_WRITE_SINGLE_COIL, MODBUS_EXCEPTION_ILLEGAL_DATA_VALUE);
        }
        if (!this.isInRange(address, 1)) {
            return exceptionResponse(FUNCTION_WRITE_SINGLE_COIL, MODBUS_EXCEPTION_ILLEGAL_DATA_ADDRESS);
        }
        this.coils.set(address, value === COIL_ON);
        return [FUNCTION_WRITE_SINGLE_COIL, ...dataField];
    }

    private writeSingleRegister(dataField: readonly number[]): number[] {
        if (dataField.length !== 4) {
            return exceptionResponse(FUNCTION_WRITE_SINGLE_REGISTER, MODBUS_EXCEPTION_ILLEGAL_DATA_VALUE);
        }
        const address = readUInt16(dataField, 0);
        const value = readUInt16(dataField, 2);
        if (!this.isInRange(address, 1)) {
            return exceptionResponse(FUNCTION_WRITE_SINGLE_REGISTER, MODBUS_EXCEPTION_ILLEGAL_DATA_ADDRESS);
        }
        this.holdingRegisters.set(address, value);
        return [FUNCTION_WRITE_SINGLE_REGISTER, ...dataField];
    }

    private writeMultipleCoils(dataField: readonly number[]): number[] {
        if (dataField.length < 5) {
            return exceptionResponse(FUNCTION_WRITE_MULTIPLE_COILS, MODBUS_EXCEPTION_ILLEGAL_DATA_VALUE);
        }
        const address = readUInt16(dataField, 0);
        const quantity = readUInt16(dataField, 2);
        const byteCount = dataField[4];
        if (quantity < 1 || quantity > MODBUS_MAX_WRITE_COILS_QUANTITY) {
            return exceptionResponse(FUNCTION_WRITE_MULTIPLE_COILS, MODBUS_EXCEPTION_ILLEGAL_DATA_VALUE);
        }
        if (byteCount !== Math.ceil(quantity / 8) || dataField.length !== 5 + byteCount) {
            return exceptionResponse(FUNCTION_WRITE_MULTIPLE_COILS, MODBUS_EXCEPTION_ILLEGAL_DATA_VALUE);
        }
        if (!this.isInRange(address, quantity)) {
            return exceptionResponse(FUNCTION_WRITE_MULTIPLE_COILS, MODBUS_EXCEPTION_ILLEGAL_DATA_ADDRESS);
        }
        for (let offset = 0; offset < quantity; ++offset) {
            const byte = dataField[5 + (offset >> 3)];
            this.coils.set(address + offset, !!(byte & (1 << (offset & 7))));
        }
        return [FUNCTION_WRITE_MULTIPLE_COILS, ...dataField.slice(0, 4)];
    }

    private writeMultipleRegisters(dataField: readonly number[]): number[] {
        if (dataField.length < 5) {
            return exceptionResponse(FUNCTION_WRITE_MULTIPLE_REGISTERS, MODBUS_EXCEPTION_ILLEGAL_DATA_VALUE);
        }
        const address = readUInt16(dataField, 0);
        const quantity = readUInt16(dataField, 2);
        const byteCount = dataField[4];
        if (quantity < 1 || quantity > MODBUS_MAX_WRITE_REGISTERS_QUANTITY) {
            return exceptionResponse(FUNCTION_WRITE_MULTIPLE_REGISTERS, MODBUS_EXCEPTION_ILLEGAL_DATA_VALUE);
        }
        if (byteCount !== quantity * 2 || dataField.length !== 5 + byteCount) {
            return exceptionResponse(FUNCTION_WRITE_MULTIPLE_REGISTERS, MODBUS_EXCEPTION_ILLEGAL_DATA_VALUE);
        }
        if (!this.isInRange(address, quantity)) {
            return exceptionResponse(FUNCTION_WRITE_MULTIPLE_REGISTERS, MODBUS_EXCEPTION_ILLEGAL_DATA_ADDRESS);
        }
        for (let offset = 0; offset < quantity; ++offset) {
            const position = 5 + offset * 2;
            this.holdingRegisters.set(address + offset, readUInt16(dataField, position));
        }
        return [FUNCTION_WRITE_MULTIPLE_REGISTERS, ...dataField.slice(0, 4)];
    }
}

/**
 * A simulated Modbus bus with addressed slaves. Requests to unknown addresses
 * or non-write broadcasts produce no response, matching a real serial bus.
 */
export class SimulatedModbusNetwork {
    private readonly slavesByAddress = new Map<number, SimulatedSlave>();

    constructor(slaves: readonly SimulatedSlave[] = []) {
        slaves.forEach((slave) => {
            if (this.slavesByAddress.has(slave.address)) {
                throw new Error(`Duplicate simulated slave address: ${slave.address}`);
            }
            this.slavesByAddress.set(slave.address, slave);
        });
    }

    get slaves(): readonly SimulatedSlave[] {
        return [...this.slavesByAddress.values()];
    }

    getSlave(address: number): SimulatedSlave | undefined {
        return this.slavesByAddress.get(address);
    }

    handleRequest(requestPdu: readonly number[]): number[] | undefined {
        if (requestPdu.length < 2 || !requestPdu.every(isValidByte)) {
            return undefined;
        }
        const address = requestPdu[0];
        const functionCode = requestPdu[1];
        const dataField = requestPdu.slice(2);
        if (address === MODBUS_BROADCAST_ADDRESS) {
            if (isBroadcastFunctionCode(functionCode)) {
                this.slavesByAddress.forEach((slave) => {
                    slave.handleRequest(functionCode, dataField);
                });
            }
            return undefined;
        }
        const slave = this.slavesByAddress.get(address);
        if (!slave) {
            return undefined;
        }
        return [address, ...slave.handleRequest(functionCode, dataField)];
    }
}


export const createDefaultSimulatedNetwork = (): SimulatedModbusNetwork => new SimulatedModbusNetwork([
    new SimulatedSlave(1, {
        name: 'Energy meter',
        // Float32 values 10.0 and 100.0, plus 20 and 2000 as Uint16/Int16.
        holdingRegisters: [0x4120, 0x0000, 0x42c8, 0x0000, 0x0014, 0x07d0, 0xffff, 0x0001, 0x0064, 0x00c8],
        inputRegisters: [2301, 501, 0, 1234, 0x41f0, 0x0000],
        coils: [true, false, true, true, false, false, false, true],
        discreteInputs: [false, true, false, true]
    }),
    new SimulatedSlave(2, {
        name: 'Pump controller',
        holdingRegisters: [0x0003, 0x0001, 0x03e8, 0x0017],
        inputRegisters: [1500, 2, 456],
        coils: [false, false, true, false, false, false, false, false],
        discreteInputs: [true, true, false, false]
    }),
    new SimulatedSlave(3, {
        name: 'Valve actuator',
        holdingRegisters: [0x0025, 0x0000, 0x000a],
        inputRegisters: [37, 0],
        coils: [false, true, false, false],
        discreteInputs: [false]
    }),
    new SimulatedSlave(4, {
        name: 'Temperature sensor',
        holdingRegisters: [0x0001],
        inputRegisters: [0x4220, 0x0000],
        coils: [false],
        discreteInputs: [false]
    })
]);

