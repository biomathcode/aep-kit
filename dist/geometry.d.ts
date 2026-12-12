export type Paint = string | [number, number, number, string[]] | [number, number, number, number, string[]];
export type Shape = [color: Paint, geometry: string | number[], stroke?: number, opacity?: number];
export type Frame = [paper: string[], ...shapes: Shape[]];
export interface Scene {
    title: string;
    from: number;
    to: number;
    speed?: number;
}
export interface Clip {
    scenes: Scene[];
    fps: number;
    frame(n: number): Frame | Promise<Frame>;
}
export type RenderOptions = {
    progress?: (fraction: number) => void;
    signal?: {
        throwIfAborted(): void;
    };
};
export type Segment = [string, ...number[]];
export declare function segments(d: string): Segment[];
export declare function pathData(d: Shape[1]): string;
export declare function plan(clip: Clip): {
    s: Scene;
    from: number;
    end: number;
    source: (i: number) => number;
}[];
export declare function check(o: RenderOptions): void;
export declare function yieldUI(): Promise<void>;
