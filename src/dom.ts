import {AddressWatchMatcher, DEFAULT_WATCH_FORMAT, formatByteSize, parseAddressWatch, WATCH_FORMATS, type AddressWatch, type AddressWatchInput, type WatchMatch} from "./address-watch";
import {Converters} from "./converters";
import {DEFAULT_REGISTER_DECODE_TYPES, REGISTER_DATA_TYPES, type DecodeOptions} from "./data-field-strategy";
import {Frame} from "./frame";
import {FunctionCodes} from "./function-codes";
import {serializeSettings, type Settings, type SettingsInput} from "./settings";
import {SnifferLog} from "./sniffer-log";

export class TableDataColumn {
    readonly td: HTMLElement = document.createElement('td');
    readonly csv: string | undefined;

    constructor(text: string, className: string = '', includeInCsv = true) {
        this.td.appendChild(document.createTextNode(text));
        className.split(/\s+/).filter((it) => it.length > 0).forEach((it) => this.td.classList.add(it));
        this.csv = includeInCsv ? text : undefined;
    }
}

export class TableColumnButton extends TableDataColumn {
    constructor(label: string, click: () => void) {
        super('', '', false);
        const button = document.createElement('button');
        button.type = 'button';
        button.addEventListener('click', () => click());
        button.appendChild(document.createTextNode(label));
        this.td.appendChild(button);
    }
}

const maxTableRows = 1000;
const csvHeader = '"Timestamp","Type","Slave address","Function / label","Data length","Data"';
const snifferLog = new SnifferLog(maxTableRows);
const watchMatcher = new AddressWatchMatcher();
const snifferTable: HTMLElement = document.querySelector('tbody')!;
const insertSniffedRow = (columns: TableDataColumn[]): void => {
    const tr = document.createElement('tr');
    columns.forEach((it) => tr.appendChild(it.td));
    snifferTable.insertBefore(tr, snifferTable.firstChild);
    if (snifferTable.childElementCount > maxTableRows) {
        snifferTable.removeChild(snifferTable.lastChild!);
    }
    const csvCells = columns
        .map((it) => it.csv)
        .filter((it): it is string => it !== undefined);
    snifferLog.addRow(csvCells);
};
const insertWatchMatches = (matches: readonly WatchMatch[]): void => {
    matches.forEach((match) => {
        const addressHex = match.address.toString(16).toUpperCase().padStart(4, '0');
        insertSniffedRow([
            new TableDataColumn(Frame.getDateTime(), 'extracted'),
            new TableDataColumn('🎯 extracted', 'extracted'),
            new TableDataColumn(
                `${match.slaveAddress} = 0x${Converters.byteToHex(match.slaveAddress)}`,
                'extracted'
            ),
            new TableDataColumn(`watch: ${match.label}`, 'extracted'),
            new TableDataColumn(formatByteSize(match.format).toString(), 'extracted'),
            new TableDataColumn(`${match.format} @ ${match.address} (0x${addressHex}) = ${match.value}`, 'extracted data'),
            new TableDataColumn('', 'data', false),
        ]);
    });
};

export const insertFrameRow = (frame: Frame): void => {
    const type = frame.type;
    const typeLabel = type === 'send'
        ? '↑ sent'
        : type === 'error' ? '⚠ invalid' : '↓ received';
    const dataStatus = frame.getDataStatus();
    const dataClass = `${dataStatus === 'invalid' ? 'error' : type} data`;
    const columns = [
        new TableDataColumn(Frame.getDateTime(), type),
        new TableDataColumn(typeLabel, type),
        new TableDataColumn(
            frame.slaveAddress === undefined
                ? ''
                : `${frame.slaveAddress} = 0x${Converters.byteToHex(frame.slaveAddress)}`,
            type
        ),
        new TableDataColumn(
            frame.functionCode === undefined
                ? ''
                : FunctionCodes.getDescription(frame.functionCode),
            FunctionCodes.isError(frame.functionCode ?? 0) ? 'error' : type
        ),
        new TableDataColumn(frame.getDataLength().toString(), type),
        new TableDataColumn(frame.getDataAsText(), dataClass),
    ];
    if (type !== 'error' && frame.slaveAddress !== undefined) {
        columns.push(new TableColumnButton('📝 To send form', () =>
            Dom.fillSendForm(frame.slaveAddress!, frame.functionCode, frame.hexData)
        ));
    } else {
        columns.push(new TableDataColumn('', 'data', false));
    }
    insertSniffedRow(columns);
    insertWatchMatches(watchMatcher.processFrame(frame));
};

