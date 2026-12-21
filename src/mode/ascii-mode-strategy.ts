import {Converters} from "../converters";
import {ModeStrategy, ReportType} from "./mode-strategy";
import {
    MODBUS_ASCII_CR,
    MODBUS_ASCII_LF,
    MODBUS_ASCII_MAX_PAYLOAD_BYTES,
    MODBUS_ASCII_MIN_PAYLOAD_BYTES,
    MODBUS_ASCII_START
} from "../modbus-limits";

const asciiHexNibble = (char: number): number | undefined => {
    if (char >= 0x30 && char <= 0x39) {
        return char - 0x30;
    }
    if (char >= 0x41 && char <= 0x46) {
        return char - 0x41 + 10;
    }
    if (char >= 0x61 && char <= 0x66) {
        return char - 0x61 + 10;
    }
    return undefined;
};

export class AsciiModeStrategy implements ModeStrategy {
    // Payload + LRC = max 255 bytes; one extra byte allows reporting an
    // oversized payload without letting the buffer grow beyond protocol size.
    private static readonly maxBufferedBytes = MODBUS_ASCII_MAX_PAYLOAD_BYTES + 2;
    private frameBytes: number[] = [];
    private currentLrc: number = 0x00;
    private inFrame = false;
    private pendingNibble?: number;
    private frameInvalid = false;
    private expectLf = false;

    constructor(readonly report: (bytes: number[], type: ReportType) => void) {
    }

    receive(data: Uint8Array): void {
        data.forEach((char) => this.processChar(char));
    }

    send(bytes: number[]): Uint8Array {
        let lrc = 0;
        bytes.forEach((byte) => {
            if (!Number.isInteger(byte) || byte < 0 || byte > 0xff) {
                throw new Error(`Invalid byte for Modbus ASCII frame: ${byte}`);
            }
            lrc += byte;
        });
        const line = `:${Converters.bytesAsHex(bytes)}${Converters.byteToHex(-lrc & 0xff)}\r\n`;
        return Converters.textAsUInt8Array(line);
    }

    private processChar(char: number): void {
        if (this.expectLf) {
            this.expectLf = false;
            if (char === MODBUS_ASCII_LF) {
                return;
            }
        }
        if (char === MODBUS_ASCII_START) {
            this.restartFrame();
            return;
        }
        if (!this.inFrame) {
            this.processOutsideFrame(char);
            return;
        }
        if (char === MODBUS_ASCII_CR) {
            this.completeFrame();
            return;
        }
        if (char === MODBUS_ASCII_LF) {
            this.frameInvalid = true;
            return;
        }
        const nibble = asciiHexNibble(char);
        if (nibble === undefined) {
            this.frameInvalid = true;
        } else {
            this.pushNibble(nibble);
        }
    }

    private processOutsideFrame(char: number): void {
        if (char === MODBUS_ASCII_CR || char === MODBUS_ASCII_LF) {
            this.reportAndClearGarbage();
            return;
        }
        const nibble = asciiHexNibble(char);
        if (nibble !== undefined) {
            this.pushNibble(nibble);
        }
    }

    private pushNibble(nibble: number): void {
        if (this.pendingNibble === undefined) {
            this.pendingNibble = nibble;
            return;
        }
        const byte = (this.pendingNibble << 4) | nibble;
        this.pendingNibble = undefined;
        if (this.frameBytes.length >= AsciiModeStrategy.maxBufferedBytes) {
            this.frameInvalid = true;
            return;
        }
        this.frameBytes.push(byte);
        this.currentLrc += byte;
    }

    private completeFrame(): void {
        const wellFormed = !this.frameInvalid &&
            this.pendingNibble === undefined &&
            this.frameBytes.length > 0;
        const payload = wellFormed ? this.frameBytes.slice(0, -1) : this.frameBytes;
        const valid = wellFormed &&
            (this.currentLrc & 0xff) === 0 &&
            payload.length >= MODBUS_ASCII_MIN_PAYLOAD_BYTES &&
            payload.length <= MODBUS_ASCII_MAX_PAYLOAD_BYTES;
        this.clearFrameState();
        this.expectLf = true;
        this.report(payload, valid ? ReportType.valid : ReportType.errored);
    }

    private restartFrame(): void {
        const garbage = this.frameBytes;
        this.clearFrameState();
        this.inFrame = true;
        if (garbage.length) {
            this.report(garbage, ReportType.errored);
        }
    }

    private reportAndClearGarbage(): void {
        const garbage = this.frameBytes;
        this.clearFrameState();
        if (garbage.length) {
            this.report(garbage, ReportType.errored);
        }
    }

    private clearFrameState(): void {
        this.frameBytes = [];
        this.currentLrc = 0x00;
        this.pendingNibble = undefined;
        this.frameInvalid = false;
        this.inFrame = false;
    }
}
