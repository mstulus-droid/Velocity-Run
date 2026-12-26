// Reduce triangle meshes with meshoptimizer, keeping their normals and texture places.
// Called by pack-real.py: node simplify-real.mjs <in.bin> <out.bin>
// Needs `npm i meshoptimizer` in the folder named by MESHOPT_DIR.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

const req = createRequire(join(process.env.MESHOPT_DIR, 'x.js'));
const { MeshoptSimplifier: S } = await import(pathToFileURL(req.resolve('meshoptimizer')));
await S.ready;
const file = readFileSync(process.argv[2]), buf = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), head = new DataView(buf);
const out = [];
let at = 4;
for (let k = head.getUint32(0, true); k > 0; k--) {
  const [V, I, target] = [0, 4, 8].map((o) => head.getUint32(at + o, true)); at += 12;
  const pos = new Float32Array(buf, at, V * 3); at += V * 12;
  const att = new Float32Array(buf, at, V * 5); at += V * 20;      // normal, uv
  let idx = new Uint32Array(buf, at, I); at += I * 4;
  // first keeping every edge between smooth areas; where that does not get far enough, across them
  for (const [far, ...more] of [[0.02], [0.06, 'Permissive'], [0.2, 'Permissive']]) {
    if (target < idx.length * 0.95) [idx] = S.simplifyWithAttributes(idx, pos, 3, att, 5, [0.5, 0.5, 0.5, 1, 1], null, Math.floor(target / 3) * 3, far, ['Prune', ...more]);
  }
  out.push(idx.length);
  for (const i of idx) out.push(i);
}
writeFileSync(process.argv[3], Buffer.from(new Uint32Array(out).buffer));