export const getInputChecked = (name: string): boolean => {
    const input = document.querySelector<HTMLInputElement>(`input[type=checkbox][name="${name}"]`);
    return input?.checked ?? false;
};

export const getDecodeOptions = (): DecodeOptions => ({
    registerDataTypes: new Set(REGISTER_DATA_TYPES.filter((name) => getInputChecked(name))),
});

export const clearSniffingTable = (): void => {
    snifferTable.replaceChildren();
    snifferLog.clear();
    watchMatcher.clearPending();
};
export const clearPendingWatches = (): void => {
    watchMatcher.clearPending();
};
export const addAddressWatch = (input: AddressWatchInput): void => {
    watchMatcher.add(parseAddressWatch(input));
    Dom.renderWatchList();
};
export const removeAddressWatch = (index: number): void => {
    watchMatcher.remove(index);
    Dom.renderWatchList();
};
export const getAddressWatches = (): readonly AddressWatch[] => watchMatcher.list;
export const setAddressWatches = (watches: readonly AddressWatch[]): void => {
    watchMatcher.clear();
    watches.forEach((watch) => watchMatcher.add(watch));
    watchMatcher.clearPending();
    Dom.renderWatchList();
};
export const downloadAllSniffedEntries = (): void => {
    const csvString = snifferLog.toCsv(csvHeader);
    const blob = new Blob([csvString], {type: 'text/csv;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.setAttribute('href', url);
    a.setAttribute('download', `sniffed data ${Frame.getSafeDateTime()}.csv`);
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
};
export const downloadSettingsFile = (settings: Settings): void => {
    const blob = new Blob([serializeSettings(settings)], {type: 'application/json;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.setAttribute('href', url);
    a.setAttribute('download', `web-modbus settings ${Frame.getSafeDateTime()}.json`);
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
};

class DomForm<T> {
    submit?: (data: T) => void;
    private readonly fieldset?: HTMLFieldSetElement;

    constructor(private readonly element: HTMLFormElement) {
        this.fieldset = element.querySelector('fieldset') ?? undefined;
        element.addEventListener('submit', (event) => {
            event.preventDefault();
            this.submit?.(this.getFormData());
        });
    }

    getFormData(): T {
        const data: Record<string, string> = {};
        Array.from(this.element.elements).forEach((field) => {
            const input = field as HTMLInputElement;
            if (input.name) {
                data[input.name] = input.value;
            }
        });
        return data as T;
    }

    setFormData(data: Partial<Record<keyof T, string | number | boolean>>): void {
        Array.from(this.element.elements).forEach((field) => {
            const input = field as HTMLInputElement;
            const value = (data as Record<string, string | number | boolean | undefined>)[input.name];
            if (value === undefined) {
                return;
            }
            if (input.type === 'checkbox') {
                input.checked = Boolean(value);
            } else {
                input.value = String(value);
            }
        });
    }

    setFieldsetDisabled(disabled: boolean): void {
        if (this.fieldset) {
            this.fieldset.disabled = disabled;
        }
    }
}

class DomText {
    private readonly text: Text;

    constructor(private readonly element: Element) {
        this.text = element.appendChild(document.createTextNode(''));
        this.setText('');
    }

    setText(text: string): void {
        this.text.nodeValue = text;
        this.element.toggleAttribute('hidden', text.length === 0);
    }
}

export interface ConnectionFormData {
    source: string;
    mode: 'ASCII' | 'RTU';
    baudRate: string;
    parity: ParityType;
    dataBits: string;
    stopBits: string;
}

export interface SimulatedDeviceInfo {
    readonly address: number;
    readonly name: string;
    readonly addressSpace: number;
}

export interface SendFormData {
    slaveAddress: string;
    functionCodeChoice: string;
    customFunctionCode: string;
    hexData: string;
}

export interface WatchFormData {
    label: string;
    slaveAddress: string;
    address: string;
    format: string;
}

export class Dom {
    static readonly successText = new DomText(document.querySelector('p.success')!);
    static readonly serialForm = new DomForm<ConnectionFormData>(document.querySelector('form[name=serial]')!);
    static readonly sendForm = new DomForm<SendFormData>(document.querySelector('form[name=send]')!);
    static readonly watchForm: DomForm<WatchFormData> | undefined = (() => {
        const form = document.querySelector<HTMLFormElement>('form[name=watch]');
        return form ? new DomForm<WatchFormData>(form) : undefined;
    })();
    static readonly downloadSnifferButton = document.getElementById('downloadSnifferButton')!;
    static readonly clearSnifferButton = document.getElementById('clearSnifferButton')!;
    static readonly importSettingsButton = document.getElementById('importSettingsButton') as HTMLButtonElement;
    static readonly exportSettingsButton = document.getElementById('exportSettingsButton') as HTMLButtonElement;
    static readonly settingsFileInput = document.getElementById('settingsFileInput') as HTMLInputElement;
    static readonly disconnectButton = document.getElementById('disconnectButton') as HTMLButtonElement;
    static readonly sendSection = document.getElementById('sendSection')!;
    static readonly snifferSection = document.getElementById('snifferSection')!;
    private static readonly errorText = new DomText(document.querySelector('p.error')!);
    private static readonly functionCodeSelect = document.querySelector('select[name=functionCodeChoice]') as HTMLSelectElement;
    private static readonly customFunctionCodeLabel = document.getElementById('customFunctionCodeLabel')!;
    private static readonly customFunctionCode = document.querySelector('input[name=customFunctionCode]') as HTMLInputElement;
    private static readonly sourceSelect = document.querySelector('select[name=source]') as HTMLSelectElement;
    private static readonly simulationInfo = document.getElementById('simulationInfo')!;
    private static readonly simulateTrafficRow = document.getElementById('simulateTrafficRow')!;
    private static readonly simulatedDevicesList = document.getElementById('simulatedDevices')!;
    private static readonly watchFormatSelect = document.querySelector<HTMLSelectElement>('select[name=format]');
    private static readonly decodeFormatOptions = document.getElementById('decodeFormatOptions');
    private static readonly watchList = document.getElementById('watchList');

    static reportError(error?: any): void {
        console.error(error);
        this.successText.setText('');
        this.errorText.setText(`❌ Error: ${error}`);
    }

    static clearError(): void {
        this.errorText.setText('');
    }

    static clearSuccess(): void {
        this.successText.setText('');
    }

    static setupFunctionCodeSelect(): void {
        this.functionCodeSelect.replaceChildren();
        [...FunctionCodes.descriptions.entries()]
            .sort((a, b) => a[0] - b[0])
            .forEach(([code, description]) => {
                const option = document.createElement('option');
                option.value = code.toString();
                option.appendChild(document.createTextNode(`0x${Converters.byteToHex(code)} — ${description}`));
                this.functionCodeSelect.appendChild(option);
            });
        const customOption = document.createElement('option');
        customOption.value = 'custom';
        customOption.appendChild(document.createTextNode('Other / custom function code…'));
        this.functionCodeSelect.appendChild(customOption);
        this.functionCodeSelect.value = '3';
        this.functionCodeSelect.addEventListener('change', () => this.syncFunctionCodeFields(true));
        this.syncFunctionCodeFields();
    }

    static setupWatchForm(): void {
        const formatSelect = this.watchFormatSelect;
        if (formatSelect) {
            formatSelect.replaceChildren();
            WATCH_FORMATS.forEach((format) => {
                const option = document.createElement('option');
                option.value = format;
                option.appendChild(document.createTextNode(format));
                formatSelect.appendChild(option);
            });
            formatSelect.value = DEFAULT_WATCH_FORMAT;
        }
        this.renderWatchList();
    }

    static setupDecodeFormatCheckboxes(): void {
        const container = this.decodeFormatOptions;
        if (!container) {
            return;
        }
        container.replaceChildren();
        const defaults = new Set(DEFAULT_REGISTER_DECODE_TYPES);
        REGISTER_DATA_TYPES.forEach((format) => {
            const label = document.createElement('label');
            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.name = format;
            checkbox.checked = defaults.has(format);
            label.appendChild(checkbox);
            label.appendChild(document.createTextNode(format));
            container.appendChild(label);
        });
    }

    static renderWatchList(): void {
        const watchList = this.watchList;
        if (!watchList) {
            return;
        }
        watchList.replaceChildren();
        watchMatcher.list.forEach((watch, index) => {
            const item = document.createElement('li');
            const description = document.createElement('span');
            const slaveText = watch.slaveAddress === undefined ? 'any' : watch.slaveAddress.toString();
            const addressHex = watch.address.toString(16).toUpperCase().padStart(4, '0');
            description.appendChild(document.createTextNode(
                `${watch.label} — slave ${slaveText}, address ${watch.address} (0x${addressHex}), ${watch.format}`
            ));
            const removeButton = document.createElement('button');
            removeButton.type = 'button';
            removeButton.appendChild(document.createTextNode('✕ Remove'));
            removeButton.addEventListener('click', () => removeAddressWatch(index));
            item.appendChild(description);
            item.appendChild(removeButton);
            watchList.appendChild(item);
        });
        watchList.hidden = watchMatcher.list.length === 0;
    }

    static setupSimulationInfo(devices: readonly SimulatedDeviceInfo[]): void {
        this.simulatedDevicesList.replaceChildren();
        devices.forEach((device) => {
            const item = document.createElement('li');
            item.appendChild(document.createTextNode(
                `Slave ${device.address} — ${device.name} (addresses 0-${device.addressSpace - 1}; unwritten values read as 0 / false)`
            ));
            this.simulatedDevicesList.appendChild(item);
        });
        this.sourceSelect.addEventListener('change', () => this.syncSourceFields());
        this.syncSourceFields();
    }

    private static syncSourceFields(): void {
        const isSimulation = this.sourceSelect.value === 'simulation';
        this.simulationInfo.hidden = !isSimulation;
        this.simulateTrafficRow.hidden = !isSimulation;
    }

    static fillSendForm(slaveAddress: number, functionCode: number | undefined, hexData: string): void {
        this.sendForm.setFormData({slaveAddress, hexData});
        if (functionCode === undefined) {
            return;
        }
        if (FunctionCodes.descriptions.has(functionCode)) {
            this.functionCodeSelect.value = functionCode.toString();
            this.customFunctionCode.value = '';
        } else {
            this.functionCodeSelect.value = 'custom';
            this.customFunctionCode.value = functionCode.toString();
        }
        this.syncFunctionCodeFields();
    }

    static setConnected(connected: boolean): void {
        this.sendSection.hidden = !connected;
        this.snifferSection.hidden = !connected;
        this.disconnectButton.hidden = !connected;
        this.disconnectButton.disabled = false;
        this.disconnectButton.textContent = '⏏️ Disconnect';
        this.importSettingsButton.hidden = connected;
        this.exportSettingsButton.hidden = !connected;
        this.sendForm.setFieldsetDisabled(false);
    }

    static getSettingsInput(): SettingsInput {
        return {
            connection: {
                ...this.serialForm.getFormData(),
                simulateTraffic: getInputChecked('simulateTraffic'),
            },
            send: this.sendForm.getFormData(),
            registerDataTypes: REGISTER_DATA_TYPES.filter((name) => getInputChecked(name)),
            watches: getAddressWatches(),
        };
    }

    static applySettings(settings: Settings): void {
        this.serialForm.setFormData({
            source: settings.connection.source,
            mode: settings.connection.mode,
            baudRate: settings.connection.baudRate,
            parity: settings.connection.parity,
            dataBits: settings.connection.dataBits,
            stopBits: settings.connection.stopBits,
        });
        const simulateTraffic = document.querySelector<HTMLInputElement>('input[type=checkbox][name="simulateTraffic"]');
        if (simulateTraffic) {
            simulateTraffic.checked = settings.connection.simulateTraffic;
        }
        this.syncSourceFields();
        this.sendForm.setFormData(settings.send);
        this.syncFunctionCodeFields();
        const decodeTypes = new Set<string>(settings.decode.registerDataTypes);
        REGISTER_DATA_TYPES.forEach((format) => {
            const checkbox = document.querySelector<HTMLInputElement>(`input[type=checkbox][name="${format}"]`);
            if (checkbox) {
                checkbox.checked = decodeTypes.has(format);
            }
        });
        setAddressWatches(settings.watches);
    }

    private static syncFunctionCodeFields(focus = false): void {
        const isCustom = this.functionCodeSelect.value === 'custom';
        this.customFunctionCodeLabel.hidden = !isCustom;
        this.customFunctionCode.required = isCustom;
        if (isCustom && focus) {
            this.customFunctionCode.focus();
        }
    }
}
