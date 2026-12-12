/**
 * Focused RIFX project writer for animated SVG paths. Shells come from py-aep,
 * templates.py. Geometry, property keys and timeline assembly run in TypeScript.
 */
import { silent, withAudio } from './shells.js';
import {
  type Shape,
  type Clip,
  type RenderOptions,
  pathData,
  segments,
  check,
  plan,
  yieldUI,
} from './geometry.js';
const validColor = (s: unknown) => typeof s === 'string' && /^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(s);
type Bytes = Uint8Array<ArrayBuffer>;
import { parseAep, serializeAep, type AepChunk as Chunk } from './aep-reader.js';
const utf = new TextEncoder(),
  decode = new TextDecoder();
const view = (b: Bytes) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const field = (n: Chunk, k: string) => n.children!.find((ch) => ch.tag === k || ch.list === k)!;
const child = (n: Chunk, match: string) =>
  n.children![
    1 +
      n.children!.findIndex(
        (c) => c.tag === 'tdmn' && decode.decode(c.raw).replace(/\0+$/, '') === match,
      )
  ];
const clone = <T>(n: T): T => structuredClone(n);
function rename(n: Chunk, name: string) {
  const b = utf.encode(name);
  const s = new Uint8Array(8 + b.length + (b.length % 2));
  s.set(utf.encode('Utf8'));
  view(s).setUint32(4, b.length);
  s.set(b, 8);
  field(n, 'tdsn').raw = s;
}
type Timed<T> = { time: number; val: T };
function push<T>(ar: Timed<T>[], time: number, val: T) {
  const prev = ar.at(-1);
  if (prev && prev.val === val) return;
  if (prev && prev.time === time) prev.val = val;
  else ar.push({ time, val });
}
function keyData<T>(
  tdbs: Chunk,
  values: Timed<T>[],
  set?: (v: DataView, at: number, val: T) => void,
) {
  const l = field(tdbs, 'list'),
    h = view(field(l, 'lhd3').raw!),
    count = values.length;
  const n = Math.max(1, Math.ceil(count / 4)),
    stride = h.getUint32(16),
    d = field(l, 'ldat');
  h.setUint32(8, count);
  h.setUint32(12, n);
  h.setUint32(28, n * 4);
  const b = new Uint8Array(stride * count),
    v = view(b),
    base = d.raw!.subarray(0, stride);
  for (let j = 0; j < count; j++) {
    const a = stride * j,
      k = values[j];
    b.set(base, a);
    v.setInt32(a, k.time * 400);
    set?.(v, a, k.val);
  }
  d.raw = b;
}
type Curve = { xy: number[]; closed: boolean };
function contours(d: string, stroke: boolean): Curve[] {
  const all: Curve[] = [];
  let pos = 0,
    xy: number[] = [],
    closed = false;
  function vertex(x: number, y: number) {
    xy.push(x, y, x, y, x, y);
    pos = xy.length - 6;
  }
  function finish() {
    if (xy.length >= 12) all.push({ xy, closed: closed || !stroke });
    closed = false;
    xy = [];
  }
  for (const [cmd, ...a] of segments(d)) {
    if (cmd === 'M') {
      finish();
      vertex(a[0], a[1]);
    }
    if (cmd === 'L') vertex(a[0], a[1]);
    if (cmd === 'C') {
      xy[pos + 2] = a[0];
      xy[pos + 3] = a[1];
      xy[pos + 4] = a[2];
      xy[pos + 5] = a[3];
      vertex(a[4], a[5]);
    }
    if (cmd === 'Z') closed = true;
  }
  finish();
  // Each tuple holds the vertex, outgoing handle and the next incoming handle.
  // A line has zero handles at both ends. Correct the default incoming handles.
  for (const c of all) {
    const p = c.xy;
    for (let i = 0; i < p.length; i += 6) {
      const nxt = (i + 6) % p.length;
      if (
        p[i] === p[i + 2] &&
        p[i + 1] === p[i + 3] &&
        p[i + 4] === p[i] &&
        p[i + 5] === p[i + 1]
      ) {
        p[i + 4] = p[nxt];
        p[i + 5] = p[nxt + 1];
      }
    }
  }
  if (stroke || all.length < 2) return all;
  // Close each contour and traverse each bridge in both directions. The
  // even-odd fill cancels these bridges and preserves counters and holes.
  const out: Curve[] = [];
  let acc: number[] = [];
  for (const { xy: q } of all) {
    if (acc.length + q.length > 5400 && acc.length) {
      out.push({ xy: acc, closed: true });
      acc = [];
    }
    const ox = acc.length ? acc[0] : q[0],
      oy = acc.length ? acc[1] : q[1];
    if (acc.length) acc.push(ox, oy, ox, oy, q[0], q[1]);
    for (const val of q) acc.push(val);
    acc.push(q[0], q[1], q[0], q[1], ox, oy);
  }
  if (acc.length) out.push({ xy: acc, closed: true });
  return out;
}
function shapeChunk(base: Chunk, curve: Curve): Chunk {
  const n = clone(base),
    header = view(field(n, 'shph').raw!);
  const l = field(n, 'list'),
    h = view(field(l, 'lhd3').raw!),
    p = curve.xy;
  header.setUint8(3, curve.closed ? 1 : 9);
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (let i = 0; i < p.length; i += 2) {
    x0 = Math.min(x0, p[i]);
    x1 = Math.max(x1, p[i]);
    y0 = Math.min(y0, p[i + 1]);
    y1 = Math.max(y1, p[i + 1]);
  }
  header.setFloat32(4, x0 * 1.5 - 960);
  header.setFloat32(8, y0 * 1.5 - 540);
  header.setFloat32(12, x1 * 1.5 - 960);
  header.setFloat32(16, y1 * 1.5 - 540);
  const count = p.length / 6;
  h.setUint32(8, 3 * count);
  h.setUint32(12, count);
  h.setUint32(28, 4 * count);
  const b = new Uint8Array(4 * p.length),
    v = view(b);
  for (let j = 0; j < p.length; j += 2) {
    v.setFloat32(j * 4, (p[j] - x0) / (x1 - x0 || 1));
    v.setFloat32(j * 4 + 4, (p[j + 1] - y0) / (y1 - y0 || 1));
  }
  field(l, 'ldat').raw = b;
  return n;
}
type Track = {
  stroke: boolean;
  paths: Timed<Chunk>[];
  colors: Timed<string>[];
  alpha: Timed<number>[];
  width: Timed<number>[];
  prev?: string;
  active: boolean;
};
function buildGroup(prototype: Chunk, t: Track, idx: number) {
  const g = clone(prototype),
    inner = child(g, 'ADBE Vectors Group'),
    key = t.stroke ? 'Stroke' : 'Fill';
  rename(g, (t.stroke ? 'Line ' : 'Fill ') + String(idx + 1).padStart(2, '0'));
  const path = child(child(inner, 'ADBE Vector Shape - Group'), 'ADBE Vector Shape');
  keyData(field(path, 'tdbs'), t.paths);
  field(path, 'omks').children = t.paths.map((k) => k.val);
  const paint = child(inner, 'ADBE Vector Graphic - ' + key);
  keyData(child(paint, 'ADBE Vector ' + key + ' Color'), t.colors, (v, at, val) => {
    for (let j = 0; j < 3; j++)
      v.setFloat64(at + 64 + 8 * j, parseInt(val.slice(2 * j, 2 * j + 2), 16));
  });
  keyData(child(paint, 'ADBE Vector ' + key + ' Opacity'), t.alpha, (v, at, val) =>
    v.setFloat64(at + 8, val),
  );
  if (t.stroke)
    keyData(child(paint, 'ADBE Vector Stroke Width'), t.width, (v, at, val) =>
      v.setFloat64(at + 8, val),
    );
  return g;
}
function timing(layer: Chunk, from: number, end: number) {
  const v = view(field(layer, 'ldta').raw!);
  v.setInt32(20, from * 400);
  v.setUint32(24, 23976);
  v.setInt32(28, end * 400);
  v.setUint32(32, 23976);
}
function packLayer(layer: Chunk, id: number, name: string, from: number, end: number) {
  const bytes = field(layer, 'ldta').raw!;
  const v = view(bytes);
  v.setUint32(0, id);
  timing(layer, from, end);
  bytes.fill(0, 64, 96);
  const b = utf.encode(name);
  utf.encodeInto(name, bytes.subarray(64, 95));
  field(layer, 'Utf8').raw = b;
  bytes[61] = [8, 14, 11, 9, 12, 10][id % 6];
}
const contents = (layer: Chunk) => child(field(layer, 'tdgp'), 'ADBE Root Vectors Group');
function unpack(s: string) {
  return parseAep(Uint8Array.from(atob(s), (c) => c.charCodeAt(0))).root;
}
function project(s: string) {
  const root = unpack(s),
    fold = field(root, 'Fold'),
    item = fold.children!.find(
      (n) => n.list === 'Item' && n.children!.some((c) => c.tag === 'cdta'),
    )!;
  const layers = item.children!.filter((c) => c.list === 'Layr'),
    [proto, bg, sound] = layers;
  const core = contents(proto),
    [, , tag, fill, , stroke] = core.children!;
  const example = field(
    field(
      child(
        child(child(fill, 'ADBE Vectors Group'), 'ADBE Vector Shape - Group'),
        'ADBE Vector Shape',
      ),
      'omks',
    ),
    'shap',
  );
  return { root, item, proto, bg, sound, example, tag, stroke, fill, fold };
}
function solid(p: Shape[0]): [string, number] {
  const stops = typeof p === 'string' ? [p] : (p.at(-1) as string[]);
  const values = [0, 0, 0];
  let alpha = 0;
  for (const color of stops) {
    const a = color.length === 8 ? parseInt(color.slice(6), 16) / 255 : 1;
    alpha += a;
    for (let j = 0; j < 3; j++) values[j] += a * parseInt(color.slice(j * 2, j * 2 + 2), 16);
  }
  return [
    values
      .map((v) =>
        Math.round(v / (alpha || 1))
          .toString(16)
          .padStart(2, '0'),
      )
      .join(''),
    alpha / stops.length,
  ];
}
export type WriteOptions = RenderOptions & { soundtrackSamples?: number; name?: string };
/** Native AE 26 RIFX with shape layers. Coordinates are in a 1280 by 720 viewBox.
 *  The exported comp is 1920 by 1080 at AE's 59.94 preset. */
