import {RtuModeStrategy} from "../src/mode/rtu-mode-strategy";
import {ReportType} from "../src/mode/mode-strategy";
import {modbusRtuT35Ms} from "../src/modbus-limits";

describe('RtuModeStrategy', () => {
    const validFrame = [0x04, 0x01, 0x00, 0x0A, 0x00, 0x0D, 0xdd, 0x98];
    const validPayload = validFrame.slice(0, -2);
    const timeoutMs = modbusRtuT35Ms(1000);
    const createStrategy = (report = jest.fn()) => new RtuModeStrategy(report, 1000);

    describe('receive', () => {
        describe('valid frames', () => {
            test('extracts data from a valid frame', () => {
                const report = jest.fn();
                const strategy = createStrategy(report);

                strategy.receive(new Uint8Array(validFrame));

                expect(report).toHaveBeenCalledTimes(1);
                expect(report).toHaveBeenCalledWith(validPayload, ReportType.valid);
            });

            test('reassembles a fragmented valid frame', () => {
                const report = jest.fn();
                const strategy = createStrategy(report);

                strategy.receive(new Uint8Array(validFrame.slice(0, 2)));
                strategy.receive(new Uint8Array(validFrame.slice(2, 5)));
                expect(report).not.toHaveBeenCalled();

                strategy.receive(new Uint8Array(validFrame.slice(5)));

                expect(report).toHaveBeenCalledTimes(1);
                expect(report).toHaveBeenCalledWith(validPayload, ReportType.valid);
            });

            test('extracts multiple valid frames from one receive call', () => {
                const report = jest.fn();
                const strategy = createStrategy(report);

                strategy.receive(new Uint8Array([...validFrame, ...validFrame]));

                expect(report).toHaveBeenCalledTimes(2);
                expect(report).toHaveBeenNthCalledWith(1, validPayload, ReportType.valid);
                expect(report).toHaveBeenNthCalledWith(2, validPayload, ReportType.valid);
            });

            test('accepts the maximum RTU frame length', () => {
                const report = jest.fn();
                const strategy = createStrategy(report);
                const maxPayload = new Array(254).fill(0x00);
                // CRC of 254 zero bytes is 0x4E55, transmitted low byte first.
                const maxFrame = new Uint8Array([...maxPayload, 0x55, 0x4e]);

                expect(maxFrame.length).toBe(256);

                strategy.receive(maxFrame);

                expect(report).toHaveBeenCalledTimes(1);
                expect(report).toHaveBeenCalledWith(maxPayload, ReportType.valid);
            });
        });

        describe('noise recovery', () => {
            test('reports 2 CRC-only bytes as errored before a following valid frame', () => {
                const report = jest.fn();
                const strategy = createStrategy(report);

                strategy.receive(new Uint8Array([0xFF, 0xFF, ...validFrame]));

                expect(report).toHaveBeenCalledTimes(2);
                expect(report).toHaveBeenNthCalledWith(1, [0xFF, 0xFF], ReportType.errored);
                expect(report).toHaveBeenNthCalledWith(2, validPayload, ReportType.valid);
            });

            test('reports leading garbage as errored and extracts the following valid frame', () => {
                const report = jest.fn();
                const strategy = createStrategy(report);
                const garbage = [0x11, 0x22, 0x33, 0x44, 0x55];

                strategy.receive(new Uint8Array([...garbage, ...validFrame]));

                expect(report).toHaveBeenCalledTimes(2);
                expect(report).toHaveBeenNthCalledWith(1, garbage, ReportType.errored);
                expect(report).toHaveBeenNthCalledWith(2, validPayload, ReportType.valid);
            });

            test('recovers a valid frame after more than 256 bytes of noise', () => {
                const report = jest.fn();
                const strategy = createStrategy(report);
                const noise = new Array(300).fill(0x00);

                strategy.receive(new Uint8Array([...noise, ...validFrame]));

                expect(report).toHaveBeenCalledTimes(2);
                expect(report).toHaveBeenNthCalledWith(1, noise, ReportType.errored);
                expect(report).toHaveBeenNthCalledWith(2, validPayload, ReportType.valid);
            });
        });

        describe('timeout behavior', () => {
            afterEach(() => {
                jest.clearAllTimers();
                jest.useRealTimers();
            });

            test('does not accept 2 bytes containing only a valid CRC as a frame', () => {
                jest.useFakeTimers();
                const report = jest.fn();
                const strategy = createStrategy(report);

                strategy.receive(new Uint8Array([0xFF, 0xFF]));

                expect(report).not.toHaveBeenCalled();

                jest.advanceTimersByTime(timeoutMs);

                expect(report).toHaveBeenCalledTimes(1);
                expect(report).toHaveBeenCalledWith([0xFF, 0xFF], ReportType.errored);
            });

            test('does not accept 3 bytes with a valid CRC as a frame (missing function code)', () => {
                jest.useFakeTimers();
                const report = jest.fn();
                const strategy = createStrategy(report);
                // CRC of [0x04] is 0x83BE, transmitted low byte first.
                const tooShortFrame = [0x04, 0xbe, 0x83];

                strategy.receive(new Uint8Array(tooShortFrame));

                expect(report).not.toHaveBeenCalled();

                jest.advanceTimersByTime(timeoutMs);

                expect(report).toHaveBeenCalledTimes(1);
                expect(report).toHaveBeenCalledWith(tooShortFrame, ReportType.errored);
            });

            test('reports a frame with an invalid CRC as errored after timeout', () => {
                jest.useFakeTimers();
                const report = jest.fn();
                const strategy = createStrategy(report);
                const brokenFrame = [...validFrame];
                brokenFrame[brokenFrame.length - 1] ^= 0x01;

                strategy.receive(new Uint8Array(brokenFrame));

                expect(report).not.toHaveBeenCalled();

                jest.advanceTimersByTime(timeoutMs);

                expect(report).toHaveBeenCalledTimes(1);
                expect(report).toHaveBeenCalledWith(brokenFrame, ReportType.errored);
            });

            test('does not accept an RTU frame longer than 256 bytes even with a valid CRC', () => {
                jest.useFakeTimers();
                const report = jest.fn();
                const strategy = createStrategy(report);
                const oversizedPayload = new Array(255).fill(0x00);
                // CRC of 255 zero bytes is 0x3F8E, transmitted low byte first.
                const oversizedFrame = [...oversizedPayload, 0x8e, 0x3f];

                expect(oversizedFrame.length).toBe(257);

                strategy.receive(new Uint8Array(oversizedFrame));

                expect(report).not.toHaveBeenCalled();

                jest.advanceTimersByTime(timeoutMs);

                expect(report).toHaveBeenCalledTimes(1);
                expect(report).toHaveBeenCalledWith(oversizedFrame, ReportType.errored);
            });

            test('does not report anything when timeout fires with empty history', () => {
                jest.useFakeTimers();
                const report = jest.fn();
                const strategy = createStrategy(report);

                strategy.receive(new Uint8Array());
                jest.advanceTimersByTime(timeoutMs);

                expect(report).not.toHaveBeenCalled();
            });

            test('reports trailing bytes after a recovered frame on silence timeout', () => {
                jest.useFakeTimers();
                const report = jest.fn();
                const strategy = createStrategy(report);

                strategy.receive(new Uint8Array([...validFrame, 0xaa, 0xbb]));

                expect(report).toHaveBeenCalledTimes(1);
                expect(report).toHaveBeenNthCalledWith(1, validPayload, ReportType.valid);

                jest.advanceTimersByTime(timeoutMs);

                expect(report).toHaveBeenCalledTimes(2);
                expect(report).toHaveBeenNthCalledWith(2, [0xaa, 0xbb], ReportType.errored);
            });

            test('bounds queued noise history and reports it in bounded chunks', () => {
                jest.useFakeTimers();
                const report = jest.fn();
                const strategy = createStrategy(report);
                // 2301 zero bytes never accidentally form a valid CRC frame.
                const stream = new Uint8Array(2301);

                strategy.receive(stream);

                expect(report).toHaveBeenCalledTimes(7);
                for (const [bytes, type] of report.mock.calls) {
                    expect(type).toBe(ReportType.errored);
                    expect(bytes.length).toBe(256);
                }

                jest.advanceTimersByTime(timeoutMs);

                expect(report).toHaveBeenCalledTimes(8);
                const allReportedBytes = report.mock.calls.flatMap(([bytes]) => bytes);
                expect(allReportedBytes.length).toBe(2301);
                expect(allReportedBytes.every((byte: number) => byte === 0)).toBe(true);
                // Remaining 253 queued bytes + 256 buffered bytes are reported on timeout.
                expect(report.mock.calls[7][1]).toBe(ReportType.errored);
                expect(report.mock.calls[7][0].length).toBe(509);
            });
        });


        describe('report callback safety', () => {
            test('keeps parser state clean when a report callback throws', () => {
                let shouldThrow = true;
                const calls: Array<[number[], ReportType]> = [];
                const strategy = new RtuModeStrategy((bytes, type) => {
                    calls.push([bytes, type]);
                    if (shouldThrow) {
                        shouldThrow = false;
                        throw new Error('report failed');
                    }
                }, 1000);

                expect(() => strategy.receive(new Uint8Array(validFrame))).toThrow('report failed');

                strategy.receive(new Uint8Array(validFrame));

                expect(calls).toEqual([
                    [validPayload, ReportType.valid],
                    [validPayload, ReportType.valid],
                ]);
            });
        });
    });

    describe('send', () => {
        test('prepares the correct CRC', () => {
            const strategy = createStrategy();

            const result = strategy.send(validPayload);

            expect(result).toEqual(new Uint8Array(validFrame));
        });

        test('does not invoke the report callback when sending', () => {
            const report = jest.fn();
            const strategy = createStrategy(report);

            strategy.send(validPayload);

            expect(report).not.toHaveBeenCalled();
        });

        test('prepares the CRC from the Modbus specification example', () => {
            const strategy = createStrategy();

            // Example from the Modbus specification: 01 04 02 FF FF B8 80
            const result = strategy.send([0x01, 0x04, 0x02, 0xFF, 0xFF]);

            expect(result).toEqual(new Uint8Array([0x01, 0x04, 0x02, 0xFF, 0xFF, 0xB8, 0x80]));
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

    describe('constructor', () => {
        test('rejects a zero baud rate', () => {
            expect(() => new RtuModeStrategy(jest.fn(), 0)).toThrow('Invalid baud rate');
        });

        test('rejects a NaN baud rate', () => {
            expect(() => new RtuModeStrategy(jest.fn(), Number.NaN)).toThrow('Invalid baud rate');
        });
    });
});

