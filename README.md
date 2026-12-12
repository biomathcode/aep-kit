# aep-kit

Read and re-encode binary After Effects projects in a browser or Node.js 20+. Create new shape-layer animations from SVG path data and vector primitives. Includes ESM, CommonJS, TypeScript declarations and a browser global. No runtime dependencies or Python installation needed.

## Install

From the directory containing the downloaded archive, run `npm install ./aep-kit-0.1.0.tgz`. For an offline demo, extract the source ZIP and open **examples/browser.html**. The prebuilt browser bundle is **dist/aep-kit.global.js** and exposes `AepKit`.

## Read, rename and save

```js
import { readFile, writeFile } from 'node:fs/promises';
import { parseAep, renameLayer, renameComposition, serializeAep } from 'aep-kit';

const project = parseAep(await readFile('input.aep'));
console.table(project.compositions.map(c => ({
  name: c.name, fps: c.fps, layers: c.layers.length
})));
renameComposition(project, 0, 'Opening');
renameLayer(project, 0, 0, 'Title');
await writeFile('copy.aep', serializeAep(project), { flag: 'wx' });
```

Use `parseAep(await file.arrayBuffer())` with a browser File. For a smaller bundle import the same reader and rename helpers from `aep-kit/reader`. CommonJS users can use `const { parseAep } = require('aep-kit')`.

- `parseAep(input)` accepts a Uint8Array, Buffer or ArrayBuffer. Returns the binary chunk tree, trailer, composition index, chunk count and text block count. Duration and layer in/out points are in seconds. Unknown metadata may be null. The reader expects RIFX/Egg! and limits nesting to 256 levels and two million chunks.
- `serializeAep(project)` rebuilds a Uint8Array from the binary tree, preserving text payloads, unknown leaf data, padding and trailing XMP. A byte-identical round trip can be checked using Node's Buffer.compare.
- The rename helpers mutate the project and refresh its derived index. Indices start at zero. Records need UTF-8 name fields. New names must fit 255 UTF-8 bytes. Direct edits to the index are not serialized. Renaming does not rewrite expressions, external references or XMP. Work on copies.

## Create a project

```ts
import { writeAep, type Clip } from 'aep-kit';

const clip: Clip = {
  fps: 30,
  scenes: [{ title: 'Travel', from: 0, to: 59 }],
  frame(i) {
    return [
      ['ededed', 'd4d4d4'],
      ['222222', 'M280 360L1000 360', 4],
      ['fb3640', [280 + i * 12, 360, 85]],
    ];
  },
};
const bytes = await writeAep(clip, { name: 'Travel' });
```

Save the returned Uint8Array with Node's writeFile or a browser Blob. Run **examples/create.mjs** from an empty working folder to generate two files. The example refuses to overwrite files.

- Scene endpoints are inclusive frame indices. Optional scene speed is a positive multiplier. The frame function may be asynchronous.
- Each frame starts with background colors and continues with shapes in back-to-front order. A shape is `[paint, geometry, strokeWidth?, opacity?]`. Use six or eight hex digits without #, zero width for a fill, and opacity between zero and one.
- Geometry accepts SVG path data, `[cx, cy, radius]`, or `[x, y, width, height, cornerRadius?]` in a 1280 × 720 viewBox.
- Options include `name`, `progress(fraction)`, an AbortSignal as `signal`, and optional `soundtrackSamples` for an external 44.1 kHz stereo Soundtrack.wav. Provide the number of sample frames per channel. The WAV must be supplied separately and may require relinking.
- New files target After Effects 2026 at 1920 × 1080 and 59.94 fps. Source frames are sampled onto this timebase. There is one shape layer per scene plus a background. Animation uses hold keys. Gradients are approximated and complex compound contours may differ. Long clips use significant memory.

## Scope and verification

Experimental binary project support. The kit preserves opaque data when re-encoding but does not render arbitrary projects, evaluate expressions, edit text styles or import XML AEPX. Adobe application playback has not been verified. Test new output on copies before production use.

From the source tree run `npm ci`, `npm test`, then `npm pack`. The tests exercise opaque text blocks, padding, XMP, malformed lengths, timing, renames and generated files. To regenerate the bundled template bytes optionally install py-aep 0.21.0 and run `python scripts/templates.py` before building. Declarations use TypeScript 5.7+ typed arrays.

The project templates were generated with [py-aep](https://github.com/forticheprod/py-aep). The writer bundles [svgpath](https://github.com/fontello/svgpath). See the included third-party notices. This local package is marked UNLICENSED pending a licensing decision by its owner.
