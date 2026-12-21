import {
    createDefaultSimulatedNetwork,
    SIMULATED_DEFAULT_ADDRESS_SPACE,
    SimulatedModbusNetwork,
    SimulatedSlave,
    type SimulatedSlaveOptions
} from "../src/simulated-network";

const uint16 = (value: number): number[] => [(value >> 8) & 0xff, value & 0xff];

const readRequest = (slave: SimulatedSlave, functionCode: number, address: number, quantity: number): number[] =>
    slave.handleRequest(functionCode, [...uint16(address), ...uint16(quantity)]);

const createSlave = (options: SimulatedSlaveOptions = {}): SimulatedSlave => new SimulatedSlave(1, options);

describe('SimulatedSlave', () => {
    describe('constructor', () => {
        test('uses sensible defaults', () => {
            const slave = new SimulatedSlave(1);

            expect(slave.address).toBe(1);
            expect(slave.name).toBe('Slave 1');
            expect(slave.addressSpace).toBe(SIMULATED_DEFAULT_ADDRESS_SPACE);
        });

        test('accepts the maximum slave address', () => {
            expect(new SimulatedSlave(247).address).toBe(247);
        });

        test.each([0, 248, 1.5, Number.NaN])('rejects invalid slave address %p', (address) => {
            expect(() => new SimulatedSlave(address)).toThrow(/Invalid slave address/);
        });

        test.each([0, 65537, 1.5, Number.NaN])('rejects invalid address space %p', (addressSpace) => {
            expect(() => new SimulatedSlave(1, {addressSpace})).toThrow(/Invalid address space/);
        });

        test('rejects a bit seed longer than the address space', () => {
            expect(() => new SimulatedSlave(1, {addressSpace: 2, coils: [false, false, false]}))
                .toThrow(/Bit seed length 3 exceeds address space 2/);
        });

        test('rejects a register seed longer than the address space', () => {
            expect(() => new SimulatedSlave(1, {addressSpace: 2, holdingRegisters: [1, 2, 3]}))
                .toThrow(/Register seed length 3 exceeds address space 2/);
        });

        test.each([-1, 65536, 1.5, Number.NaN])('rejects an invalid register seed value %p', (value) => {
            expect(() => new SimulatedSlave(1, {holdingRegisters: [value]}))
                .toThrow(/Invalid register seed value/);
        });
    });

    describe('read coils and discrete inputs', () => {
        test('packs coils LSB-first into bytes', () => {
            const slave = createSlave({coils: [true, false, true, true, false, false, false, true]});

            expect(readRequest(slave, 0x01, 0, 8)).toEqual([0x01, 1, 0x8d]);
        });

        test('packs multiple bytes and pads the final byte with zeros', () => {
            const slave = createSlave({coils: [true, false, false, false, false, false, false, false, true]});

            expect(readRequest(slave, 0x01, 0, 10)).toEqual([0x01, 2, 0x01, 0x01]);
        });

        test('reads discrete inputs from their own store', () => {
            const slave = createSlave({coils: [true], discreteInputs: [false, true]});

            expect(readRequest(slave, 0x02, 0, 2)).toEqual([0x02, 1, 0x02]);
        });

        test('reads unwritten bits as false', () => {
            const slave = createSlave();

            expect(readRequest(slave, 0x01, 20, 4)).toEqual([0x01, 1, 0x00]);
        });

        test('rejects a malformed read request with illegal data value', () => {
            expect(createSlave().handleRequest(0x01, [0, 0, 0])).toEqual([0x81, 0x03]);
        });

        test('rejects a quantity below one and above the protocol limit', () => {
            const slave = createSlave();

            expect(readRequest(slave, 0x01, 0, 0)).toEqual([0x81, 0x03]);
            expect(readRequest(slave, 0x01, 0, 2001)).toEqual([0x81, 0x03]);
        });

        test('rejects an address range outside the address space', () => {
            const slave = new SimulatedSlave(1, {addressSpace: 8});

            expect(readRequest(slave, 0x01, 6, 3)).toEqual([0x81, 0x02]);
        });
    });

    describe('read registers', () => {
        test('reads holding registers big-endian', () => {
            const slave = createSlave({holdingRegisters: [0x4120, 0x0000, 0x42c8, 0x0000]});

            expect(readRequest(slave, 0x03, 0, 4)).toEqual([
                0x03, 8, 0x41, 0x20, 0x00, 0x00, 0x42, 0xc8, 0x00, 0x00
            ]);
        });

        test('reads input registers from their own store', () => {
            const slave = createSlave({holdingRegisters: [1], inputRegisters: [0x0014]});

            expect(readRequest(slave, 0x04, 0, 1)).toEqual([0x04, 2, 0x00, 0x14]);
        });

        test('reads unwritten registers as zero', () => {
            expect(readRequest(createSlave(), 0x03, 10, 2)).toEqual([0x03, 4, 0x00, 0x00, 0x00, 0x00]);
        });

        test('rejects a malformed read request with illegal data value', () => {
            expect(createSlave().handleRequest(0x03, [0, 0, 0])).toEqual([0x83, 0x03]);
        });

        test('rejects a quantity below one and above the protocol limit', () => {
            const slave = createSlave();

            expect(readRequest(slave, 0x03, 0, 0)).toEqual([0x83, 0x03]);
            expect(readRequest(slave, 0x03, 0, 126)).toEqual([0x83, 0x03]);
        });

        test('rejects an address range outside the address space', () => {
            const slave = new SimulatedSlave(1, {addressSpace: 4});

            expect(readRequest(slave, 0x03, 3, 2)).toEqual([0x83, 0x02]);
        });
    });

    describe('write single coil', () => {
        test('writes true and echoes the request', () => {
            const slave = createSlave({addressSpace: 8});

            expect(slave.handleRequest(0x05, [...uint16(2), 0xff, 0x00]))
                .toEqual([0x05, 0x00, 0x02, 0xff, 0x00]);
            expect(readRequest(slave, 0x01, 2, 1)).toEqual([0x01, 1, 0x01]);
        });

        test('writes false and echoes the request', () => {
            const slave = createSlave({addressSpace: 8, coils: [true]});

            expect(slave.handleRequest(0x05, [...uint16(0), 0x00, 0x00]))
                .toEqual([0x05, 0x00, 0x00, 0x00, 0x00]);
            expect(readRequest(slave, 0x01, 0, 1)).toEqual([0x01, 1, 0x00]);
        });

        test('rejects an invalid coil value', () => {
            expect(createSlave().handleRequest(0x05, [...uint16(0), 0x12, 0x34]))
                .toEqual([0x85, 0x03]);
        });

        test('rejects a malformed request', () => {
            expect(createSlave().handleRequest(0x05, [0, 0, 0xff])).toEqual([0x85, 0x03]);
        });

        test('rejects an out-of-range address', () => {
            const slave = new SimulatedSlave(1, {addressSpace: 8});

            expect(slave.handleRequest(0x05, [...uint16(8), 0xff, 0x00])).toEqual([0x85, 0x02]);
        });
    });

    describe('write single register', () => {
        test('writes a holding register and echoes the request', () => {
            const slave = createSlave({addressSpace: 8});

            expect(slave.handleRequest(0x06, [...uint16(2), 0x12, 0x34]))
                .toEqual([0x06, 0x00, 0x02, 0x12, 0x34]);
            expect(readRequest(slave, 0x03, 2, 1)).toEqual([0x03, 2, 0x12, 0x34]);
        });

        test('rejects a malformed request', () => {
            expect(createSlave().handleRequest(0x06, [0, 0, 0x12])).toEqual([0x86, 0x03]);
        });

        test('rejects an out-of-range address', () => {
            const slave = new SimulatedSlave(1, {addressSpace: 8});

            expect(slave.handleRequest(0x06, [...uint16(8), 0x12, 0x34])).toEqual([0x86, 0x02]);
        });
    });

    describe('write multiple coils', () => {
        test('writes unpacked coils and returns the address and quantity echo', () => {
            const slave = createSlave({addressSpace: 16});
            // Ten coils: 0xCD = bits 0,2,3,6,7 and 0x01 = bit 8.
            const dataField = [...uint16(2), ...uint16(10), 2, 0xcd, 0x01];

            expect(slave.handleRequest(0x0f, dataField)).toEqual([0x0f, 0x00, 0x02, 0x00, 0x0a]);
            expect(readRequest(slave, 0x01, 2, 10)).toEqual([0x01, 2, 0xcd, 0x01]);
        });

        test('ignores padding bits beyond the requested quantity', () => {
            const slave = createSlave({addressSpace: 8});

            expect(slave.handleRequest(0x0f, [...uint16(0), ...uint16(1), 1, 0xff]))
                .toEqual([0x0f, 0x00, 0x00, 0x00, 0x01]);
            expect(readRequest(slave, 0x01, 0, 2)).toEqual([0x01, 1, 0x01]);
        });

        test('rejects a malformed request', () => {
            expect(createSlave().handleRequest(0x0f, [0, 0, 0, 1])).toEqual([0x8f, 0x03]);
        });

        test('rejects a quantity below one and above the protocol limit', () => {
            const slave = createSlave();

            expect(slave.handleRequest(0x0f, [...uint16(0), ...uint16(0), 1, 0x01]))
                .toEqual([0x8f, 0x03]);
            expect(slave.handleRequest(0x0f, [...uint16(0), ...uint16(1969), 247, ...new Array(247).fill(0)]))
                .toEqual([0x8f, 0x03]);
        });

        test('rejects a byte count that does not match the quantity', () => {
            const slave = createSlave();

            expect(slave.handleRequest(0x0f, [...uint16(0), ...uint16(8), 2, 0x01, 0x02]))
                .toEqual([0x8f, 0x03]);
        });

        test('rejects a data field length that does not match the byte count', () => {
            expect(createSlave().handleRequest(0x0f, [...uint16(0), ...uint16(8), 1]))
                .toEqual([0x8f, 0x03]);
        });

        test('rejects an out-of-range address', () => {
            const slave = new SimulatedSlave(1, {addressSpace: 8});

            expect(slave.handleRequest(0x0f, [...uint16(6), ...uint16(3), 1, 0x01]))
                .toEqual([0x8f, 0x02]);
        });
    });

    describe('write multiple registers', () => {
        test('writes holding registers and returns the address and quantity echo', () => {
            const slave = createSlave({addressSpace: 8});
            const dataField = [
                ...uint16(1), ...uint16(2), 4,
                0x12, 0x34, 0x56, 0x78
            ];

            expect(slave.handleRequest(0x10, dataField)).toEqual([0x10, 0x00, 0x01, 0x00, 0x02]);
            expect(readRequest(slave, 0x03, 1, 2)).toEqual([0x03, 4, 0x12, 0x34, 0x56, 0x78]);
        });

        test('rejects a malformed request', () => {
            expect(createSlave().handleRequest(0x10, [0, 0, 0, 1])).toEqual([0x90, 0x03]);
        });

        test('rejects a quantity below one and above the protocol limit', () => {
            const slave = createSlave();

            expect(slave.handleRequest(0x10, [...uint16(0), ...uint16(0), 2, 0x00, 0x01]))
                .toEqual([0x90, 0x03]);
            expect(slave.handleRequest(0x10, [...uint16(0), ...uint16(124), 248, ...new Array(248).fill(0)]))
                .toEqual([0x90, 0x03]);
        });

        test('rejects a byte count that does not match the quantity', () => {
            expect(createSlave().handleRequest(0x10, [...uint16(0), ...uint16(2), 3, 0, 0, 0]))
                .toEqual([0x90, 0x03]);
        });

        test('rejects a data field length that does not match the byte count', () => {
            expect(createSlave().handleRequest(0x10, [...uint16(0), ...uint16(2), 4, 0, 0, 0]))
                .toEqual([0x90, 0x03]);
        });

        test('rejects an out-of-range address', () => {
            const slave = new SimulatedSlave(1, {addressSpace: 8});

            expect(slave.handleRequest(0x10, [...uint16(7), ...uint16(2), 4, 0, 1, 0, 2]))
                .toEqual([0x90, 0x02]);
        });
    });

    describe('unsupported function codes', () => {
        test('returns an illegal function exception', () => {
            expect(createSlave().handleRequest(0x42, [])).toEqual([0xc2, 0x01]);
        });
    });
});

