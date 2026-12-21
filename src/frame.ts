import {Converters} from "./converters";
import type {DecodeOptions} from "./data-field-strategy";
import {FunctionCodes} from "./function-codes";
import type {StrategyResult} from "./function-codes";
import type {FrameType} from "./mode/mode-strategy";

export class Frame {
    readonly rawBytes: number[];
    readonly rawHex: string;
    readonly slaveAddress?: number;
    readonly functionCode?: number;
    readonly dataField: number[];
    readonly hexData: string;
    readonly masterRequest?: StrategyResult;
    readonly slaveResponse?: StrategyResult;
    readonly type: FrameType;

    constructor(data: number[], type: FrameType, decodeOptions: DecodeOptions = {}) {
        this.rawBytes = [...data];
        this.rawHex = Converters.bytesAsHex(this.rawBytes);
        if (type === 'error' || data.length < 2) {
            this.type = 'error';
            this.dataField = [];
            this.hexData = '';
            this.masterRequest = undefined;
            this.slaveResponse = undefined;
            return;
        }
        this.type = type;
        this.slaveAddress = data[0];
        this.functionCode = data[1];
        this.dataField = data.slice(2);
        this.hexData = Converters.bytesAsHex(this.dataField);
        this.masterRequest = FunctionCodes.newMasterRequest(this.functionCode, this.dataField, decodeOptions);
        this.slaveResponse = FunctionCodes.newSlaveResponse(this.functionCode, this.dataField, decodeOptions);
    }

    static getDateTime(): string {
        const now = new Date();
        const pad = (value: number, length = 2): string => value.toString().padStart(length, '0');
        return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ` +
            `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}.${pad(now.getMilliseconds(), 3)}`;
    }

    static getSafeDateTime(): string {
        return Frame.getDateTime().replaceAll(':', '-');
    }

    getDataLength(): number {
        return this.type === 'error' ? this.rawBytes.length : this.dataField.length;
    }

    hasUnknownFunctionCodeStrategy(): boolean {
        return !this.masterRequest && !this.slaveResponse;
    }

    hasValidDataFormat(): boolean {
        return !!this.masterRequest?.object || !!this.slaveResponse?.object;
    }

    getDataStatus(): 'valid' | 'invalid' | 'unknown' {
        if (this.type === 'error') {
            return 'invalid';
        }
        if (this.hasUnknownFunctionCodeStrategy()) {
            return 'unknown';
        }
        return this.hasValidDataFormat() ? 'valid' : 'invalid';
    }

    getDataAsText(): string {
        if (this.type === 'error') {
            return `Invalid frame: 0x${this.rawHex}`;
        }
        if (this.hasUnknownFunctionCodeStrategy()) {
            return `No strategy to format data field. Raw data field is: 0x${this.hexData}`;
        }
        if (!this.hasValidDataFormat()) {
            const parts: string[] = [];
            if (this.masterRequest?.error) {
                parts.push(`masterRequestError=${this.masterRequest.error}`);
            }
            if (this.slaveResponse?.error) {
                parts.push(`slaveResponseError=${this.slaveResponse.error}`);
            }
            parts.push(`raw data: 0x${this.hexData}`);
            return `This frame format does not fit any known strategy:\n${parts.join('; ')}`;
        }
        const parts: string[] = [];
        if (this.masterRequest?.object) {
            parts.push(`masterRequest=${JSON.stringify(this.masterRequest.object)}`);
        }
        if (this.slaveResponse?.object) {
            parts.push(`slaveResponse=${JSON.stringify(this.slaveResponse.object)}`);
        }
        return `Valid frame:\n${parts.join('; ')}`;
    }
}
