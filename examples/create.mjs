import { writeFile, readFile } from 'node:fs/promises';
import { writeAep, parseAep, serializeAep, renameLayer } from 'aep-kit';

const bytes = await writeAep(
  {
    fps: 30,
    scenes: [{ title: 'Orbit', from: 0, to: 89 }],
    frame(i) {
      const a = (i * Math.PI) / 45;
      return [
        ['ededed', 'd4d4d4'],
        ['222222', [640, 360, 175], 5],
        ['ff344a', [640 + 175 * Math.cos(a), 360 + 175 * Math.sin(a), 40]],
      ];
    },
  },
  { name: 'Orbit' },
);

await writeFile('Orbit.aep', bytes, { flag: 'wx' });
const project = parseAep(await readFile('Orbit.aep'));
renameLayer(project, 0, 0, 'Orbiting dot');
await writeFile('Orbit-edited.aep', serializeAep(project), { flag: 'wx' });
console.log(project.compositions[0]);
