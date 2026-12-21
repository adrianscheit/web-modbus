import {escapeCsvCell, SnifferLog} from "../src/sniffer-log";

describe('sniffer-log', () => {
    describe('escapeCsvCell', () => {
        test('quotes plain values', () => {
            expect(escapeCsvCell('hello')).toBe('"hello"');
        });

        test('doubles embedded double quotes', () => {
            expect(escapeCsvCell('a,b "c"')).toBe('"a,b ""c"""');
        });
    });

    describe('SnifferLog', () => {
        describe('CSV rows', () => {
            test('returns only the header when empty', () => {
                expect(new SnifferLog().toCsv('"H1","H2"')).toBe('"H1","H2"');
            });

            test('orders newest rows first under the header', () => {
                const log = new SnifferLog();
                log.addRow(['first']);
                log.addRow(['second']);

                expect(log.toCsv('H')).toBe('H\r\n"second"\r\n"first"');
            });

            test('quotes commas and quotes inside cells', () => {
                const log = new SnifferLog();
                log.addRow(['a,b', 'say "hi"']);

                expect(log.toCsv('H')).toBe('H\r\n"a,b","say ""hi"""');
            });
        });

        describe('retention', () => {
            test('keeps only the configured number of rows', () => {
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
        });

        describe('validation', () => {
            test('rejects zero maxEntries', () => {
                expect(() => new SnifferLog(0)).toThrow(/Invalid maxEntries/);
            });

            test('rejects negative maxEntries', () => {
                expect(() => new SnifferLog(-1)).toThrow(/Invalid maxEntries/);
            });

            test('rejects non-integer maxEntries', () => {
                expect(() => new SnifferLog(1.5)).toThrow(/Invalid maxEntries/);
            });
        });
    });
});
