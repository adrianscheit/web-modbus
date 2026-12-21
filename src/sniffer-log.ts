export const escapeCsvCell = (text: string): string => `"${text.replaceAll('"', '""')}"`;

export class SnifferLog {
    private readonly entries: string[] = [];

    constructor(private readonly maxEntries: number = 1000) {
        if (!Number.isInteger(maxEntries) || maxEntries <= 0) {
            throw new Error(`Invalid maxEntries: ${maxEntries}`);
        }
    }

    addRow(cells: readonly string[]): void {
        this.entries.unshift(cells.map(escapeCsvCell).join(','));
        if (this.entries.length > this.maxEntries) {
            this.entries.pop();
        }
    }

    toCsv(header: string): string {
        return [header, ...this.entries].join('\r\n');
    }

    clear(): void {
        this.entries.length = 0;
    }

    get length(): number {
        return this.entries.length;
    }
}
