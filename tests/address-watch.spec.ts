import {
    AddressWatchMatcher,
    DEFAULT_WATCH_FORMAT,
    formatByteSize,
    formatRegisterSpan,
    parseAddressWatch,
    WATCH_FORMATS,
    type AddressWatch,
    type WatchFormat
} from "../src/address-watch";
import {Frame} from "../src/frame";

const makeWatch = (overrides: Partial<AddressWatch> = {}): AddressWatch => ({
    label: 'Watch',
    address: 10,
    format: 'Uint16',
    ...overrides,
});

describe('address-watch', () => {
    describe('formats', () => {
        test('lists all register formats plus Bool', () => {
            expect(WATCH_FORMATS).toEqual([
                'Uint8', 'Int8', 'Uint16', 'Int16', 'Uint32', 'Int32', 'Float32', 'Float64', 'Bool'
            ]);
        });

        test('defaults the watch format to Uint16', () => {
            expect(DEFAULT_WATCH_FORMAT).toBe('Uint16');
        });

        test('reports byte sizes and register spans', () => {
            expect(formatByteSize('Uint8')).toBe(1);
            expect(formatByteSize('Float64')).toBe(8);
            expect(formatByteSize('Bool')).toBe(1);
            expect(formatRegisterSpan('Int8')).toBe(1);
            expect(formatRegisterSpan('Float32')).toBe(2);
            expect(formatRegisterSpan('Float64')).toBe(4);
            expect(formatRegisterSpan('Bool')).toBe(1);
        });
    });

    describe('parseAddressWatch', () => {
        const input = {
            label: '  Temperature  ',
            slaveAddress: '1',
            address: '100',
            format: 'Float32',
        };

        test('parses a specific slave watch and trims the label', () => {
            expect(parseAddressWatch(input)).toEqual({
                label: 'Temperature',
                slaveAddress: 1,
                address: 100,
                format: 'Float32'
            });
        });

        test('treats empty slave address as any slave', () => {
            expect(parseAddressWatch({...input, slaveAddress: ''}).slaveAddress).toBeUndefined();
            expect(parseAddressWatch({...input, slaveAddress: '  '}).slaveAddress).toBeUndefined();
        });

        test('treats "any" case-insensitively as any slave', () => {
            expect(parseAddressWatch({...input, slaveAddress: 'Any'}).slaveAddress).toBeUndefined();
            expect(parseAddressWatch({...input, slaveAddress: 'ANY'}).slaveAddress).toBeUndefined();
        });

        test('accepts the address boundaries and Bool format', () => {
            expect(parseAddressWatch({label: 'a', slaveAddress: '0', address: '0', format: 'Bool'}))
                .toEqual({label: 'a', slaveAddress: 0, address: 0, format: 'Bool'});
            expect(parseAddressWatch({label: 'a', slaveAddress: '255', address: '65535', format: 'Int8'}))
                .toEqual({label: 'a', slaveAddress: 255, address: 65535, format: 'Int8'});
        });

        test('rejects an empty label', () => {
            expect(() => parseAddressWatch({...input, label: '   '})).toThrow(/label must not be empty/);
        });

        test('rejects a label that is too long', () => {
            expect(() => parseAddressWatch({...input, label: 'x'.repeat(81)})).toThrow(/label is too long/);
        });

        test('rejects non-numeric slave addresses', () => {
            expect(() => parseAddressWatch({...input, slaveAddress: 'abc'})).toThrow(/Slave address/);
            expect(() => parseAddressWatch({...input, slaveAddress: '-1'})).toThrow(/Slave address/);
            expect(() => parseAddressWatch({...input, slaveAddress: '1.5'})).toThrow(/Slave address/);
        });

        test('rejects out-of-range slave addresses', () => {
            expect(() => parseAddressWatch({...input, slaveAddress: '256'})).toThrow(/Slave address/);
            expect(() => parseAddressWatch({...input, slaveAddress: '99999999999999999999'}))
                .toThrow(/Slave address/);
        });

        test('rejects invalid data addresses', () => {
            expect(() => parseAddressWatch({...input, address: ''})).toThrow(/Data address/);
            expect(() => parseAddressWatch({...input, address: 'x'})).toThrow(/Data address/);
            expect(() => parseAddressWatch({...input, address: '-5'})).toThrow(/Data address/);
            expect(() => parseAddressWatch({...input, address: '65536'})).toThrow(/Data address/);
        });

        test('rejects unsupported formats', () => {
            expect(() => parseAddressWatch({...input, format: 'Double'})).toThrow(/Unsupported data format/);
        });
    });

    describe('AddressWatchMatcher management', () => {
        test('rejects invalid maxWatches values', () => {
            expect(() => new AddressWatchMatcher(0)).toThrow(/Invalid maxWatches/);
            expect(() => new AddressWatchMatcher(-1)).toThrow(/Invalid maxWatches/);
            expect(() => new AddressWatchMatcher(1.5)).toThrow(/Invalid maxWatches/);
        });

        test('adds watches with trimmed labels and exposes them', () => {
            const matcher = new AddressWatchMatcher();
            matcher.add(makeWatch({label: '  Voltage  '}));

            expect(matcher.list).toEqual([makeWatch({label: 'Voltage'})]);
        });

        test('enforces the maximum number of watches', () => {
            const matcher = new AddressWatchMatcher(1);
            matcher.add(makeWatch());

            expect(() => matcher.add(makeWatch())).toThrow(/Too many watched addresses/);
        });

        test('removes watches by index', () => {
            const matcher = new AddressWatchMatcher();
            matcher.add(makeWatch({label: 'first'}));
            matcher.add(makeWatch({label: 'second'}));
            matcher.remove(0);

            expect(matcher.list.map((it) => it.label)).toEqual(['second']);
        });

        test('clears all watches and pending reads', () => {
            const matcher = new AddressWatchMatcher();
            matcher.add(parseAddressWatch({label: 'A', slaveAddress: '', address: '0', format: 'Uint16'}));
            matcher.add(parseAddressWatch({label: 'B', slaveAddress: '1', address: '1', format: 'Bool'}));
            matcher.processFrame(new Frame([0x01, 0x03, 0x00, 0x00, 0x00, 0x01], 'send'));
            matcher.clear();
            expect(matcher.list).toEqual([]);
            expect(matcher.processFrame(new Frame([0x01, 0x03, 0x04, 0x00, 0x01, 0x00, 0x02], ''))).toEqual([]);
        });

        test('rejects invalid removal indexes', () => {
            const matcher = new AddressWatchMatcher();
            matcher.add(makeWatch());

            expect(() => matcher.remove(-1)).toThrow(/Invalid watch index/);
            expect(() => matcher.remove(1)).toThrow(/Invalid watch index/);
            expect(() => matcher.remove(0.5)).toThrow(/Invalid watch index/);
        });
    });

    describe('register read extraction', () => {
        test('extracts watched registers from read responses using the preceding request', () => {
            const matcher = new AddressWatchMatcher();
            matcher.add(makeWatch({label: 'A', slaveAddress: 1, address: 10, format: 'Uint16'}));
            matcher.add(makeWatch({label: 'Any', address: 11, format: 'Uint16'}));

            expect(matcher.processFrame(new Frame([1, 3, 0, 10, 0, 2], 'send'))).toEqual([]);
            expect(matcher.processFrame(new Frame([1, 3, 4, 0x00, 0x2A, 0x00, 0x2B], ''))).toEqual([
                {label: 'A', slaveAddress: 1, address: 10, format: 'Uint16', value: '42'},
                {label: 'Any', slaveAddress: 1, address: 11, format: 'Uint16', value: '43'}
            ]);
        });

        test('accepts received read requests and FC04 responses', () => {
            const matcher = new AddressWatchMatcher();
            matcher.add(makeWatch({label: 'F', address: 10, format: 'Float32'}));
            matcher.processFrame(new Frame([1, 4, 0, 10, 0, 2], ''));
            expect(matcher.processFrame(new Frame([1, 4, 4, 0x41, 0xA0, 0x00, 0x00], ''))).toEqual([
                {label: 'F', slaveAddress: 1, address: 10, format: 'Float32', value: '20'}
            ]);
        });

        test('skips watches for other slaves, uncovered addresses, Bool format and short responses', () => {
            const matcher = new AddressWatchMatcher();
            matcher.add(makeWatch({label: 'slave', slaveAddress: 2, address: 10}));
            matcher.add(makeWatch({label: 'below', address: 9}));
            matcher.add(makeWatch({label: 'above', address: 11, format: 'Uint32'}));
            matcher.add(makeWatch({label: 'bool', address: 10, format: 'Bool'}));
            matcher.processFrame(new Frame([1, 3, 0, 10, 0, 2], ''));
            expect(matcher.processFrame(new Frame([1, 3, 4, 0x00, 0x2A, 0x00, 0x2B], ''))).toEqual([]);

            const shortMatcher = new AddressWatchMatcher();
            shortMatcher.add(makeWatch({label: 'far', address: 15}));
            shortMatcher.processFrame(new Frame([1, 3, 0, 10, 0, 10], ''));
            expect(shortMatcher.processFrame(new Frame([1, 3, 2, 0x00, 0x2A], ''))).toEqual([]);
        });

        test('ignores read responses without a pending request', () => {
            const matcher = new AddressWatchMatcher();
            matcher.add(makeWatch());
            expect(matcher.processFrame(new Frame([1, 3, 4, 0, 42, 0, 43], ''))).toEqual([]);
        });

        test('clears pending reads', () => {
            const matcher = new AddressWatchMatcher();
            matcher.add(makeWatch());
            matcher.processFrame(new Frame([1, 3, 0, 10, 0, 2], ''));
            matcher.clearPending();
            expect(matcher.processFrame(new Frame([1, 3, 4, 0, 42, 0, 43], ''))).toEqual([]);
        });
    });

    describe('coil read extraction', () => {
        test('extracts Bool values from FC01 and FC02 responses', () => {
            const matcher = new AddressWatchMatcher();
            matcher.add(makeWatch({label: 'Coil', slaveAddress: 1, address: 6, format: 'Bool'}));
            matcher.add(makeWatch({label: 'AnyCoil', address: 8, format: 'Bool'}));
            matcher.add(makeWatch({label: 'Register', address: 6, format: 'Uint16'}));
            matcher.processFrame(new Frame([1, 1, 0, 5, 0, 4], 'send'));
            expect(matcher.processFrame(new Frame([1, 1, 1, 0x0A], ''))).toEqual([
                {label: 'Coil', slaveAddress: 1, address: 6, format: 'Bool', value: 'true'},
                {label: 'AnyCoil', slaveAddress: 1, address: 8, format: 'Bool', value: 'true'}
            ]);

            const fc02 = new AddressWatchMatcher();
            fc02.add(makeWatch({label: 'Input', address: 5, format: 'Bool'}));
            fc02.processFrame(new Frame([1, 2, 0, 5, 0, 4], ''));
            expect(fc02.processFrame(new Frame([1, 2, 1, 0x0A], ''))).toEqual([
                {label: 'Input', slaveAddress: 1, address: 5, format: 'Bool', value: 'false'}
            ]);
        });

        test('skips non-matching watches and bits beyond the bit list', () => {
            const matcher = new AddressWatchMatcher();
            matcher.add(makeWatch({label: 'slave', slaveAddress: 2, address: 5, format: 'Bool'}));
            matcher.add(makeWatch({label: 'uncovered', address: 9, format: 'Bool'}));
            matcher.add(makeWatch({label: 'register', address: 5, format: 'Uint16'}));
            matcher.processFrame(new Frame([1, 1, 0, 5, 0, 4], ''));
            expect(matcher.processFrame(new Frame([1, 1, 1, 0x0A], ''))).toEqual([]);

            const shortMatcher = new AddressWatchMatcher();
            shortMatcher.add(makeWatch({label: 'far', address: 10, format: 'Bool'}));
            shortMatcher.processFrame(new Frame([1, 1, 0, 0, 0, 16], ''));
            expect(shortMatcher.processFrame(new Frame([1, 1, 1, 0x01], ''))).toEqual([]);
        });

        test('ignores coil responses without a pending request', () => {
            const matcher = new AddressWatchMatcher();
            matcher.add(makeWatch({label: 'c', address: 5, format: 'Bool'}));
            expect(matcher.processFrame(new Frame([1, 1, 1, 0x01], ''))).toEqual([]);
        });
    });

    describe('write single coil extraction', () => {
        test('extracts matching Bool watches from FC05 frames', () => {
            const matcher = new AddressWatchMatcher();
            matcher.add(makeWatch({label: 'On', slaveAddress: 1, address: 3, format: 'Bool'}));
            matcher.add(makeWatch({label: 'Any', address: 3, format: 'Bool'}));
            matcher.add(makeWatch({label: 'Off', address: 4, format: 'Bool'}));
            matcher.add(makeWatch({label: 'reg', address: 3, format: 'Uint16'}));
            matcher.add(makeWatch({label: 'slave', slaveAddress: 2, address: 3, format: 'Bool'}));

            expect(matcher.processFrame(new Frame([1, 5, 0, 3, 0xFF, 0x00], ''))).toEqual([
                {label: 'On', slaveAddress: 1, address: 3, format: 'Bool', value: 'true'},
                {label: 'Any', slaveAddress: 1, address: 3, format: 'Bool', value: 'true'}
            ]);
        });

        test('extracts false and ignores malformed FC05 frames', () => {
            const matcher = new AddressWatchMatcher();
            matcher.add(makeWatch({label: 'Off', address: 4, format: 'Bool'}));
            expect(matcher.processFrame(new Frame([1, 5, 0, 4, 0, 0], ''))).toEqual([
                {label: 'Off', slaveAddress: 1, address: 4, format: 'Bool', value: 'false'}
            ]);
            expect(matcher.processFrame(new Frame([1, 5, 0, 4], ''))).toEqual([]);
        });
    });

    describe('write single register extraction', () => {
        test('extracts 8-bit and 16-bit watches from FC06 frames', () => {
            const matcher = new AddressWatchMatcher();
            matcher.add(makeWatch({label: 'u16', slaveAddress: 1, address: 3, format: 'Uint16'}));
            matcher.add(makeWatch({label: 'u8', address: 3, format: 'Uint8'}));
            matcher.add(makeWatch({label: 'i8', address: 3, format: 'Int8'}));
            matcher.add(makeWatch({label: 'bool', address: 3, format: 'Bool'}));
            matcher.add(makeWatch({label: 'u32', address: 3, format: 'Uint32'}));
            matcher.add(makeWatch({label: 'other', address: 4, format: 'Uint16'}));
            matcher.add(makeWatch({label: 'slave', slaveAddress: 2, address: 3, format: 'Uint16'}));

            expect(matcher.processFrame(new Frame([1, 6, 0, 3, 0xFE, 0x00], ''))).toEqual([
                {label: 'u16', slaveAddress: 1, address: 3, format: 'Uint16', value: '65024'},
                {label: 'u8', slaveAddress: 1, address: 3, format: 'Uint8', value: '254'},
                {label: 'i8', slaveAddress: 1, address: 3, format: 'Int8', value: '-2'}
            ]);
        });

        test('ignores malformed FC06 frames', () => {
            const matcher = new AddressWatchMatcher();
            matcher.add(makeWatch({address: 3}));
            expect(matcher.processFrame(new Frame([1, 6, 0, 3], ''))).toEqual([]);
        });
    });

    describe('write multiple coils extraction', () => {
        test('extracts Bool values from FC0F requests', () => {
            const matcher = new AddressWatchMatcher();
            matcher.add(makeWatch({label: 'b0', slaveAddress: 1, address: 19, format: 'Bool'}));
            matcher.add(makeWatch({label: 'b1', address: 20, format: 'Bool'}));
            matcher.add(makeWatch({label: 'b2', address: 21, format: 'Bool'}));
            matcher.add(makeWatch({label: 'reg', address: 19, format: 'Uint16'}));

            expect(matcher.processFrame(new Frame([1, 0x0F, 0, 19, 0, 10, 2, 0xCD, 0x01], ''))).toEqual([
                {label: 'b0', slaveAddress: 1, address: 19, format: 'Bool', value: 'true'},
                {label: 'b1', slaveAddress: 1, address: 20, format: 'Bool', value: 'false'},
                {label: 'b2', slaveAddress: 1, address: 21, format: 'Bool', value: 'true'}
            ]);
        });

        test('ignores malformed FC0F frames', () => {
            const matcher = new AddressWatchMatcher();
            matcher.add(makeWatch({address: 19, format: 'Bool'}));
            expect(matcher.processFrame(new Frame([1, 0x0F, 0, 19, 0, 10], ''))).toEqual([]);
        });
    });

    describe('write multiple registers extraction', () => {
        const fc10Frame = (address: number, quantity: number, data: number[]): Frame =>
            new Frame([1, 0x10, address >> 8, address & 0xff, quantity >> 8, quantity & 0xff, data.length, ...data], '');

        test('decodes all register formats', () => {
            const cases: Array<[WatchFormat, number[], string, number]> = [
                ['Uint8', [0xAB, 0xCD], '171', 1],
                ['Int8', [0xFE, 0x00], '-2', 1],
                ['Uint16', [0x12, 0x34], '4660', 1],
                ['Int16', [0xFF, 0xFE], '-2', 1],
                ['Uint32', [0x00, 0x00, 0x01, 0x00], '256', 2],
                ['Int32', [0xFF, 0xFF, 0xFF, 0xFE], '-2', 2],
                ['Float32', [0x41, 0xA0, 0x00, 0x00], '20', 2],
                ['Float64', [0x40, 0x14, 0, 0, 0, 0, 0, 0], '5', 4],
            ];
            cases.forEach(([format, data, expected, span]) => {
                const matcher = new AddressWatchMatcher();
                matcher.add(makeWatch({label: format, slaveAddress: 1, address: 20, format}));
                expect(matcher.processFrame(fc10Frame(20, span, data))).toEqual([
                    {label: format, slaveAddress: 1, address: 20, format, value: expected}
                ]);
            });
        });

        test('skips non-matching watches and out-of-bounds data', () => {
            const matcher = new AddressWatchMatcher();
            matcher.add(makeWatch({label: 'bool', address: 20, format: 'Bool'}));
            matcher.add(makeWatch({label: 'slave', slaveAddress: 2, address: 20}));
            matcher.add(makeWatch({label: 'uncovered', address: 23, format: 'Uint32'}));
            matcher.add(makeWatch({label: 'far', address: 24}));
            expect(matcher.processFrame(fc10Frame(20, 4, [0, 1, 0, 2, 0, 3, 0, 4]))).toEqual([]);

            const shortMatcher = new AddressWatchMatcher();
            shortMatcher.add(makeWatch({label: 'missing', address: 22}));
            expect(shortMatcher.processFrame(new Frame([1, 0x10, 0, 20, 0, 4, 2, 0, 42], ''))).toEqual([]);
        });

        test('ignores malformed FC10 frames', () => {
            const matcher = new AddressWatchMatcher();
            matcher.add(makeWatch({address: 20}));
            expect(matcher.processFrame(new Frame([1, 0x10, 0, 20, 0, 1, 2, 0x00], ''))).toEqual([]);
        });
    });

    describe('general frame handling', () => {
        test('returns no matches when no watches are defined', () => {
            expect(new AddressWatchMatcher().processFrame(new Frame([1, 5, 0, 3, 0xFF, 0], ''))).toEqual([]);
        });

        test('ignores error frames', () => {
            const matcher = new AddressWatchMatcher();
            matcher.add(makeWatch({address: 3, format: 'Bool'}));
            expect(matcher.processFrame(new Frame([1, 5, 0, 3], 'error'))).toEqual([]);
            expect(matcher.processFrame(new Frame([1], ''))).toEqual([]);
        });

        test('ignores frames with other function codes', () => {
            const matcher = new AddressWatchMatcher();
            matcher.add(makeWatch());
            expect(matcher.processFrame(new Frame([1, 0x42, 0xAA], ''))).toEqual([]);
        });

        test('ignores invalid read request frames without storing pending reads', () => {
            const matcher = new AddressWatchMatcher();
            matcher.add(makeWatch());
            expect(matcher.processFrame(new Frame([1, 3, 0, 10], ''))).toEqual([]);
            expect(matcher.processFrame(new Frame([1, 3, 4, 0, 42, 0, 43], ''))).toEqual([]);
        });
    });
});
