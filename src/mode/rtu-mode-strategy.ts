import {ModeStrategy, ReportType} from "./mode-startegy";
import {
    MODBUS_RTU_MAX_ADU_BYTES,
    MODBUS_RTU_MIN_ADU_BYTES,
    modbusRtuT35Ms
} from "../modbus-limits";

class RtuCrc {
    crc: number = 0xFFFF;

    updateCrc(byte: number): boolean {
        this.crc ^= byte;
        for (let i = 0; i < 8; ++i) {
            const xor = this.crc & 1;
            this.crc >>= 1;
            if (xor) {
                this.crc ^= 0xA001;
            }
        }
        return this.crc === 0;
    }
}

class RtuCurrentByte extends RtuCrc {
    constructor(public readonly byte: number) {
        super();
    }
}

export class RtuModeStrategy implements ModeStrategy {
    protected history: RtuCurrentByte[] = [];
    protected erroredPrefix: number[] = [];
    protected timeoutHandler?: any;
    protected timeoutMs: number;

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
        if (this.timeoutHandler) {
            clearTimeout(this.timeoutHandler);
        }
        this.timeoutHandler = setTimeout(() => this.resetFrame(), this.timeoutMs);
        data.forEach((byte) => {
            // A byte older than a full maximum-size ADU can never start a valid frame anymore.
            if (this.history.length >= MODBUS_RTU_MAX_ADU_BYTES) {
                this.erroredPrefix.push(this.history.shift()!.byte);
                this.flushErroredPrefix();
            }
            this.history.push(new RtuCurrentByte(byte));
            for (let i = 0; i < this.history.length; ++i) {
                const frameLength = this.history.length - i;
                if (this.history[i].updateCrc(byte) &&
                    frameLength >= MODBUS_RTU_MIN_ADU_BYTES &&
                    frameLength <= MODBUS_RTU_MAX_ADU_BYTES) {
                    const bytes = this.history.map((it) => it.byte);
                    const errored = [...this.erroredPrefix, ...bytes.slice(0, i)];
                    if (errored.length) {
                        this.report(errored, ReportType.errored);
                    }
                    this.report(bytes.slice(i, -2), ReportType.valid);
                    this.clearFrame();
                    clearTimeout(this.timeoutHandler!);
                    this.timeoutHandler = undefined;
                    break;
                }
            }
        });
    }

    send(bytes: number[]): Uint8Array {
        bytes.forEach((byte) => {
            if (!Number.isInteger(byte) || byte < 0 || byte > 0xff) {
                throw new Error(`Invalid byte for Modbus RTU frame: ${byte}`);
            }
        });
        const rtuCrc = new RtuCrc();
        bytes.forEach((byte) => rtuCrc.updateCrc(byte));
        const crc = rtuCrc.crc;
        return new Uint8Array([...bytes, crc & 0xff, (crc >> 8) & 0xff]);
    }

    private flushErroredPrefix(): void {
        if (this.erroredPrefix.length >= MODBUS_RTU_MAX_ADU_BYTES) {
            this.report(this.erroredPrefix, ReportType.errored);
            this.erroredPrefix = [];
        }
    }

    private clearFrame(): void {
        this.history = [];
        this.erroredPrefix = [];
    }

    private resetFrame(): void {
        this.timeoutHandler = undefined;
        const bytes = [...this.erroredPrefix, ...this.history.map((it) => it.byte)];
        if (bytes.length) {
            this.report(bytes, ReportType.errored);
        }
        this.clearFrame();
    }
}
