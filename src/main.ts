/// <reference types="w3c-web-serial" />

import {ModeStrategy, ReportType} from "./mode/mode-strategy";
import {addAddressWatch, clearPendingWatches, clearSniffingTable, Dom, downloadAllSniffedEntries, downloadSettingsFile, getDecodeOptions, getInputChecked, insertFrameRow, type ConnectionFormData} from "./dom";
import {Frame} from "./frame";
import {RtuModeStrategy} from "./mode/rtu-mode-strategy";
import {AsciiModeStrategy} from "./mode/ascii-mode-strategy";
import {buildSendFrame} from "./send-frame";
import {parseConnectionSource, resolveSerialLineOptions, type ConnectionSource, type SerialLineOptions} from "./serial-line-options";
import {createSettings, MAX_SETTINGS_FILE_BYTES, parseSettingsJson} from "./settings";
import {createDefaultSimulatedNetwork} from "./simulated-network";
import {createSimulatedConnection} from "./simulation-connection";

const serial: Serial | undefined = navigator.serial;
if (!serial) {
    Dom.reportError('No Web Serial API support in this browser. Use simulation mode, or a current desktop version of Edge, Chrome or Opera for real serial ports.');
}

Dom.clearSnifferButton.addEventListener('click', () => clearSniffingTable());
Dom.downloadSnifferButton.addEventListener('click', () => downloadAllSniffedEntries());
Dom.setupFunctionCodeSelect();
Dom.setupWatchForm();
Dom.setupDecodeFormatCheckboxes();
Dom.setupSimulationInfo(createDefaultSimulatedNetwork().slaves);

const watchForm = Dom.watchForm;
if (watchForm) {
    watchForm.submit = (formData) => {
        Dom.clearError();
        Dom.clearSuccess();
        try {
            addAddressWatch({
                label: formData.label,
                slaveAddress: formData.slaveAddress,
                address: formData.address,
                format: formData.format,
            });
            watchForm.setFormData({label: '', slaveAddress: '', address: ''});
        } catch (e: any) {
            Dom.reportError(e?.message || String(e));
        }
    };
}

const getModeReport = (bytes: number[], type: ReportType): void =>
    insertFrameRow(new Frame(bytes, type, getDecodeOptions()));

interface ConnectionSession {
    send(bytes: number[]): Promise<void>;
    disconnect(): Promise<void>;
    readonly closed: Promise<void>;
    cleanup(): Promise<void>;
}

let send: ((bytes: number[]) => Promise<void>) | undefined = undefined;
let disconnect: (() => Promise<void>) | undefined = undefined;
let simulationSession = false;
let busy = false;

Dom.disconnectButton.addEventListener('click', () => {
    if (!disconnect) {
        return;
    }
    Dom.disconnectButton.disabled = true;
    Dom.disconnectButton.textContent = '⏳ Disconnecting…';
    void disconnect();
});

const closeSerialPort = async (port: SerialPort): Promise<void> => {
    try {
        await port.close();
    } catch (e: any) {
        if (e?.name !== 'InvalidStateError') {
            Dom.reportError(e?.message || String(e));
        }
    }
};

const openSerialConnection = async (serialOptions: SerialOptions, mode: ModeStrategy): Promise<ConnectionSession> => {
    const port: SerialPort = await serial!.requestPort();
    try {
        await port.open(serialOptions);
    } catch (e) {
        await closeSerialPort(port);
        throw e;
    }

    let closing = false;
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    let resolveClosed!: () => void;
    const closed = new Promise<void>((resolve) => {
        resolveClosed = resolve;
    });
    const readLoop = async (): Promise<void> => {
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
    };
    void readLoop()
        .catch((error) => {
            if (!closing) {
                Dom.reportError(error);
            }
        })
        .finally(() => resolveClosed());

    return {
        send: async (bytes: number[]) => {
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
        },
        disconnect: async () => {
            closing = true;
            try {
                await reader?.cancel();
            } catch {
                // The reader may already be released when the device disappears.
            }
        },
        closed,
        cleanup: async () => {
            await closeSerialPort(port);
        },
    };
};

