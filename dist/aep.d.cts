import { type Clip, type RenderOptions } from './geometry.cjs';
export type WriteOptions = RenderOptions & {
    soundtrackSamples?: number;
    name?: string;
};
/** Native AE 26 RIFX with shape layers. Coordinates are in a 1280 by 720 viewBox.
 *  The exported comp is 1920 by 1080 at AE's 59.94 preset. */
export declare function writeAep(clip: Clip, o?: WriteOptions): Promise<Uint8Array<ArrayBuffer>>;
