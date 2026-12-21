import {ModeStrategy, ReportType} from "./mode-strategy";
import {
    MODBUS_RTU_MAX_ADU_BYTES,
    MODBUS_RTU_MIN_ADU_BYTES,
    modbusRtuT35Ms
} from "../modbus-limits";

class RtuCrc {
    crc: number = 0xFFFF;

    addByte(byte: number): void {
        this.crc ^= byte;
        for (let i = 0; i < 8; ++i) {
            const xor = this.crc & 1;
            this.crc >>= 1;
            if (xor) {
                this.crc ^= 0xA001;
            }
        }
    }

    get isValid(): boolean {
        return this.crc === 0;
    }
}

class RtuCandidate {
    readonly byte: number;
    private readonly crc = new RtuCrc();

    constructor(byte: number) {
        this.byte = byte;
    }

    addByte(byte: number): boolean {
        this.crc.addByte(byte);
        return this.crc.isValid;
    }
}

export class RtuModeStrategy implements ModeStrategy {
    private history: RtuCandidate[] = [];
    private erroredPrefix: number[] = [];
    private timeoutHandler?: ReturnType<typeof setTimeout>;
    private readonly timeoutMs: number;

    constructor(readonly report: (bytes: number[], type: ReportType) => void, baudRate: number) {
        if (!Number.isFinite(baudRate) || baudRate <= 0) {
            throw new Error(`Invalid baud rate: ${baudRate}`);
        }
        this.timeoutMs = modbusRtuT35Ms(baudRate);
    }

    receive(data: Uint8Array): void {
        if (!data.length) {
            return;
        }
        this.clearTimeoutHandler();
        data.forEach((byte) => {
            // A byte older than a full maximum-size ADU can never start a valid frame anymore.
            if (this.history.length >= MODBUS_RTU_MAX_ADU_BYTES) {
                this.erroredPrefix.push(this.history.shift()!.byte);
                this.flushErroredPrefix();
            }
            this.history.push(new RtuCandidate(byte));
            for (let i = 0; i < this.history.length; ++i) {
                const frameLength = this.history.length - i;
                if (this.history[i].addByte(byte) &&
                    frameLength >= MODBUS_RTU_MIN_ADU_BYTES &&
                    frameLength <= MODBUS_RTU_MAX_ADU_BYTES) {
                    const bytes = this.history.map((it) => it.byte);
                    const errored = [...this.erroredPrefix, ...bytes.slice(0, i)];
                    const payload = bytes.slice(i, -2);
                    this.clearFrame();
                    if (errored.length) {
                        this.report(errored, ReportType.errored);
                    }
                    this.report(payload, ReportType.valid);
                    break;
                }
            }
        });
        if (this.history.length || this.erroredPrefix.length) {
            this.timeoutHandler = setTimeout(() => this.resetFrame(), this.timeoutMs);
        }
    }

    send(bytes: number[]): Uint8Array {
        bytes.forEach((byte) => {
            if (!Number.isInteger(byte) || byte < 0 || byte > 0xff) {
                throw new Error(`Invalid byte for Modbus RTU frame: ${byte}`);
            }
        });
        const rtuCrc = new RtuCrc();
        bytes.forEach((byte) => rtuCrc.addByte(byte));
        const crc = rtuCrc.crc;
        return new Uint8Array([...bytes, crc & 0xff, (crc >> 8) & 0xff]);
    }

    private flushErroredPrefix(): void {
        if (this.erroredPrefix.length >= MODBUS_RTU_MAX_ADU_BYTES) {
            const bytes = this.erroredPrefix;
            this.erroredPrefix = [];
            this.report(bytes, ReportType.errored);
        }
    }

    private clearFrame(): void {
        this.history = [];
        this.erroredPrefix = [];
    }

    private clearTimeoutHandler(): void {
        if (this.timeoutHandler !== undefined) {
            clearTimeout(this.timeoutHandler);
            this.timeoutHandler = undefined;
        }
    }

    private resetFrame(): void {
        this.timeoutHandler = undefined;
        const bytes = [...this.erroredPrefix, ...this.history.map((it) => it.byte)];
        this.clearFrame();
        if (bytes.length) {
            this.report(bytes, ReportType.errored);
        }
    }
}
