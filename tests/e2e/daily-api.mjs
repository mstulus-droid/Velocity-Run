// The board of the daily race: what it accepts and what it turns away.
// Usage, against a LOCAL server only (it writes scores and moves run times back):
//   npx wrangler d1 migrations apply velocity-run --local
//   npx wrangler pages dev . --port 8970
//   node tests/e2e/daily-api.mjs

import { execSync } from 'node:child_process';
import { today, DAILY_LEN } from '../../src/daily.js';

const HOST = process.env.API_URL ?? 'http://localhost:8970', URL_ = HOST + '/api/daily';
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(HOST)) throw new Error('local servers only');
let bad = 0;
const is = (what, got, want) => { const ok = got === want; if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', what, ok ? '' : `got ${got}, expected ${want}`); };
/** Straight into the database; the local server reloads after that, so wait for it. */
const sql = async (q) => {
  execSync(`npx wrangler d1 execute velocity-run --local --command "${q}"`, { stdio: 'pipe' });
  for (let i = 0, good = 0; i < 60 && good < 3; i++) { good = (await fetch(URL_).then((r) => r.ok, () => false)) ? good + 1 : 0; await new Promise((r) => setTimeout(r, 400)); }
};
const call = async (method, body, headers = { Origin: HOST }) => {
  const r = await fetch(URL_, { method, headers, body: body && (typeof body === 'string' ? body : JSON.stringify(body)) });
  return { status: r.status, body: await r.json() };
};
/** An honest race of `ms`: steady speed after pulling away. */
const race = (ms) => { const n = Math.round(ms / 100), v = (DAILY_LEN * 10) / (n - 10), d = []; let at = 0; for (let i = 0; i < n; i++) { at += Math.min(v, i * v * 0.05); d.push(Math.round(at)); } const k = (DAILY_LEN * 10) / at; return d.map((x) => Math.round(x * k)); };
const begin = async () => (await call('POST', { day: today() })).body.run;
const old = [], aged = () => old.pop();       // runs that started two minutes ago
const A = crypto.randomUUID(), B = crypto.randomUUID();
const time = (run, over = {}) => { const ms = over.ms ?? 70000; return { run, player: A, name: 'Sekar 1', ms, d: race(ms), ...over }; };

await sql('DELETE FROM scores; DELETE FROM runs;');
for (let i = 0; i < 15; i++) old.push(await begin());
await sql('UPDATE runs SET started = started - 120000');
is('empty board', (await call('GET')).body.top.length, 0);
is('start without Origin', (await call('POST', { day: today() }, {})).status, 403);
is('start from another site', (await call('POST', { day: today() }, { Origin: 'https://example.com' })).status, 403);
is('start for another day', (await call('POST', { day: '2020-01-01' })).status, 409);
is('unknown method', (await call('DELETE', { day: today() })).status, 405);
is('broken json', (await call('POST', '{')).status, 400);
is('huge body', (await call('PUT', JSON.stringify({ x: 'a'.repeat(70000) }))).status, 413);

is('finished sooner than the clock allows', (await call('PUT', time(await begin()))).status, 422);
is('a run nobody was given', (await call('PUT', time(crypto.randomUUID()))).status, 409);
is('impossible time', (await call('PUT', time(aged(), { ms: 20000 }))).status, 422);
is('no trace', (await call('PUT', time(aged(), { d: [] }))).status, 422);
is('trace that stops half way', (await call('PUT', time(aged(), { d: race(70000).map((x) => x >> 1) }))).status, 422);
is('trace that jumps', (await call('PUT', time(aged(), { d: race(70000).map((x, i) => (i > 300 ? Math.min(x + 4000, 50000) : x)) }))).status, 422);
is('trace that stops and shoots off', (await call('PUT', time(aged(), { d: race(70000).map((x, i) => (i < 600 ? x - (x % 90) : x)) }))).status, 422);
is('trace of texts', (await call('PUT', time(aged(), { d: race(70000).map(String) }))).status, 422);
is('markup as a name', (await call('PUT', time(aged(), { name: '<b>x</b>' }))).status, 422);
is('name too long', (await call('PUT', time(aged(), { name: 'a'.repeat(13) }))).status, 422);
is('rude name', (await call('PUT', time(aged(), { name: 'f.u.c.k' }))).status, 422);
is('player id that is none', (await call('PUT', time(aged(), { player: "x' OR 1=1" }))).status, 400);
is('nothing got in so far', (await call('GET')).body.top.length, 0);

const run = aged();
is('a bad name does not use up the run', (await call('PUT', time(run, { name: '!' }))).status, 422);
const two = await Promise.all([call('PUT', time(run)), call('PUT', time(run))]);
is('sent twice at once: one gets in', two.map((r) => r.status).sort().join(), '200,409');
is('a slower time', (await call('PUT', time(aged(), { ms: 80000 }))).body.rank, 1);
let b = (await call('GET')).body;
is('does not replace the better one', b.top[0].ms, 70000);
is('one line per player', b.count, 1);
is('somebody faster', (await call('PUT', time(aged(), { ms: 65000, player: B, name: 'Bima' }))).body.rank, 1);
b = (await call('GET')).body;
is('order', b.top.map((r) => r.name).join(), 'Bima,Sekar 1');
is('player ids are not given away', JSON.stringify(b).includes(A), false);

let last;
for (let i = 0; i < 61; i++) last = await call('POST', { day: today() });
is('too many starts', last.status, 429);
await sql('DELETE FROM scores; DELETE FROM runs;');
console.log(bad ? bad + ' failure(s)' : 'daily api OK');
process.exit(bad ? 1 : 0);
