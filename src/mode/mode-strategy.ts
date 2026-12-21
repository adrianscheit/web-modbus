export type FrameType = '' | 'error' | 'send';
export type ReportType = '' | 'error';

export const ReportType = {
    valid: '' as const,
    errored: 'error' as const,
} satisfies Record<string, ReportType>;

export interface ModeStrategy {
    receive(data: Uint8Array): void;

    send(bytes: number[]): Uint8Array;

    report(bytes: number[], type: ReportType): void;
}

