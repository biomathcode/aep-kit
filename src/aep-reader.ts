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
const decoder = new TextDecoder();
function code(bytes: Uint8Array, pos: number) {
  return String.fromCharCode(bytes[pos], bytes[pos + 1], bytes[pos + 2], bytes[pos + 3]);
}
function direct(node: AepChunk, tag: string) {
  return node.children?.find((c) => c.tag === tag)?.raw;
}
function text(raw?: Bytes) {
  return raw ? decoder.decode(raw).split('\0', 1)[0] : '';
}
function fields(raw?: Bytes) {
  const v = raw && new DataView(raw.buffer, raw.byteOffset, raw.length);
  const u32 = (i: number) => (v && v.byteLength >= i + 4 ? v.getUint32(i) : null);
  const u16 = (i: number) => (v && v.byteLength >= i + 2 ? v.getUint16(i) : null);
  const time = (i: number, signed = true) => {
    const den = u32(i + 4);
    return den ? (signed ? v!.getInt32(i) : v!.getUint32(i)) / den : null;
  };
  return { u32, u16, time };
}
function hasText(n: AepChunk): boolean {
  return n.list === 'btdk' || !!n.children?.some(hasText);
}
function describe(items: AepChunk[]): AepComposition[] {
  const names = new Map<number, string>();
  for (const item of items) {
    const id = fields(direct(item, 'idta')).u32(16);
    if (id !== null) names.set(id, text(direct(item, 'Utf8')));
  }
  const comps: AepComposition[] = [];
  for (const item of items) {
    const meta = direct(item, 'cdta');
    if (!meta) continue;
    const c = fields(meta),
      rate = c.u32(156);
    const layers = (item.children ?? [])
      .filter((n) => n.list === 'Layr')
      .map((layer) => {
        const raw = direct(layer, 'ldta'),
          f = fields(raw),
          sourceId = f.u32(40);
        const name =
          text(direct(layer, 'Utf8')) ||
          text(raw?.subarray(64, 96)) ||
          names.get(sourceId ?? -1) ||
          '';
        return {
          id: f.u32(0),
          name,
          sourceId,
          parentId: f.u32(132),
          inPoint: f.time(20),
          outPoint: f.time(28),
          hasText: hasText(layer),
        };
      });
    comps.push({
      id: fields(direct(item, 'idta')).u32(16),
      name: text(direct(item, 'Utf8')),
      width: c.u16(140),
      height: c.u16(142),
      fps: rate === null ? null : rate / 65536,
      duration: c.time(44, false),
      layers,
    });
  }
  return comps;
}
/** Read one binary project and index its compositions. Times are in seconds. */
export function parseAep(input: ArrayBuffer | Uint8Array): AepProject {
  const bytes =
    input instanceof Uint8Array
      ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
      : new Uint8Array(input);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  if (bytes.length < 12 || code(bytes, 0) !== 'RIFX' || code(bytes, 8) !== 'Egg!')
    throw Error('Expected a binary After Effects RIFX/Egg! project.');
  let chunkCount = 0,
    textBlocks = 0;
  const items: AepChunk[] = [];
  function read(start: number, limit: number, depth: number): AepChunk {
    if (depth > 256) throw Error('Nesting limit at byte ' + start);
    if (start + 8 > limit) throw Error('Truncated chunk header at byte ' + start);
    const tag = code(bytes, start),
      size = view.getUint32(start + 4),
      end = start + 8 + size;
    if (end + (size % 2) > limit)
      throw Error(
        'Chunk ' +
          JSON.stringify(tag) +
          ' at byte ' +
          start +
          ' exceeds its parent boundary ' +
          limit,
      );
    if (++chunkCount > 2000000) throw Error('Exceeded two million chunks.');
    const node: AepChunk = { tag, size, offset: start };
    if (size % 2) node.padding = bytes[end];
    let p = start + 8;
    if (tag === 'LIST' || tag === 'RIFX') {
      if (size < 4) throw Error('Missing list type at byte ' + start);
      node.list = code(bytes, p);
      p += 4;
      if (node.list === 'Item') items.push(node);
      // btdk is a COS stream, despite the LIST header. Its first bytes are
      // often " /98 <<" and never represent a child FourCC and size.
      if (node.list === 'btdk') {
        textBlocks++;
        node.raw = bytes.slice(p, end);
      } else {
        node.children = [];
        while (p < end) {
          const child = read(p, end, depth + 1);
          node.children.push(child);
          p += 8 + child.size! + (child.size! % 2);
        }
      }
    } else node.raw = bytes.slice(p, end);
    return node;
  }
  const root = read(0, bytes.length, 0);
  const trailer = bytes.slice(8 + root.size! + (root.size! % 2));
  return { root, trailer, compositions: describe(items), chunkCount, textBlocks };
}
/** Encode the chunk tree, preserving original FourCC bytes, odd padding and XMP.
 * The composition index is descriptive. Only the binary tree drives serialization. */