const runSession = async (
    connectionLabel: string,
    open: () => Promise<ConnectionSession>,
    isSimulation: boolean
): Promise<void> => {
    Dom.clearError();
    clearPendingWatches();
    Dom.serialForm.setFieldsetDisabled(true);
    busy = true;
    try {
        const session = await open();
        send = session.send;
        disconnect = session.disconnect;
        simulationSession = isSimulation;
        Dom.setConnected(true);
        Dom.successText.setText(`✅ Connected: ${connectionLabel}`);
        try {
            await session.closed;
        } finally {
            send = undefined;
            disconnect = undefined;
            simulationSession = false;
            await session.cleanup();
        }
    } catch (e: any) {
        Dom.reportError(e?.message || String(e));
    } finally {
        send = undefined;
        disconnect = undefined;
        simulationSession = false;
        busy = false;
        clearPendingWatches();
        Dom.setConnected(false);
        Dom.serialForm.setFieldsetDisabled(false);
        Dom.clearSuccess();
    }
};

const connect = (formData: ConnectionFormData): void => {
    Dom.clearError();
    Dom.clearSuccess();
    let source: ConnectionSource;
    let resolved: SerialLineOptions;
    try {
        source = parseConnectionSource(formData.source);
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
    const lineLabel = `${modeName} · ${serialOptions.baudRate} baud · parity ${serialOptions.parity} · ${serialOptions.dataBits} data bits · ${serialOptions.stopBits} stop bits`;
    if (source === 'simulation') {
        const connection = createSimulatedConnection({
            mode,
            network: createDefaultSimulatedNetwork(),
            baudRate: serialOptions.baudRate,
            backgroundTraffic: getInputChecked('simulateTraffic'),
        });
        void runSession(`Simulated network · ${lineLabel}`, async () => connection, true);
        return;
    }
    if (!serial) {
        Dom.reportError('No Web Serial API support in this browser. Use simulation mode, or a current desktop version of Edge, Chrome or Opera.');
        return;
    }
    void runSession(lineLabel, () => openSerialConnection(serialOptions, mode), false);
};

Dom.serialForm.submit = connect;

const importSettings = async (file: File): Promise<void> => {
    Dom.clearError();
    Dom.clearSuccess();
    if (busy) {
        Dom.reportError('Wait until the connection attempt has finished before importing settings.');
        return;
    }
    if (file.size > MAX_SETTINGS_FILE_BYTES) {
        Dom.reportError(`Settings file is too large (maximum ${MAX_SETTINGS_FILE_BYTES} bytes).`);
        return;
    }
    let settings;
    try {
        settings = parseSettingsJson(await file.text());
    } catch (e: any) {
        Dom.reportError(e?.message || String(e));
        return;
    }
    Dom.applySettings(settings);
    connect(Dom.serialForm.getFormData());
};

Dom.importSettingsButton.addEventListener('click', () => {
    if (busy) {
        Dom.reportError('Wait until the connection attempt has finished before importing settings.');
        return;
    }
    Dom.settingsFileInput.click();
});

Dom.settingsFileInput.addEventListener('change', () => {
    const file = Dom.settingsFileInput.files?.[0];
    Dom.settingsFileInput.value = '';
    if (file) {
        void importSettings(file);
    }
});

Dom.exportSettingsButton.addEventListener('click', () => {
    Dom.clearError();
    Dom.clearSuccess();
    try {
        const settings = createSettings(Dom.getSettingsInput());
        downloadSettingsFile(settings);
        Dom.successText.setText(`✅ Settings exported at ${Frame.getDateTime()}`);
    } catch (e: any) {
        Dom.reportError(`Cannot export settings: ${e?.message || String(e)}`);
    }
});

Dom.sendForm.submit = async (formData) => {
    if (!send) {
        Dom.reportError('Connect to a serial port or start simulation before sending a frame.');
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
        Dom.successText.setText(simulationSession
            ? `✅ Frame sent to simulated network at ${Frame.getDateTime()}`
            : `✅ Frame sent at ${Frame.getDateTime()}`);
    } catch (e: any) {
        Dom.reportError(e?.message || String(e));
    } finally {
        if (!Dom.sendSection.hidden) {
            Dom.sendForm.setFieldsetDisabled(false);
        }
    }
};
