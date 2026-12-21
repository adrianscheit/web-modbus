import {RtuModeStrategy} from "../src/mode/rtu-mode-strategy";
import {ReportType} from "../src/mode/mode-strategy";
import {modbusRtuT35Ms} from "../src/modbus-limits";

describe('RtuModeStrategy', () => {
    const validFrame = [0x04, 0x01, 0x00, 0x0A, 0x00, 0x0D, 0xdd, 0x98];
    const validPayload = validFrame.slice(0, -2);
    const timeoutMs = modbusRtuT35Ms(1000);
    let fakeTimersActive = false;

    const useFakeTimers = () => {
        jest.useFakeTimers();
        fakeTimersActive = true;
    };

    afterEach(() => {
        if (fakeTimersActive) {
            jest.clearAllTimers();
            jest.useRealTimers();
            fakeTimersActive = false;
        }
    });

    test('extract data from valid frame', () => {
        const instance = new RtuModeStrategy(jest.fn(), 1000);

        instance.receive(new Uint8Array(validFrame));

        expect(instance.report).toHaveBeenCalledTimes(1);
        expect(instance.report).toHaveBeenCalledWith(validPayload, ReportType.valid);
    });

    test('prepares the right CRC on send', () => {
        const instance = new RtuModeStrategy(jest.fn(), 1000);

        let result = instance.send(validPayload);

        expect(result).toEqual(new Uint8Array(validFrame));
        expect(instance.report).toHaveBeenCalledTimes(0);
    });

    test('prepares the CRC from the Modbus specification example on send', () => {
        const instance = new RtuModeStrategy(jest.fn(), 1000);

        // Example from the Modbus specification: 01 04 02 FF FF B8 80
        let result = instance.send([0x01, 0x04, 0x02, 0xFF, 0xFF]);

        expect(result).toEqual(new Uint8Array([0x01, 0x04, 0x02, 0xFF, 0xFF, 0xB8, 0x80]));
    });

    test('does not accept 2 bytes containing only a valid CRC as a frame', () => {
        useFakeTimers();
        const instance = new RtuModeStrategy(jest.fn(), 1000);

        // 0xFF 0xFF has a valid CRC (register becomes 0), but there is no address/function code
        instance.receive(new Uint8Array([0xFF, 0xFF]));

        expect(instance.report).not.toHaveBeenCalled();

        jest.advanceTimersByTime(timeoutMs);

        expect(instance.report).toHaveBeenCalledTimes(1);
        expect(instance.report).toHaveBeenCalledWith([0xFF, 0xFF], ReportType.errored);
    });

    test('does not accept 3 bytes with a valid CRC as a frame (missing function code)', () => {
        useFakeTimers();
        const instance = new RtuModeStrategy(jest.fn(), 1000);
        const tooShortFrame = Array.from(instance.send([0x04])); // address + CRC only

        instance.receive(new Uint8Array(tooShortFrame));

        expect(instance.report).not.toHaveBeenCalled();

        jest.advanceTimersByTime(timeoutMs);

        expect(instance.report).toHaveBeenCalledTimes(1);
        expect(instance.report).toHaveBeenCalledWith(tooShortFrame, ReportType.errored);
    });

    test('reports 2 CRC-only bytes as errored before a following valid frame', () => {
        const instance = new RtuModeStrategy(jest.fn(), 1000);

        instance.receive(new Uint8Array([0xFF, 0xFF, ...validFrame]));

        expect(instance.report).toHaveBeenCalledTimes(2);
        expect(instance.report).toHaveBeenNthCalledWith(1, [0xFF, 0xFF], ReportType.errored);
        expect(instance.report).toHaveBeenNthCalledWith(2, validPayload, ReportType.valid);
    });

    test('reports leading garbage as errored and extracts the following valid frame', () => {
        const instance = new RtuModeStrategy(jest.fn(), 1000);
        const garbage = [0x11, 0x22, 0x33, 0x44, 0x55];

        instance.receive(new Uint8Array([...garbage, ...validFrame]));

        expect(instance.report).toHaveBeenCalledTimes(2);
        expect(instance.report).toHaveBeenNthCalledWith(1, garbage, ReportType.errored);
        expect(instance.report).toHaveBeenNthCalledWith(2, validPayload, ReportType.valid);
    });

    test('reports a frame with invalid CRC as errored after timeout', () => {
        useFakeTimers();
        const instance = new RtuModeStrategy(jest.fn(), 1000);
        const brokenFrame = [...validFrame];
        brokenFrame[brokenFrame.length - 1] ^= 0x01;

        instance.receive(new Uint8Array(brokenFrame));

        expect(instance.report).not.toHaveBeenCalled();

        jest.advanceTimersByTime(timeoutMs);

        expect(instance.report).toHaveBeenCalledTimes(1);
        expect(instance.report).toHaveBeenCalledWith(brokenFrame, ReportType.errored);
    });

    test('reassembles a fragmented valid frame', () => {
        const instance = new RtuModeStrategy(jest.fn(), 1000);

        instance.receive(new Uint8Array(validFrame.slice(0, 2)));
        instance.receive(new Uint8Array(validFrame.slice(2, 5)));
        expect(instance.report).not.toHaveBeenCalled();

        instance.receive(new Uint8Array(validFrame.slice(5)));

        expect(instance.report).toHaveBeenCalledTimes(1);
        expect(instance.report).toHaveBeenCalledWith(validPayload, ReportType.valid);
    });

    test('extracts multiple valid frames from one receive call', () => {
        const instance = new RtuModeStrategy(jest.fn(), 1000);

        instance.receive(new Uint8Array([...validFrame, ...validFrame]));

        expect(instance.report).toHaveBeenCalledTimes(2);
        expect(instance.report).toHaveBeenNthCalledWith(1, validPayload, ReportType.valid);
        expect(instance.report).toHaveBeenNthCalledWith(2, validPayload, ReportType.valid);
    });

    test('accepts the maximum RTU frame length', () => {
        const instance = new RtuModeStrategy(jest.fn(), 1000);
        const maxPayload = new Array(254).fill(0x00);
        const maxFrame = instance.send(maxPayload);

        expect(maxFrame.length).toBe(256);

        instance.receive(maxFrame);

        expect(instance.report).toHaveBeenCalledTimes(1);
        expect(instance.report).toHaveBeenCalledWith(maxPayload, ReportType.valid);
    });

    test('does not accept an RTU frame longer than 256 bytes even with valid CRC', () => {
        useFakeTimers();
        const instance = new RtuModeStrategy(jest.fn(), 1000);
        const oversizedPayload = new Array(255).fill(0x00);
        const oversizedFrame = Array.from(instance.send(oversizedPayload));

        expect(oversizedFrame.length).toBe(257);

        instance.receive(new Uint8Array(oversizedFrame));

        expect(instance.report).not.toHaveBeenCalled();

        jest.advanceTimersByTime(timeoutMs);

        expect(instance.report).toHaveBeenCalledTimes(1);
        expect(instance.report).toHaveBeenCalledWith(oversizedFrame, ReportType.errored);
    });

    test('bounds candidate history to the maximum RTU frame size', () => {
        useFakeTimers();
        const report = jest.fn();
        const instance = new RtuModeStrategy(report, 1000);
        // 2301 zero bytes never accidentally form a valid CRC frame
        const stream = new Uint8Array(2301);

        instance.receive(stream);

        expect((instance as any).history.length).toBe(256);
        // 2045 dropped bytes are flushed in 256-byte chunks: 7 full reports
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
        // Remaining 253 queued bytes + 256 buffered bytes are reported on timeout
        expect(report.mock.calls[7][1]).toBe(ReportType.errored);
        expect(report.mock.calls[7][0].length).toBe(509);
    });

    test('recovers a valid frame after more than 256 bytes of noise', () => {
        const instance = new RtuModeStrategy(jest.fn(), 1000);
        const noise = new Array(300).fill(0x00);

        instance.receive(new Uint8Array([...noise, ...validFrame]));

        expect(instance.report).toHaveBeenCalledTimes(2);
        expect(instance.report).toHaveBeenNthCalledWith(1, noise, ReportType.errored);
        expect(instance.report).toHaveBeenNthCalledWith(2, validPayload, ReportType.valid);
    });

    test('does not report anything when timeout fires with empty history', () => {
        useFakeTimers();
        const instance = new RtuModeStrategy(jest.fn(), 1000);

        instance.receive(new Uint8Array());
        jest.advanceTimersByTime(timeoutMs);

        expect(instance.report).not.toHaveBeenCalled();
    });

    test('rejects invalid baud rates', () => {
        expect(() => new RtuModeStrategy(jest.fn(), 0)).toThrow('Invalid baud rate');
        expect(() => new RtuModeStrategy(jest.fn(), NaN)).toThrow('Invalid baud rate');
    });

    test('reports trailing bytes after a recovered frame on silence timeout', () => {
        useFakeTimers();
        const instance = new RtuModeStrategy(jest.fn(), 1000);

        instance.receive(new Uint8Array([...validFrame, 0xaa, 0xbb]));

        expect(instance.report).toHaveBeenCalledTimes(1);
        expect(instance.report).toHaveBeenNthCalledWith(1, validPayload, ReportType.valid);

        jest.advanceTimersByTime(timeoutMs);

        expect(instance.report).toHaveBeenCalledTimes(2);
        expect(instance.report).toHaveBeenNthCalledWith(2, [0xaa, 0xbb], ReportType.errored);
    });

    test('rejects invalid bytes on send', () => {
        const instance = new RtuModeStrategy(jest.fn(), 1000);

        expect(() => instance.send([0x100])).toThrow('Invalid byte');
        expect(() => instance.send([-1])).toThrow('Invalid byte');
        expect(() => instance.send([1.5])).toThrow('Invalid byte');
    });
});
