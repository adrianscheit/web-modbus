import {escapeCsvCell, SnifferLog} from "../src/sniffer-log";

describe('escapeCsvCell', () => {
    test('quotes values and doubles embedded quotes', () => {
        expect(escapeCsvCell('hello')).toBe('"hello"');
        expect(escapeCsvCell('a,b\\n"c"')).toBe('"a,b\n""c"""');
    });
});

describe('SnifferLog', () => {
    test('serializes rows under a CSV header with proper quoting', () => {
        const log = new SnifferLog();
        log.addRow(['first', 'a,b', 'say "hi"']);
        log.addRow(['second']);

        expect(log.toCsv('"H1","H2"')).toBe(
            '"H1","H2"\r\n' +
            '"second"\r\n' +
            '"first","a,b","say ""hi"""'
        );
    });

    test('bounds retained rows to the configured maximum', () => {
        const log = new SnifferLog(2);
        log.addRow(['one']);
        log.addRow(['two']);
        log.addRow(['three']);

        expect(log.length).toBe(2);
        expect(log.toCsv('H')).toBe('H\r\n"three"\r\n"two"');
    });

    test('clears retained rows', () => {
        const log = new SnifferLog();
        log.addRow(['one']);
        log.clear();

        expect(log.length).toBe(0);
        expect(log.toCsv('H')).toBe('H');
    });

    test('rejects invalid maximum sizes', () => {
        expect(() => new SnifferLog(0)).toThrow(/Invalid maxEntries/);
        expect(() => new SnifferLog(-1)).toThrow(/Invalid maxEntries/);
        expect(() => new SnifferLog(1.5)).toThrow(/Invalid maxEntries/);
    });
});