describe('SimulatedModbusNetwork', () => {
    const slave1 = () => new SimulatedSlave(1, {holdingRegisters: [1, 2], coils: [false]});
    const slave2 = () => new SimulatedSlave(2, {holdingRegisters: [3, 4], coils: [false]});
    const createNetwork = (): SimulatedModbusNetwork => new SimulatedModbusNetwork([slave1(), slave2()]);

    test('exposes its slaves and looks them up by address', () => {
        const network = createNetwork();

        expect(network.slaves.map((slave) => slave.address)).toEqual([1, 2]);
        expect(network.getSlave(1)?.address).toBe(1);
        expect(network.getSlave(9)).toBeUndefined();
    });

    test('supports an empty network', () => {
        const network = new SimulatedModbusNetwork();

        expect(network.slaves).toEqual([]);
        expect(network.handleRequest([1, 0x03, 0, 0, 0, 1])).toBeUndefined();
    });

    test('rejects duplicate slave addresses', () => {
        expect(() => new SimulatedModbusNetwork([new SimulatedSlave(1), new SimulatedSlave(1)]))
            .toThrow(/Duplicate simulated slave address/);
    });

    test('returns address-prefixed responses for an existing slave', () => {
        const network = createNetwork();

        expect(network.handleRequest([1, 0x03, 0, 0, 0, 1])).toEqual([1, 0x03, 2, 0, 1]);
    });

    test('does not respond for an unknown slave', () => {
        expect(createNetwork().handleRequest([9, 0x03, 0, 0, 0, 1])).toBeUndefined();
    });

    test('ignores malformed requests and invalid bytes', () => {
        const network = createNetwork();

        expect(network.handleRequest([])).toBeUndefined();
        expect(network.handleRequest([1])).toBeUndefined();
        expect(network.handleRequest([1, 0x03, 0, 0x100, 0, 1])).toBeUndefined();
    });

    test('applies broadcast writes to every slave without responding', () => {
        const network = createNetwork();

        expect(network.handleRequest([0, 0x06, 0, 1, 0x12, 0x34])).toBeUndefined();
        expect(network.handleRequest([1, 0x03, 0, 1, 0, 1])).toEqual([1, 0x03, 2, 0x12, 0x34]);
        expect(network.handleRequest([2, 0x03, 0, 1, 0, 1])).toEqual([2, 0x03, 2, 0x12, 0x34]);
    });

    test('applies broadcast single coil writes to every slave', () => {
        const network = createNetwork();

        expect(network.handleRequest([0, 0x05, 0, 0, 0xff, 0x00])).toBeUndefined();
        expect(network.handleRequest([1, 0x01, 0, 0, 0, 1])).toEqual([1, 0x01, 1, 0x01]);
        expect(network.handleRequest([2, 0x01, 0, 0, 0, 1])).toEqual([2, 0x01, 1, 0x01]);
    });

    test('applies broadcast multiple coil writes to every slave', () => {
        const network = createNetwork();

        expect(network.handleRequest([0, 0x0f, 0, 1, 0, 1, 1, 0x01])).toBeUndefined();
        expect(network.handleRequest([1, 0x01, 0, 1, 0, 1])).toEqual([1, 0x01, 1, 0x01]);
        expect(network.handleRequest([2, 0x01, 0, 1, 0, 1])).toEqual([2, 0x01, 1, 0x01]);
    });

    test('applies broadcast multiple register writes to every slave', () => {
        const network = createNetwork();

        expect(network.handleRequest([0, 0x10, 0, 1, 0, 1, 2, 0x00, 0x2a])).toBeUndefined();
        expect(network.handleRequest([1, 0x03, 0, 1, 0, 1])).toEqual([1, 0x03, 2, 0x00, 0x2a]);
        expect(network.handleRequest([2, 0x03, 0, 1, 0, 1])).toEqual([2, 0x03, 2, 0x00, 0x2a]);
    });

    test('ignores broadcast read requests', () => {
        const network = createNetwork();

        expect(network.handleRequest([0, 0x03, 0, 0, 0, 1])).toBeUndefined();
        expect(network.handleRequest([1, 0x03, 0, 0, 0, 1])).toEqual([1, 0x03, 2, 0, 1]);
    });
});

