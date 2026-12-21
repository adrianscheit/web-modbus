/// <reference types="w3c-web-serial" />

import {ModeStrategy, ReportType} from "./mode/mode-strategy";
import {clearSniffingTable, Dom, downloadAllSniffedEntries, getDecodeOptions, insertFrameRow} from "./dom";
import {Frame} from "./frame";
import {RtuModeStrategy} from "./mode/rtu-mode-strategy";
import {AsciiModeStrategy} from "./mode/ascii-mode-strategy";
import {buildSendFrame} from "./send-frame";
import {resolveSerialLineOptions, type SerialLineOptions} from "./serial-line-options";

const serial: Serial | undefined = navigator.serial;
if (!serial) {
    Dom.reportError('No Web Serial API support in this browser. Use a current desktop version of Edge, Chrome or Opera.');
    Dom.serialForm.setFieldsetDisabled(true);
}

Dom.clearSnifferButton.addEventListener('click', () => clearSniffingTable());
Dom.downloadSnifferButton.addEventListener('click', () => downloadAllSniffedEntries());
Dom.setupFunctionCodeSelect();

const getModeReport = (bytes: number[], type: ReportType): void =>
    insertFrameRow(new Frame(bytes, type, getDecodeOptions()));

let send: ((bytes: number[]) => Promise<void>) | undefined = undefined;
let disconnect: (() => Promise<void>) | undefined = undefined;

Dom.disconnectButton.addEventListener('click', () => {
    if (!disconnect) {
        return;
    }
    Dom.disconnectButton.disabled = true;
    Dom.disconnectButton.textContent = '⏳ Disconnecting…';
    void disconnect();
});

const start = async (serialOptions: SerialOptions, mode: ModeStrategy, connectionLabel: string) => {
    Dom.clearError();
    Dom.serialForm.setFieldsetDisabled(true);
    let serialPort: SerialPort | undefined;
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    try {
        const port: SerialPort = await serial!.requestPort();
        serialPort = port;
        await port.open(serialOptions);

        let closing = false;
        send = async (bytes: number[]) => {
            const rawFrame = mode.send(bytes);
            if (!port.writable) {
                throw new Error('Serial port is not writable.');
            }
            const writer = port.writable.getWriter();
            try {
                await writer.write(rawFrame);
            } finally {
                writer.releaseLock();
            }
        };
        disconnect = async () => {
            closing = true;
            try {
                await reader?.cancel();
            } catch {
                // The reader may already be released when the device disappears.
            }
        };

        Dom.setConnected(true);
        Dom.successText.setText(`✅ Connected: ${connectionLabel}`);

        while (port.readable && !closing) {
            reader = port.readable.getReader();
            try {
                while (true) {
                    const {value, done} = await reader.read();
                    if (done) {
                        break;
                    }
                    mode.receive(value);
                }
            } catch (error) {
                if (!closing) {
                    Dom.reportError(error);
                }
            } finally {
                reader.releaseLock();
                reader = undefined;
            }
        }
    } catch (e: any) {
        Dom.reportError(e?.message || String(e));
    } finally {
        send = undefined;
        disconnect = undefined;
        if (serialPort) {
            try {
                await serialPort.close();
            } catch (e: any) {
                if (e?.name !== 'InvalidStateError') {
                    Dom.reportError(e?.message || String(e));
                }
            }
        }
        Dom.setConnected(false);
        Dom.serialForm.setFieldsetDisabled(false);
        Dom.clearSuccess();
    }
};

Dom.serialForm.submit = (formData) => {
    Dom.clearError();
    Dom.clearSuccess();
    let resolved: SerialLineOptions;
    try {
        resolved = resolveSerialLineOptions(formData);
    } catch (e: any) {
        Dom.reportError(e?.message || String(e));
        return;
    }
    const modeName = resolved.mode;
    const serialOptions: SerialOptions = {
        baudRate: resolved.baudRate,
        parity: resolved.parity,
        stopBits: resolved.stopBits,
        dataBits: resolved.dataBits,
    };
    let mode: ModeStrategy;
    try {
        mode = modeName === 'ASCII'
            ? new AsciiModeStrategy(getModeReport)
            : new RtuModeStrategy(getModeReport, resolved.baudRate);
    } catch (e: any) {
        Dom.reportError(e?.message || String(e));
        return;
    }
    const connectionLabel = `${modeName} · ${serialOptions.baudRate} baud · parity ${serialOptions.parity} · ${serialOptions.dataBits} data bits · ${serialOptions.stopBits} stop bits`;
    void start(serialOptions, mode, connectionLabel);
};

Dom.sendForm.submit = async (formData) => {
    if (!send) {
        Dom.reportError('Connect to a serial port before sending a frame.');
        return;
    }
    let frameBytes: number[];
    try {
        const customFunctionCode = formData.customFunctionCode.trim();
        const functionCode = formData.functionCodeChoice === 'custom'
            ? (customFunctionCode === '' ? Number.NaN : Number(customFunctionCode))
            : Number(formData.functionCodeChoice);
        frameBytes = buildSendFrame({
            slaveAddress: Number(formData.slaveAddress),
            functionCode,
            hexData: formData.hexData,
        });
    } catch (e: any) {
        Dom.reportError(e?.message || String(e));
        return;
    }
    Dom.clearError();
    Dom.clearSuccess();
    Dom.sendForm.setFieldsetDisabled(true);
    try {
        await send(frameBytes);
        insertFrameRow(new Frame([...frameBytes], 'send', getDecodeOptions()));
        Dom.successText.setText(`✅ Frame sent at ${Frame.getDateTime()}`);
    } catch (e: any) {
        Dom.reportError(e?.message || String(e));
    } finally {
        if (!Dom.sendSection.hidden) {
            Dom.sendForm.setFieldsetDisabled(false);
        }
    }
};
