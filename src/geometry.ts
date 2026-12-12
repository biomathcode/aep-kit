import svgpath from 'svgpath';
export type Paint =
  string | [number, number, number, string[]] | [number, number, number, number, string[]];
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
  signal?: { throwIfAborted(): void };
};
export type Segment = [string, ...number[]];
export function segments(d: string): Segment[] {
  const p = svgpath(d).abs().unshort().unarc();
  if (p.err) throw Error(p.err);
  const result: Segment[] = [];
  p.iterate((s, _, x, y) => {
    const [cmd, ...a] = s as Segment;
    if (cmd === 'H') result.push(['L', a[0], y]);
    else if (cmd === 'V') result.push(['L', x, a[0]]);
    else if (cmd === 'Q')
      result.push([
        'C',
        (x + 2 * a[0]) / 3,
        (y + 2 * a[1]) / 3,
        (a[2] + 2 * a[0]) / 3,
        (a[3] + 2 * a[1]) / 3,
        a[2],
        a[3],
      ]);
    else if (cmd === 'Z' || cmd === 'z') result.push(['Z']);
    else result.push([cmd, ...a]);
  });
  return result;
}
export function pathData(d: Shape[1]): string {
  if (typeof d === 'string') return d;
  const [x, y, w, h, r, count, angle] = d;
  const oval = (cx: number, cy: number, a: number, b: number) =>
    'M' +
    (cx - a) +
    ' ' +
    cy +
    'a' +
    a +
    ' ' +
    b +
    ' 0 1 0 ' +
    2 * a +
    ' 0a' +
    a +
    ' ' +
    b +
    ' 0 1 0 ' +
    -2 * a +
    ' 0Z';
  if (d.length === 3) return oval(x, y, w, w);
  if (d.length === 7)
    return Array.from({ length: count }, (_, j) =>
      svgpath(oval(w, 0, h, r))
        .rotate(angle + (360 * j) / count)
        .translate(x, y)
        .round(3)
        .toString(),
    ).join('');
  const s = Math.max(0, Math.min(w / 2, h / 2, r || 0));
  if (!s) return 'M' + x + ' ' + y + 'h' + w + 'v' + h + 'h' + -w + 'Z';
  const a = 'a' + s + ' ' + s + ' 0 0 1 ';
  return (
    'M' +
    (x + s) +
    ' ' +
    y +
    'h' +
    (w - 2 * s) +
    a +
    s +
    ' ' +
    s +
    'v' +
    (h - 2 * s) +
    a +
    -s +
    ' ' +
    s +
    'h' +
    (2 * s - w) +
    a +
    -s +
    ' ' +
    -s +
    'v' +
    (2 * s - h) +
    a +
    s +
    ' ' +
    -s +
    'Z'
  );
}
export function plan(clip: Clip) {
  if (!Number.isFinite(clip.fps) || clip.fps <= 0 || clip.fps > 240 || !clip.scenes.length)
    throw Error('A frame rate and at least one scene are required.');
  let time = 0;
  return clip.scenes
    .map((s) => {
      if (
        !Number.isInteger(s.from) ||
        !Number.isInteger(s.to) ||
        s.to < s.from ||
        s.from < 0 ||
        !Number.isFinite(s.speed ?? 1) ||
        (s.speed ?? 1) <= 0
      )
        throw Error('Invalid scene range or speed.');
      const from = Math.round(time * clip.fps);
      time += (s.to + 1 - s.from) / clip.fps / (s.speed ?? 1);
      const end = Math.round(time * clip.fps);
      return {
        s,
        from,
        end,
        source: (i: number) =>
          Math.min(s.to, s.from + Math.floor((i - from) * (s.speed ?? 1) + 0.000001)),
      };
    })
    .filter((x) => x.end > x.from);
}
export function check(o: RenderOptions) {
  o.signal?.throwIfAborted();
}
export function yieldUI() {
  return new Promise<void>((r) => setTimeout(r, 0));
}