describe('createDefaultSimulatedNetwork', () => {
    test('creates the documented demo slaves', () => {
        const network = createDefaultSimulatedNetwork();

        expect(network.slaves.map((slave) => [slave.address, slave.name])).toEqual([
            [1, 'Energy meter'],
            [2, 'Pump controller'],
            [3, 'Valve actuator'],
            [4, 'Temperature sensor']
        ]);
    });

    test('returns Float32 register seeds from the energy meter', () => {
        const network = createDefaultSimulatedNetwork();

        expect(network.handleRequest([1, 0x03, 0, 0, 0, 4])).toEqual([
            1, 0x03, 8, 0x41, 0x20, 0x00, 0x00, 0x42, 0xc8, 0x00, 0x00
        ]);
    });

    test('returns coil seeds from the pump controller', () => {
        const network = createDefaultSimulatedNetwork();

        expect(network.handleRequest([2, 0x01, 0, 0, 0, 8])).toEqual([2, 0x01, 1, 0x04]);
    });

    test('returns Float32 input register seeds from the temperature sensor', () => {
        const network = createDefaultSimulatedNetwork();

        expect(network.handleRequest([4, 0x04, 0, 0, 0, 2])).toEqual([4, 0x04, 4, 0x42, 0x20, 0x00, 0x00]);
    });
});