export async function writeAep(clip: Clip, o: WriteOptions = {}): Promise<Uint8Array<ArrayBuffer>> {
  check(o);
  if (
    o.soundtrackSamples !== undefined &&
    (!Number.isInteger(o.soundtrackSamples) ||
      o.soundtrackSamples < 1 ||
      o.soundtrackSamples > 0xffffffff)
  )
    throw RangeError('Invalid soundtrack sample count.');
  const { root, item, proto, bg, sound, example, tag, stroke, fill, fold } = project(
    o.soundtrackSamples ? withAudio : silent,
  );
  const aeRate = 23976 / 400,
    schedule = plan(clip);
  if (!schedule.length) throw Error('No export frames');
  const total = Math.max(1, Math.round((schedule.at(-1)!.end * aeRate) / clip.fps));
  if (!Number.isSafeInteger(total) || total > Math.floor(0x7fffffff / 400))
    throw RangeError('Timeline exceeds the supported duration.');
  const cdta = view(field(item, 'cdta').raw!);
  cdta.setUint32(44, total * 400);
  cdta.setUint32(48, 23976);
  field(item, 'Utf8').raw = utf.encode(o.name?.trim() || 'Animation');
  timing(bg, 0, total);
  if (sound && o.soundtrackSamples) {
    timing(sound, 0, total);
    const source = fold.children!.find((n) => n.list === 'Item' && n !== item)!;
    const pin = field(source, 'Pin '),
      v = view(field(pin, 'sspc').raw!);
    v.setUint32(38, o.soundtrackSamples);
    v.setUint32(42, 44100);
    const link = field(field(pin, 'Als2'), 'alas'),
      alias = JSON.parse(decode.decode(link.raw));
    alias.fullpath = '/Soundtrack.wav';
    link.raw = utf.encode(JSON.stringify(alias));
  }
  const head = view(field(root, 'head').raw!),
    layerId = view(field(proto, 'ldta').raw!).getUint32(0);
  const layers: Chunk[] = [];
  for (const range of schedule) {
    const from = Math.round((range.from * aeRate) / clip.fps),
      end = range === schedule.at(-1) ? total : Math.round((range.end * aeRate) / clip.fps);
    if (end <= from) continue;
    const layer = clone(proto),
      idx = layers.length,
      name = String(idx + 1).padStart(2, '0') + '  ' + range.s.title;
    packLayer(layer, layerId + idx, name, from, end);
    const tracks = new Map<number, Track>();
    let prevSource = -1;
    for (let t = from; t < end; t++) {
      check(o);
      if (t % 12 === 0 || t === from) {
        o.progress?.(t / total);
        await yieldUI();
      }
      const source = range.source(Math.max(range.from, Math.floor((t * clip.fps) / aeRate + 1e-7)));
      if (source === prevSource) continue;
      prevSource = source;
      const [paper, ...shapes] = await clip.frame(source);
      if (!Array.isArray(paper) || paper.length === 0 || !paper.every(validColor))
        throw TypeError('Invalid paper colors at frame ' + source);
      const used = new Set<number>();
      function add(index: number, shape: Shape) {
        const [p, d, sw = 0, op = 1] = shape;
        const stops = typeof p === 'string' ? [p] : p.at(-1);
        if (
          !Array.isArray(stops) ||
          !stops.length ||
          !stops.every(validColor) ||
          !Number.isFinite(op) ||
          op < 0 ||
          op > 1 ||
          !Number.isFinite(sw) ||
          sw < 0
        )
          throw TypeError('Invalid paint at frame ' + source);
        if (
          typeof d !== 'string' &&
          (!Array.isArray(d) ||
            ![3, 4, 5, 7].includes(d.length) ||
            !d.every(Number.isFinite) ||
            (d.length === 7 && (!Number.isInteger(d[5]) || d[5] < 1 || d[5] > 4096)))
        )
          throw TypeError('Invalid geometry at frame ' + source);
        const [color, a] = solid(p);
        if (!op || !a) return;
        const stroke = sw > 0,
          slot = index * 10000 + (stroke ? 5000 : 0),
          prev = tracks.get(slot);
        const geometry = typeof d === 'string' ? d : JSON.stringify(d);
        if (!geometry) return;
        const same = prev?.prev === geometry;
        const curves = same ? null : contours(pathData(d), stroke);
        for (let k = 0; k < (curves?.length ?? 5000); k++) {
          const id = slot + k;
          if (!curves && !tracks.has(id)) break;
          let track = tracks.get(id);
          if (!track) {
            track = { stroke, paths: [], colors: [], width: [], alpha: [], active: false };
            tracks.set(id, track);
            if (t > from) push(track.alpha, from, 0);
          }
          if (!curves && track.prev !== geometry) break;
          if (curves && track.prev !== geometry)
            push(track.paths, t, shapeChunk(example, curves[k]));
          track.prev = geometry;
          track.active = true;
          used.add(id);
          push(track.colors, t, color);
          push(track.alpha, t, Math.round(op * a * 10000) / 100);
          if (stroke) push(track.width, t, sw * 1.5);
        }
      }
      if (paper[0] !== 'ededed' || paper.at(-1) !== 'd4d4d4') {
        const diff = (parseInt(paper.at(-1)!.slice(0, 2), 16) - 212) / 43;
        const isGray = paper.every(
          (c) => c.slice(0, 2) === c.slice(2, 4) && c.slice(0, 2) === c.slice(4),
        );
        add(
          0,
          isGray && diff > 0
            ? ['ffffff', [0, 0, 1280, 720], 0, Math.min(diff, 1)]
            : [
                [640, 360, 735, paper],
                [0, 0, 1280, 720],
              ],
        );
      }
      for (let i = 0; i < shapes.length; i++) add(i + 1, shapes[i]);
      for (const [id, tr] of tracks)
        if (tr.active && !used.has(id)) {
          push(tr.alpha, t, 0);
          tr.active = false;
        }
    }
    const inner = contents(layer),
      chain = inner.children!,
      props: Chunk[] = [];
    const sorted = [...tracks.entries()].sort((a, b) => b[0] - a[0]);
    for (const [, tr] of sorted) {
      props.push(tag, buildGroup(tr.stroke ? stroke : fill, tr, props.length / 2));
    }
    inner.children = [chain[0], chain[1], ...props, chain.at(-1)!];
    layers.push(layer);
  }
  head.setUint32(12, layerId + layers.length);
  const list = item.children!;
  list.splice(list.indexOf(proto), 1, ...layers);
  check(o);
  const bytes = serializeAep({ root, trailer: new Uint8Array() });
  o.progress?.(1);
  return bytes;
}
