import {Converters} from "./converters";
import {Frame} from "./frame";
import {FunctionCodes} from "./function-codes";

export class TableDataColumn {
    readonly td: HTMLElement = document.createElement('td');
    readonly csv: string;

    constructor(text: string, className: string = '') {
        this.td.appendChild(document.createTextNode(text));
        className.split(/\s+/).filter((it) => it.length > 0).forEach((it) => this.td.classList.add(it));
        this.csv = `"${`${text}`.replaceAll(/[\n\r,"]/gm, "")}"`;
    }
}

export class TableColumnButton extends TableDataColumn {
    constructor(label: string, click: () => void) {
        super('');
        const button = document.createElement('button');
        button.type = 'button';
        button.addEventListener('click', () => click());
        button.appendChild(document.createTextNode(label));
        this.td.appendChild(button);
    }
}

const maxTableRows = 1000;
const csvHeader = '"Timestamp","Slave address","Function","Data length","Data"';
const allSniffedEntries: string[] = [];
const snifferTable: HTMLElement = document.querySelector('tbody')!;
const insertSniffedRow = (columns: TableDataColumn[]): void => {
    const tr = document.createElement('tr');
    columns.forEach((it) => tr.appendChild(it.td));
    snifferTable.insertBefore(tr, snifferTable.firstChild);
    if (snifferTable.childElementCount > maxTableRows) {
        snifferTable.removeChild(snifferTable.lastChild!);
    }
    allSniffedEntries.unshift(columns.map((it) => it.csv).join(','));
};
export const insertFrameRow = (frame: Frame): void => insertSniffedRow(frame.getRow());

export const getInputChecked = (name: string): boolean => {
    const input: HTMLInputElement = document.querySelector(`input[type=checkbox][name=${name}]`)!;
    return input.checked;
};

export const clearSniffingTable = (): void => {
    snifferTable.replaceChildren();
    while (allSniffedEntries.length) {
        allSniffedEntries.pop();
    }
};
export const downloadAllSniffedEntries = (): void => {
    const csvString = [csvHeader, ...allSniffedEntries].join('\r\n');
    const a = window.document.createElement('a');
    a.setAttribute('href', 'data:text/csv;charset=utf-8,' + encodeURIComponent(csvString));
    a.setAttribute('download', `sniffed data ${Frame.getDateTime()}.csv`);
    a.click();
};

class DomForm<T> {
    submit?: (data: T) => void;
    private readonly fieldset: HTMLFieldSetElement;

    constructor(private readonly element: HTMLFormElement) {
        this.fieldset = element.querySelector('fieldset')!;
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

    setFormData(data: Partial<Record<keyof T, string | number>>): void {
        Array.from(this.element.elements).forEach((field) => {
            const input = field as HTMLInputElement;
            const value = (data as Record<string, string | number | undefined>)[input.name];
            if (value !== undefined) {
                input.value = String(value);
            }
        });
    }

    setFieldsetDisabled(disabled: boolean): void {
        this.fieldset.disabled = disabled;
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
    mode: 'ASCII' | 'RTU';
    baudRate: string;
    parity: ParityType;
}

export interface SendFormData {
    slaveAddress: string;
    functionCodeChoice: string;
    customFunctionCode: string;
    hexData: string;
}

export class Dom {
    static readonly successText = new DomText(document.querySelector('p.success')!);
    static readonly serialForm = new DomForm<ConnectionFormData>(document.querySelector('form[name=serial]')!);
    static readonly sendForm = new DomForm<SendFormData>(document.querySelector('form[name=send]')!);
    static readonly downloadSnifferButton = document.getElementById('downloadSnifferButton')!;
    static readonly clearSnifferButton = document.getElementById('clearSnifferButton')!;
    static readonly disconnectButton = document.getElementById('disconnectButton') as HTMLButtonElement;
    static readonly sendSection = document.getElementById('sendSection')!;
    static readonly snifferSection = document.getElementById('snifferSection')!;
    private static readonly errorText = new DomText(document.querySelector('p.error')!);
    private static readonly functionCodeSelect = document.querySelector('select[name=functionCodeChoice]') as HTMLSelectElement;
    private static readonly customFunctionCodeLabel = document.getElementById('customFunctionCodeLabel')!;
    private static readonly customFunctionCode = document.querySelector('input[name=customFunctionCode]') as HTMLInputElement;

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
        this.sendForm.setFieldsetDisabled(false);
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
