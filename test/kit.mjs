import assert from 'node:assert/strict';
import { parseAep, serializeAep } from 'aep-kit/reader';
import { writeAep } from 'aep-kit';
function chunk(code, body, pad = 0) {
  const size = Buffer.alloc(4);
  size.writeUInt32BE(body.length);
  return Buffer.concat([Buffer.from(code), size, body, Buffer.alloc(body.length % 2, pad)]);
}
const text = chunk('LIST', Buffer.from('btdk /98 << /0 11 >> '), 91);
const layer = chunk(
  'LIST',
  Buffer.concat([Buffer.from('Layr'), text, chunk('odd!', Buffer.from('abc'), 77)]),
);
const cookie = Buffer.from('<?xpacket begin=""?>test<?xpacket end="w"?>');
const rifx = (body) => chunk('RIFX', Buffer.concat([Buffer.from('Egg!'), body]));
const project = Buffer.concat([rifx(layer), cookie]);
const window = Buffer.concat([Buffer.alloc(5), project, Buffer.from('tail')]).subarray(
  5,
  5 + project.length,
);
const result = parseAep(window);
assert.equal(result.textBlocks, 1);
assert.equal(result.chunkCount, 4);
assert.deepEqual(Buffer.from(result.trailer), cookie);
assert.deepEqual(Buffer.from(serializeAep(result)), project);
assert.throws(() => parseAep(rifx(Buffer.from('LIST\0\0\0\x09abcd'))), /exceeds its parent/);
assert.throws(() => parseAep(rifx(Buffer.from('abc'))), /Truncated/);
assert.throws(() => parseAep(rifx(chunk('LIST', Buffer.from('xx')))), /Missing list type/);
assert.throws(() => parseAep(Buffer.alloc(32)), /RIFX/);
const animation = await writeAep(
  {
    fps: 60000 / 1001,
    scenes: [{ title: 'Line', from: 0, to: 3 }],
    frame: () => [
      ['ededed', 'd4d4d4'],
      ['ffeebb', [100, 200, 23]],
    ],
  },
  { name: 'Test' },
);
const metadata = parseAep(animation.buffer);
const c = metadata.compositions[0];
assert.equal(c.name, 'Test');
assert.equal(c.layers.length, 2);
assert.equal(c.width, 1920);
assert.equal(c.height, 1080);
assert.equal(Math.round(c.fps * c.duration), 4);
assert.deepEqual(serializeAep(metadata), animation);
console.log('Passed text payload, padding, XMP, bounds, subarray, composition and writer checks.');
import { renameLayer, renameComposition } from 'aep-kit';
renameLayer(metadata, 0, 0, 'Café • 曲線');
renameComposition(metadata, 0, 'Opening');
const edited = parseAep(serializeAep(metadata));
assert.equal(edited.compositions[0].name, 'Opening');
assert.equal(edited.compositions[0].layers[0].name, 'Café • 曲線');
assert.throws(() => renameLayer(metadata, 0, 8, 'Missing'), RangeError);
assert.throws(() => renameComposition(metadata, 0, ''));
const clip = {
  fps: 30,
  scenes: [{ title: 'Path', from: 0, to: 2 }],
  frame: (i) => [
    ['ededed', 'd4d4d4'],
    ['ff0044', 'M0 0L' + (i + 2) + ' 50', 4],
  ],
};
const linked = parseAep(await writeAep(clip, { soundtrackSamples: 4410 }));
assert.equal(linked.compositions[0].layers.length, 3);
await assert.rejects(writeAep(clip, { signal: AbortSignal.abort() }), { name: 'AbortError' });
await assert.rejects(writeAep({ ...clip, frame: () => [['bad']] }), /Invalid paper/);
console.log('Passed rename, linked audio, abort and validation checks.');
