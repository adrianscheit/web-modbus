import {AsciiModeStrategy} from "../src/mode/ascii-mode-strategy";
import {Converters} from "../src/converters";
import {ReportType} from "../src/mode/mode-strategy";

describe('AsciiModeStrategy', () => {
    const validFrameBytes = [4, 1, 0, 10, 0, 0x0D];
    const validFrame = `:${Converters.bytesAsHex(validFrameBytes)}E4\r\n`;

    test('accept a valid frame', () => {
        const instance = new AsciiModeStrategy(jest.fn());

        instance.receive(Converters.textAsUInt8Array(validFrame));

        expect(instance.report).toHaveBeenCalledTimes(1);
        expect(instance.report).toHaveBeenCalledWith(validFrameBytes, ReportType.valid);
    });

    test('calculates the correct LRC on send', () => {
        const instance = new AsciiModeStrategy(jest.fn());

        let result = instance.send(validFrameBytes);

        expect(result).toEqual(Converters.textAsUInt8Array(validFrame));
        expect(instance.report).toHaveBeenCalledTimes(0);
    });

    test('reports a frame with invalid LRC as errored', () => {
        const instance = new AsciiModeStrategy(jest.fn());

        instance.receive(Converters.textAsUInt8Array(':0401000A000D00\r\n'));

        expect(instance.report).toHaveBeenCalledTimes(1);
        expect(instance.report).toHaveBeenCalledWith(validFrameBytes, ReportType.errored);
    });

    test('does not accept a frame containing only a valid LRC', () => {
        const instance = new AsciiModeStrategy(jest.fn());

        // LRC of an empty payload is 0x00
        instance.receive(Converters.textAsUInt8Array(':00\r\n'));

        expect(instance.report).toHaveBeenCalledTimes(1);
        expect(instance.report).toHaveBeenCalledWith([], ReportType.errored);
    });

    test('does not accept a frame containing only address and LRC (missing function code)', () => {
        const instance = new AsciiModeStrategy(jest.fn());
        const tooShortFrame = instance.send([4]);

        instance.receive(tooShortFrame);

        expect(instance.report).toHaveBeenCalledTimes(1);
        expect(instance.report).toHaveBeenCalledWith([4], ReportType.errored);
    });

    test('reports garbage before a frame as errored and accepts the following valid frame', () => {
        const instance = new AsciiModeStrategy(jest.fn());

        instance.receive(Converters.textAsUInt8Array(`FF${validFrame}`));

        expect(instance.report).toHaveBeenCalledTimes(2);
        expect(instance.report).toHaveBeenNthCalledWith(1, [0xFF], ReportType.errored);
        expect(instance.report).toHaveBeenNthCalledWith(2, validFrameBytes, ReportType.valid);
    });

    test('reports an incomplete frame as errored when a new frame starts', () => {
        const instance = new AsciiModeStrategy(jest.fn());

        instance.receive(Converters.textAsUInt8Array(`:0401${validFrame}`));

        expect(instance.report).toHaveBeenCalledTimes(2);
        expect(instance.report).toHaveBeenNthCalledWith(1, [4, 1], ReportType.errored);
        expect(instance.report).toHaveBeenNthCalledWith(2, validFrameBytes, ReportType.valid);
    });

    test('reports garbage as errored when a colon appears as second char of a pair', () => {
        const instance = new AsciiModeStrategy(jest.fn());

        instance.receive(Converters.textAsUInt8Array(`0FF${validFrame}`));

        expect(instance.report).toHaveBeenCalledTimes(2);
        expect(instance.report).toHaveBeenNthCalledWith(1, [0x0F], ReportType.errored);
        expect(instance.report).toHaveBeenNthCalledWith(2, validFrameBytes, ReportType.valid);
    });

    test('reassembles a fragmented valid frame', () => {
        const instance = new AsciiModeStrategy(jest.fn());
        const frame = Converters.textAsUInt8Array(validFrame);

        instance.receive(frame.slice(0, 4));
        instance.receive(frame.slice(4, 9));
        expect(instance.report).not.toHaveBeenCalled();

        instance.receive(frame.slice(9));

        expect(instance.report).toHaveBeenCalledTimes(1);
        expect(instance.report).toHaveBeenCalledWith(validFrameBytes, ReportType.valid);
    });

    test('accepts multiple valid frames in one receive call', () => {
        const instance = new AsciiModeStrategy(jest.fn());

        instance.receive(Converters.textAsUInt8Array(`${validFrame}${validFrame}`));

        expect(instance.report).toHaveBeenCalledTimes(2);
        expect(instance.report).toHaveBeenNthCalledWith(1, validFrameBytes, ReportType.valid);
        expect(instance.report).toHaveBeenNthCalledWith(2, validFrameBytes, ReportType.valid);
    });

    test('accepts the maximum payload length and rejects longer frames', () => {
        const instance = new AsciiModeStrategy(jest.fn());
        const maxPayload = new Array(254).fill(0x00);
        const oversizedPayload = new Array(255).fill(0x00);

        instance.receive(instance.send(maxPayload));
        instance.receive(instance.send(oversizedPayload));

        expect(instance.report).toHaveBeenCalledTimes(2);
        expect(instance.report).toHaveBeenNthCalledWith(1, maxPayload, ReportType.valid);
        expect(instance.report).toHaveBeenNthCalledWith(2, oversizedPayload, ReportType.errored);
    });

    test('rejects frames containing invalid hex characters', () => {
        const report = jest.fn();
        const instance = new AsciiModeStrategy(report);

        // "0G" used to parse as 0x00 with parseInt(..., 16)
        instance.receive(Converters.textAsUInt8Array(':04010G0A000DE4\r\n'));

        expect(report).toHaveBeenCalledTimes(1);
        expect(report.mock.calls[0][1]).toBe(ReportType.errored);
    });

    test('rejects frames with an odd number of hex characters', () => {
        const instance = new AsciiModeStrategy(jest.fn());

        instance.receive(Converters.textAsUInt8Array(':040\r\n'));

        expect(instance.report).toHaveBeenCalledTimes(1);
        expect(instance.report).toHaveBeenCalledWith([0x04], ReportType.errored);
    });

    test('accepts lowercase hex characters', () => {
        const instance = new AsciiModeStrategy(jest.fn());

        instance.receive(Converters.textAsUInt8Array(':0401000a000de4\r\n'));

        expect(instance.report).toHaveBeenCalledTimes(1);
        expect(instance.report).toHaveBeenCalledWith(validFrameBytes, ReportType.valid);
    });

    test('accepts the frame example from the Modbus specification', () => {
        const instance = new AsciiModeStrategy(jest.fn());

        // :F7031389000A60 CR LF
        instance.receive(Converters.textAsUInt8Array(':F7031389000A60\r\n'));

        expect(instance.report).toHaveBeenCalledTimes(1);
        expect(instance.report).toHaveBeenCalledWith([0xF7, 0x03, 0x13, 0x89, 0x00, 0x0A], ReportType.valid);
    });

    test('reports garbage line before a frame as errored', () => {
        const instance = new AsciiModeStrategy(jest.fn());

        instance.receive(Converters.textAsUInt8Array(`FF\r\n${validFrame}`));

        expect(instance.report).toHaveBeenCalledTimes(2);
        expect(instance.report).toHaveBeenNthCalledWith(1, [0xFF], ReportType.errored);
        expect(instance.report).toHaveBeenNthCalledWith(2, validFrameBytes, ReportType.valid);
    });

    test('marks a frame invalid when LF appears without CR', () => {
        const report = jest.fn();
        const instance = new AsciiModeStrategy(report);

        instance.receive(Converters.textAsUInt8Array(':0401000A000DE4\n\r\n'));

        expect(report).toHaveBeenCalledTimes(1);
        expect(report.mock.calls[0][1]).toBe(ReportType.errored);
    });

    test('bounds an unterminated frame and recovers on the next colon', () => {
        const instance = new AsciiModeStrategy(jest.fn());

        instance.receive(Converters.textAsUInt8Array(`:${'00'.repeat(300)}${validFrame}`));

        expect(instance.report).toHaveBeenCalledTimes(2);
        expect(instance.report).toHaveBeenNthCalledWith(1, new Array(256).fill(0x00), ReportType.errored);
        expect(instance.report).toHaveBeenNthCalledWith(2, validFrameBytes, ReportType.valid);
    });

    test('keeps parser state clean when a report callback throws', () => {
        let shouldThrow = true;
        const calls: Array<[number[], ReportType]> = [];
        const instance = new AsciiModeStrategy((bytes, type) => {
            calls.push([bytes, type]);
            if (shouldThrow) {
                shouldThrow = false;
                throw new Error('report failed');
            }
        });

        expect(() => instance.receive(Converters.textAsUInt8Array(`:00\r\n${validFrame}`)))
            .toThrow('report failed');

        instance.receive(Converters.textAsUInt8Array(validFrame));

        expect(calls).toEqual([
            [[], ReportType.errored],
            [validFrameBytes, ReportType.valid],
        ]);
    });

    test('rejects invalid bytes on send', () => {
        const instance = new AsciiModeStrategy(jest.fn());

        expect(() => instance.send([0x100])).toThrow('Invalid byte');
        expect(() => instance.send([-1])).toThrow('Invalid byte');
        expect(() => instance.send([1.5])).toThrow('Invalid byte');
    });
});
