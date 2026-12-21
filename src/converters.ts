export class Converters {
    private static textEncoder = new TextEncoder();

    static byteToHex(value: number): string {
        if (!Number.isInteger(value) || value < 0 || value > 0xff) {
            throw new Error(`Invalid byte value: ${value}`);
        }
        return value.toString(16).toUpperCase().padStart(2, '0');
    }

    static bytesAsHex(bytes: number[]): string {
        return bytes.map((it) => Converters.byteToHex(it)).join('');
    }

    static textAsUInt8Array(text: string): Uint8Array {
        return Converters.textEncoder.encode(text);
    }
}