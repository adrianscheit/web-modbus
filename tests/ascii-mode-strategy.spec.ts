import {AsciiModeStrategy} from "../src/mode/ascii-mode-strategy";
import {Converters} from "../src/converters";
import {ReportType} from "../src/mode/mode-strategy";

describe('AsciiModeStrategy', () => {
    const validFrameBytes = [4, 1, 0, 10, 0, 0x0D];
    const validFrame = `:${Converters.bytesAsHex(validFrameBytes)}E4\r\n`;
    const createStrategy = (report = jest.fn()) => new AsciiModeStrategy(report);

    describe('send', () => {
        test('adds the start delimiter, LRC and CRLF', () => {
            const strategy = createStrategy();

            const result = strategy.send(validFrameBytes);

            expect(result).toEqual(Converters.textAsUInt8Array(validFrame));
        });

        test('does not invoke the report callback when sending', () => {
            const report = jest.fn();
            const strategy = createStrategy(report);

            strategy.send(validFrameBytes);

            expect(report).not.toHaveBeenCalled();
        });

        describe('validation', () => {
            test('rejects bytes above 0xFF', () => {
                expect(() => createStrategy().send([0x100])).toThrow('Invalid byte');
            });

            test('rejects negative bytes', () => {
                expect(() => createStrategy().send([-1])).toThrow('Invalid byte');
            });

            test('rejects non-integer bytes', () => {
                expect(() => createStrategy().send([1.5])).toThrow('Invalid byte');
            });
        });
    });

    describe('receive', () => {
        describe('valid frames', () => {
            test('accepts a valid frame', () => {
                const report = jest.fn();
                const strategy = createStrategy(report);

                strategy.receive(Converters.textAsUInt8Array(validFrame));

                expect(report).toHaveBeenCalledTimes(1);
                expect(report).toHaveBeenCalledWith(validFrameBytes, ReportType.valid);
            });

            test('accepts lowercase hex characters', () => {
                const report = jest.fn();
                const strategy = createStrategy(report);

                strategy.receive(Converters.textAsUInt8Array(':0401000a000de4\r\n'));

                expect(report).toHaveBeenCalledTimes(1);
                expect(report).toHaveBeenCalledWith(validFrameBytes, ReportType.valid);
            });

            test('accepts the frame example from the Modbus specification', () => {
                const report = jest.fn();
                const strategy = createStrategy(report);

                strategy.receive(Converters.textAsUInt8Array(':F7031389000A60\r\n'));

                expect(report).toHaveBeenCalledTimes(1);
                expect(report).toHaveBeenCalledWith(
                    [0xF7, 0x03, 0x13, 0x89, 0x00, 0x0A],
                    ReportType.valid
                );
            });

            test('reassembles a fragmented valid frame', () => {
                const report = jest.fn();
                const strategy = createStrategy(report);
                const frame = Converters.textAsUInt8Array(validFrame);

                strategy.receive(frame.slice(0, 4));
                strategy.receive(frame.slice(4, 9));
                expect(report).not.toHaveBeenCalled();

                strategy.receive(frame.slice(9));

                expect(report).toHaveBeenCalledTimes(1);
                expect(report).toHaveBeenCalledWith(validFrameBytes, ReportType.valid);
            });

            test('accepts multiple valid frames in one receive call', () => {
                const report = jest.fn();
                const strategy = createStrategy(report);

                strategy.receive(Converters.textAsUInt8Array(`${validFrame}${validFrame}`));

                expect(report).toHaveBeenCalledTimes(2);
                expect(report).toHaveBeenNthCalledWith(1, validFrameBytes, ReportType.valid);
                expect(report).toHaveBeenNthCalledWith(2, validFrameBytes, ReportType.valid);
            });

            test('accepts the maximum payload length', () => {
                const report = jest.fn();
                const strategy = createStrategy(report);
                const maxPayload = new Array(254).fill(0x00);

                strategy.receive(Converters.textAsUInt8Array(`:${'00'.repeat(255)}\r\n`));

                expect(report).toHaveBeenCalledTimes(1);
                expect(report).toHaveBeenCalledWith(maxPayload, ReportType.valid);
            });
        });

        describe('invalid frames', () => {
            test('reports a frame with an invalid LRC as errored', () => {
                const report = jest.fn();
                const strategy = createStrategy(report);

                strategy.receive(Converters.textAsUInt8Array(':0401000A000D00\r\n'));

                expect(report).toHaveBeenCalledTimes(1);
                expect(report).toHaveBeenCalledWith(validFrameBytes, ReportType.errored);
            });

            test('rejects a frame containing only a valid LRC', () => {
                const report = jest.fn();
                const strategy = createStrategy(report);

                strategy.receive(Converters.textAsUInt8Array(':00\r\n'));

                expect(report).toHaveBeenCalledTimes(1);
                expect(report).toHaveBeenCalledWith([], ReportType.errored);
            });

            test('rejects an address-only frame with a valid LRC', () => {
                const report = jest.fn();
                const strategy = createStrategy(report);

                // LRC of [0x04] is 0xFC, so the frame is well-formed but lacks a function code.
                strategy.receive(Converters.textAsUInt8Array(':04FC\r\n'));

                expect(report).toHaveBeenCalledTimes(1);
                expect(report).toHaveBeenCalledWith([0x04], ReportType.errored);
            });

            test('rejects frames containing invalid hex characters', () => {
                const report = jest.fn();
                const strategy = createStrategy(report);

                strategy.receive(Converters.textAsUInt8Array(':04010G0A000DE4\r\n'));

                expect(report).toHaveBeenCalledTimes(1);
                expect(report.mock.calls[0][1]).toBe(ReportType.errored);
            });

            test('rejects frames with an odd number of hex characters', () => {
                const report = jest.fn();
                const strategy = createStrategy(report);

                strategy.receive(Converters.textAsUInt8Array(':040\r\n'));

                expect(report).toHaveBeenCalledTimes(1);
                expect(report).toHaveBeenCalledWith([0x04], ReportType.errored);
            });

            test('marks a frame invalid when LF appears without CR', () => {
                const report = jest.fn();
                const strategy = createStrategy(report);

                strategy.receive(Converters.textAsUInt8Array(':0401000A000DE4\n\r\n'));

                expect(report).toHaveBeenCalledTimes(1);
                expect(report.mock.calls[0][1]).toBe(ReportType.errored);
            });

            test('rejects payloads longer than the maximum', () => {
                const report = jest.fn();
                const strategy = createStrategy(report);

                // 255 payload bytes plus a valid zero LRC.
                strategy.receive(Converters.textAsUInt8Array(`:${'00'.repeat(256)}\r\n`));

                expect(report).toHaveBeenCalledTimes(1);
                expect(report).toHaveBeenCalledWith(new Array(255).fill(0x00), ReportType.errored);
            });
        });


        describe('garbage and resynchronization', () => {
            test('reports garbage before a frame and accepts the following valid frame', () => {
                const report = jest.fn();
                const strategy = createStrategy(report);

                strategy.receive(Converters.textAsUInt8Array(`FF${validFrame}`));

                expect(report).toHaveBeenCalledTimes(2);
                expect(report).toHaveBeenNthCalledWith(1, [0xFF], ReportType.errored);
                expect(report).toHaveBeenNthCalledWith(2, validFrameBytes, ReportType.valid);
            });

            test('reports an incomplete frame as errored when a new frame starts', () => {
                const report = jest.fn();
                const strategy = createStrategy(report);

                strategy.receive(Converters.textAsUInt8Array(`:0401${validFrame}`));

                expect(report).toHaveBeenCalledTimes(2);
                expect(report).toHaveBeenNthCalledWith(1, [4, 1], ReportType.errored);
                expect(report).toHaveBeenNthCalledWith(2, validFrameBytes, ReportType.valid);
            });

            test('reports garbage when a colon appears as the second nibble character', () => {
                const report = jest.fn();
                const strategy = createStrategy(report);

                strategy.receive(Converters.textAsUInt8Array(`0FF${validFrame}`));

                expect(report).toHaveBeenCalledTimes(2);
                expect(report).toHaveBeenNthCalledWith(1, [0x0F], ReportType.errored);
                expect(report).toHaveBeenNthCalledWith(2, validFrameBytes, ReportType.valid);
            });

            test('reports a garbage line before a valid frame', () => {
                const report = jest.fn();
                const strategy = createStrategy(report);

                strategy.receive(Converters.textAsUInt8Array(`FF\r\n${validFrame}`));

                expect(report).toHaveBeenCalledTimes(2);
                expect(report).toHaveBeenNthCalledWith(1, [0xFF], ReportType.errored);
                expect(report).toHaveBeenNthCalledWith(2, validFrameBytes, ReportType.valid);
            });

            test('bounds an unterminated frame and recovers on the next colon', () => {
                const report = jest.fn();
                const strategy = createStrategy(report);

                strategy.receive(
                    Converters.textAsUInt8Array(`:${'00'.repeat(300)}${validFrame}`)
                );

                expect(report).toHaveBeenCalledTimes(2);
                expect(report).toHaveBeenNthCalledWith(1, new Array(256).fill(0x00), ReportType.errored);
                expect(report).toHaveBeenNthCalledWith(2, validFrameBytes, ReportType.valid);
            });
        });

        describe('report callback safety', () => {
            test('keeps parser state clean when a report callback throws', () => {
                let shouldThrow = true;
                const calls: Array<[number[], ReportType]> = [];
                const strategy = new AsciiModeStrategy((bytes, type) => {
                    calls.push([bytes, type]);
                    if (shouldThrow) {
                        shouldThrow = false;
                        throw new Error('report failed');
                    }
                });

                expect(() => strategy.receive(Converters.textAsUInt8Array(`:00\r\n${validFrame}`)))
                    .toThrow('report failed');

                strategy.receive(Converters.textAsUInt8Array(validFrame));

                expect(calls).toEqual([
                    [[], ReportType.errored],
                    [validFrameBytes, ReportType.valid],
                ]);
            });
        });
    });
});

