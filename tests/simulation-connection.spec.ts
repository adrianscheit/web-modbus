import {createDefaultSimulatedNetwork, SimulatedModbusNetwork} from "../src/simulated-network";
import {createSimulatedConnection, simulatedResponseDelayMs} from "../src/simulation-connection";
import type {ModeStrategy} from "../src/mode/mode-strategy";

const createTrackingMode = () => {
    const calls = {
        received: [] as Uint8Array[],
        sent: [] as number[][]
    };
    const mode: ModeStrategy = {
        receive: (data: Uint8Array) => {
            calls.received.push(data);
        },
        send: (bytes: number[]) => {
            calls.sent.push([...bytes]);
            return new Uint8Array(bytes);
        },
        report: () => {
        }
    };
    return {mode, calls};
};

describe('simulatedResponseDelayMs', () => {
    test('applies a minimum turnaround delay', () => {
        expect(simulatedResponseDelayMs(9600, 1)).toBe(5);
    });

    test('computes transmission time at slow baud rates', () => {
        expect(simulatedResponseDelayMs(300, 10)).toBe(367);
    });

    test('rejects invalid baud rates', () => {
        expect(() => simulatedResponseDelayMs(0, 10)).toThrow('Invalid baud rate: 0');
        expect(() => simulatedResponseDelayMs(Number.NaN, 10)).toThrow(/Invalid baud rate/);
    });
});

describe('createSimulatedConnection', () => {
    afterEach(() => {
        jest.clearAllTimers();
        jest.useRealTimers();
    });

    test('delivers a framed slave response after the simulated delay', async () => {
        jest.useFakeTimers();
        const {mode, calls} = createTrackingMode();
        const connection = createSimulatedConnection({
            mode,
            network: createDefaultSimulatedNetwork(),
            baudRate: 9600
        });
        const expectedResponse = [1, 0x03, 8, 0x41, 0x20, 0x00, 0x00, 0x42, 0xc8, 0x00, 0x00];

        await connection.send([1, 0x03, 0x00, 0x00, 0x00, 0x04]);

        expect(calls.sent).toEqual([expectedResponse]);
        expect(calls.received).toEqual([]);

        jest.advanceTimersByTime(simulatedResponseDelayMs(9600, expectedResponse.length) - 1);
        expect(calls.received).toEqual([]);

        jest.advanceTimersByTime(1);
        expect(calls.received).toEqual([new Uint8Array(expectedResponse)]);
    });

    test('does not schedule a response for unknown slaves or broadcasts', async () => {
        jest.useFakeTimers();
        const {mode, calls} = createTrackingMode();
        const connection = createSimulatedConnection({
            mode,
            network: createDefaultSimulatedNetwork(),
            baudRate: 9600
        });

        await connection.send([9, 0x03, 0x00, 0x00, 0x00, 0x01]);
        await connection.send([0, 0x06, 0x00, 0x01, 0x12, 0x34]);

        jest.advanceTimersByTime(10_000);

        expect(calls.sent).toEqual([]);
        expect(calls.received).toEqual([]);
    });

    test('does not generate background traffic unless requested', () => {
        jest.useFakeTimers();
        const {mode, calls} = createTrackingMode();
        createSimulatedConnection({
            mode,
            network: createDefaultSimulatedNetwork(),
            baudRate: 9600
        });

        jest.advanceTimersByTime(10_000);

        expect(calls.sent).toEqual([]);
        expect(calls.received).toEqual([]);
    });

    test('generates background master traffic and cycles through requests', () => {
        jest.useFakeTimers();
        const {mode, calls} = createTrackingMode();
        createSimulatedConnection({
            mode,
            network: createDefaultSimulatedNetwork(),
            baudRate: 9600,
            backgroundTraffic: true
        });
        const firstRequest = [1, 0x03, 0x00, 0x00, 0x00, 0x04];
        const pollStepMs = 1300;

        for (let i = 0; i < 6; ++i) {
            jest.advanceTimersByTime(pollStepMs);
        }

        expect(calls.received).toHaveLength(12);
        expect(calls.sent).toHaveLength(12);
        expect(calls.sent[0]).toEqual(firstRequest);
        expect(calls.received[0]).toEqual(new Uint8Array(firstRequest));

        jest.advanceTimersByTime(pollStepMs);

        const sentRequests = calls.sent.filter((_, index) => index % 2 === 0);
        expect(sentRequests).toHaveLength(7);
        expect(sentRequests[6]).toEqual(firstRequest);
    });

    test('emits background requests even when no slave responds', () => {
        jest.useFakeTimers();
        const {mode, calls} = createTrackingMode();
        createSimulatedConnection({
            mode,
            network: new SimulatedModbusNetwork(),
            baudRate: 9600,
            backgroundTraffic: true
        });
        const firstRequest = [1, 0x03, 0x00, 0x00, 0x00, 0x04];

        jest.advanceTimersByTime(1300);

        expect(calls.sent).toEqual([firstRequest]);
        expect(calls.received).toEqual([new Uint8Array(firstRequest)]);
    });

    test('disconnect cancels pending responses and resolves closed', async () => {
        jest.useFakeTimers();
        const {mode, calls} = createTrackingMode();
        const connection = createSimulatedConnection({
            mode,
            network: createDefaultSimulatedNetwork(),
            baudRate: 9600
        });

        await connection.send([1, 0x03, 0x00, 0x00, 0x00, 0x04]);
        const closed = connection.closed;
        await connection.disconnect();

        await expect(closed).resolves.toBeUndefined();

        jest.advanceTimersByTime(10_000);
        expect(calls.received).toEqual([]);
    });

    test('disconnect stops background traffic', async () => {
        jest.useFakeTimers();
        const {mode, calls} = createTrackingMode();
        const connection = createSimulatedConnection({
            mode,
            network: createDefaultSimulatedNetwork(),
            baudRate: 9600,
            backgroundTraffic: true
        });

        jest.advanceTimersByTime(1300);
        const receivedBeforeDisconnect = calls.received.length;
        expect(receivedBeforeDisconnect).toBe(2);

        await connection.disconnect();
        await expect(connection.closed).resolves.toBeUndefined();
        jest.advanceTimersByTime(10_000);

        expect(calls.received).toHaveLength(receivedBeforeDisconnect);
    });

    test('cleanup cancels pending timers', async () => {
        jest.useFakeTimers();
        const {mode, calls} = createTrackingMode();
        const connection = createSimulatedConnection({
            mode,
            network: createDefaultSimulatedNetwork(),
            baudRate: 9600
        });

        await connection.send([1, 0x03, 0x00, 0x00, 0x00, 0x04]);
        await connection.cleanup();
        jest.advanceTimersByTime(10_000);

        expect(calls.received).toEqual([]);
    });
});
