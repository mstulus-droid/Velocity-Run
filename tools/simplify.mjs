// Reduce triangle meshes with meshoptimizer, keeping their normals.
// Called by pack-cars.py: node simplify.mjs <in.json> <out.json>
// Needs `npm i meshoptimizer` in the folder named by MESHOPT_DIR.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

const req = createRequire(join(process.env.MESHOPT_DIR, 'x.js'));
const { MeshoptSimplifier: S } = await import(pathToFileURL(req.resolve('meshoptimizer')));
await S.ready;
const parts = JSON.parse(readFileSync(process.argv[2], 'utf8'));
for (const p of parts) {
  const [idx] = S.simplifyWithAttributes(
    new Uint32Array(p.idx), new Float32Array(p.pos), 3, new Float32Array(p.nor), 3, [0.6, 0.6, 0.6], null,
    Math.floor(p.target / 3) * 3, 0.05, ['Prune']);
  p.idx = [...idx]; delete p.pos; delete p.nor;
}
writeFileSync(process.argv[3], JSON.stringify(parts));
