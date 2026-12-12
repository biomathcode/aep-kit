/** Standalone binary After Effects reader. No DOM, Python or runtime packages required. */
type Bytes = Uint8Array<ArrayBuffer>;
export interface AepChunk {
    tag: string;
    list?: string;
    children?: AepChunk[];
    /** Leaf payload, or the opaque COS bytes of a LIST:btdk text record. */
    raw?: Bytes;
    size?: number;
    padding?: number;
    offset?: number;
}
export interface AepLayer {
    id: number | null;
    name: string;
    sourceId: number | null;
    parentId: number | null;
    inPoint: number | null;
    outPoint: number | null;
    hasText: boolean;
}
export interface AepComposition {
    id: number | null;
    name: string;
    width: number | null;
    height: number | null;
    fps: number | null;
    duration: number | null;
    layers: AepLayer[];
}
export interface AepProject {
    root: AepChunk;
    /** Bytes following RIFX, typically the XMP packet. Never parsed as a chunk. */
    trailer: Bytes;
    compositions: AepComposition[];
    chunkCount: number;
    textBlocks: number;
}
/** Read one binary project and index its compositions. Times are in seconds. */
export declare function parseAep(input: ArrayBuffer | Uint8Array): AepProject;
/** Encode the chunk tree, preserving original FourCC bytes, odd padding and XMP.
 * The composition index is descriptive. Only the binary tree drives serialization. */
export declare function serializeAep(project: Pick<AepProject, 'root' | 'trailer'>): Bytes;
export declare function renameComposition(project: AepProject, index: number, name: string): void;
export declare function renameLayer(project: AepProject, compositionIndex: number, layerIndex: number, name: string): void;
export {};