export function serializeAep(project: Pick<AepProject, 'root' | 'trailer'>): Bytes {
  function measure(n: AepChunk): number {
    const data = n.children
      ? n.children.reduce((total, c) => total + measure(c), 0)
      : n.raw!.length;
    n.size = (n.list !== undefined ? 4 : 0) + data;
    if (n.size > 0xffffffff) throw Error('Chunk too large');
    return 8 + n.size + (n.size % 2);
  }
  const bytes = new Uint8Array(measure(project.root) + project.trailer.length);
  const view = new DataView(bytes.buffer);
  let p = 0;
  function writeCode(tag: string) {
    if (tag.length !== 4) throw Error('Expected a four-byte tag');
    for (let i = 0; i < 4; i++) bytes[p++] = tag.charCodeAt(i);
  }
  function write(n: AepChunk) {
    writeCode(n.tag);
    view.setUint32(p, n.size!);
    p += 4;
    if (n.list !== undefined) writeCode(n.list);
    if (n.children) n.children.forEach(write);
    else {
      bytes.set(n.raw!, p);
      p += n.raw!.length;
    }
    if (n.size! % 2) bytes[p++] = n.padding ?? 0;
  }
  write(project.root);
  bytes.set(project.trailer, p);
  return bytes;
}

/** Update project names by zero-based composition and layer indices.
 * Both the binary records and the composition index are updated in place.
 * Expressions and external references are left untouched.
 */
function rename(project: AepProject, composition: number, layer: number | null, name: string) {
  if (typeof name !== 'string' || !name.trim() || name.includes('\0'))
    throw new TypeError('Expected a nonempty name without NUL characters.');
  const enc = new TextEncoder(),
    bytes = enc.encode(name);
  if (bytes.length > 255) throw new RangeError('Names may contain at most 255 UTF-8 bytes.');
  const items: AepChunk[] = [];
  function visit(n: AepChunk) {
    if (n.list === 'Item') items.push(n);
    n.children?.forEach(visit);
  }
  visit(project.root);
  const comp = items.filter((n) => direct(n, 'cdta'))[composition];
  if (!Number.isInteger(composition) || !comp) throw new RangeError('Unknown composition index.');
  const target = layer === null ? comp : comp.children?.filter((n) => n.list === 'Layr')[layer];
  if (!target || (layer !== null && !Number.isInteger(layer)))
    throw new RangeError('Unknown layer index.');
  const label = target.children?.find((n) => n.tag === 'Utf8');
  const ldta = direct(target, 'ldta');
  if (!label || (layer !== null && (!ldta || ldta.length < 96)))
    throw Error('This record has no supported UTF-8 name field.');
  if (layer !== null && ldta) {
    ldta.fill(0, 64, 96);
    enc.encodeInto(name, ldta.subarray(64, 95));
  }
  label.raw = bytes;
  label.padding = 0;
  project.compositions = describe(items);
}
export function renameComposition(project: AepProject, index: number, name: string): void {
  rename(project, index, null, name);
}
export function renameLayer(
  project: AepProject,
  compositionIndex: number,
  layerIndex: number,
  name: string,
): void {
  rename(project, compositionIndex, layerIndex, name);
}
