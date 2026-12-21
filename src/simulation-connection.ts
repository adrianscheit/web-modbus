import type {ModeStrategy} from "./mode/mode-strategy";
import type {SimulatedModbusNetwork} from "./simulated-network";

const SIMULATED_CHARACTER_BITS = 11;
const SIMULATED_MIN_RESPONSE_DELAY_MS = 5;
const SIMULATED_BACKGROUND_POLL_INTERVAL_MS = 1200;

// A small scripted master that keeps the simulated bus looking alive.
const backgroundMasterRequests: readonly (readonly number[])[] = [
    [1, 0x03, 0x00, 0x00, 0x00, 0x04], // Energy meter: Float32 values
    [1, 0x04, 0x00, 0x00, 0x00, 0x02], // Energy meter: input registers
    [2, 0x01, 0x00, 0x00, 0x00, 0x08], // Pump controller: coils
    [2, 0x03, 0x00, 0x00, 0x00, 0x02], // Pump controller: holding registers
    [3, 0x04, 0x00, 0x00, 0x00, 0x02], // Valve actuator: input registers
    [4, 0x04, 0x00, 0x00, 0x00, 0x02]  // Temperature sensor: Float32 value
];

export interface SimulatedConnection {
    send(bytes: number[]): Promise<void>;
    disconnect(): Promise<void>;
    readonly closed: Promise<void>;
    cleanup(): Promise<void>;
}

export interface SimulatedConnectionOptions {
    readonly mode: ModeStrategy;
    readonly network: SimulatedModbusNetwork;
    readonly baudRate: number;
    readonly backgroundTraffic?: boolean;
}

/** Approximate wire time of a simulated response plus a small slave turnaround delay. */
export const simulatedResponseDelayMs = (baudRate: number, wireByteLength: number): number => {
    if (!Number.isFinite(baudRate) || baudRate <= 0) {
        throw new Error(`Invalid baud rate: ${baudRate}`);
    }
    const transmissionMs = Math.ceil(wireByteLength * SIMULATED_CHARACTER_BITS * 1000 / baudRate);
    return Math.max(SIMULATED_MIN_RESPONSE_DELAY_MS, transmissionMs);
};

/**
 * Creates a connection-like session backed by a simulated Modbus network.
 * Responses are framed through the selected ModeStrategy (so CRC/LRC are real)
 * and fed back into the same receive path as serial data.
 */
export const createSimulatedConnection = (options: SimulatedConnectionOptions): SimulatedConnection => {
    const {mode, network, baudRate, backgroundTraffic = false} = options;
    let closing = false;
    let resolveClosed!: () => void;
    const closed = new Promise<void>((resolve) => {
        resolveClosed = resolve;
    });
    const timers = new Set<ReturnType<typeof setTimeout>>();

    const schedule = (delayMs: number, action: () => void): void => {
        const timer = setTimeout(() => {
            timers.delete(timer);
            if (!closing) {
                action();
            }
        }, delayMs);
        timers.add(timer);
    };

    const clearTimers = (): void => {
        timers.forEach((timer) => clearTimeout(timer));
        timers.clear();
    };

    const transmitResponse = (responsePdu: number[]): void => {
        const wireFrame = mode.send(responsePdu);
        const delayMs = simulatedResponseDelayMs(baudRate, wireFrame.length);
        schedule(delayMs, () => mode.receive(wireFrame));
    };

    let pollIndex = 0;
    const pollNextRequest = (): void => {
        const requestPdu = backgroundMasterRequests[pollIndex];
        pollIndex = (pollIndex + 1) % backgroundMasterRequests.length;
        mode.receive(mode.send([...requestPdu]));
        const responsePdu = network.handleRequest(requestPdu);
        if (responsePdu) {
            transmitResponse(responsePdu);
        }
        scheduleNextPoll();
    };

    const scheduleNextPoll = (): void => {
        schedule(SIMULATED_BACKGROUND_POLL_INTERVAL_MS, pollNextRequest);
    };

    if (backgroundTraffic) {
        scheduleNextPoll();
    }

    return {
        send: async (bytes: number[]) => {
            const responsePdu = network.handleRequest(bytes);
            if (responsePdu) {
                transmitResponse(responsePdu);
            }
        },
        disconnect: async () => {
            closing = true;
            clearTimers();
            resolveClosed();
        },
        closed,
        cleanup: async () => {
            closing = true;
            clearTimers();
        }
    };
};
