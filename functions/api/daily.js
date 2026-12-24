// The board of the race of the day.
//
//   GET   the fastest twenty of today
//   POST  { day }                        a race is starting: hands out a one-time run
//   PUT   { run, player, name, ms, d }   the race is over; d = distance every 0.1 s, decimetres
//
// The race runs on the player's own device, so a determined cheat can still
// make up a believable race. What is stopped here: times without a race, races
// shorter than the clock on our side allows, impossible speeds, using one run
// twice, and writing over somebody else's time.

import { DAILY_LEN, NAME_OK, today } from '../../src/daily.js';

const TOP = 20, BODY = 64 * 1024, STARTS_PER_HOUR = 60, RUN_LIFE = 30 * 60e3;
const FASTEST = 42000;            // ms for the whole race; the best of 120 simulated ones took 48 s
const STEP = 170, JUMP = 35;      // decimetres per 0.1 s: top speed with nitro on a short cut, and how much it can change
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const RUDE = /anjing|bangsat|kontol|memek|ngentot|jancok|goblok|tolol|fuck|shit|cunt|nigg|bitch|nazi/i;

const json = (body, status = 200, cache = 'no-store') => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff' } });
const no = (error, status) => json({ error }, status);

export async function onRequest({ request, env }) {
  const handler = { GET: board, POST: start, PUT: finish }[request.method];
  if (!handler) return no('method', 405);
  try {
    if (request.method === 'GET') return await board(env);
    if (request.headers.get('Origin') !== new URL(request.url).origin) return no('origin', 403);
    if (+request.headers.get('Content-Length') > BODY) return no('size', 413);
    const text = await request.text();
    if (text.length > BODY) return no('size', 413);
    let body;
    try { body = JSON.parse(text); } catch { return no('json', 400); }
    if (!body || typeof body !== 'object') return no('json', 400);
    return await handler(env, body, request);
  } catch (e) {
    console.error('daily', e);
    return no('server', 500);
  }
}

async function board(env) {
  const day = today();
  const [top, all] = await env.DB.batch([
    env.DB.prepare('SELECT name, ms FROM scores WHERE day = ? ORDER BY ms, at LIMIT ?').bind(day, TOP),
    env.DB.prepare('SELECT COUNT(*) AS n FROM scores WHERE day = ?').bind(day),
  ]);
  return json({ day, top: top.results, count: all.results[0].n });
}

async function start(env, { day }, request) {
  const now = Date.now();
  if (day !== today(now)) return no('day', 409);
  // whoever starts too often is recognised by a scrambled address that means nothing the next day
  await env.DB.prepare('INSERT OR IGNORE INTO days (day, salt) VALUES (?, ?)').bind(day, crypto.randomUUID()).run();
  const { salt } = await env.DB.prepare('SELECT salt FROM days WHERE day = ?').bind(day).first();
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + request.headers.get('CF-Connecting-IP')));
  const who = [...new Uint8Array(hash).slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('');
  const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM runs WHERE who = ? AND started > ?').bind(who, now - 3600e3).first();
  if (n >= STARTS_PER_HOUR) return no('busy', 429);
  const run = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO runs (id, day, started, who) VALUES (?, ?, ?, ?)').bind(run, day, now, who),
    env.DB.prepare('DELETE FROM runs WHERE started < ?').bind(now - 2 * 86400e3),
    env.DB.prepare('DELETE FROM days WHERE day < ?').bind(day),
  ]);
  return json({ run, day });
}

/** Could a car have done this? */
function believable(ms, d) {
  if (!Number.isInteger(ms) || ms < FASTEST || ms > RUN_LIFE) return false;
  if (!Array.isArray(d) || Math.abs(d.length - ms / 100) > 4 || !d.every(Number.isInteger)) return false;
  if (d[0] < 0 || d[0] > 60 || d.at(-1) < DAILY_LEN * 10 - 2 * STEP) return false;
  for (let i = 1, was = 0; i < d.length; i++) {
    const step = d[i] - d[i - 1];
    if (step < 0 || step > STEP || step - was > JUMP) return false;
    was = step;
  }
  return true;
}

async function finish(env, { run, player, name, ms, d }) {
  const now = Date.now();
  if (typeof run !== 'string' || !UUID.test(run) || typeof player !== 'string' || !UUID.test(player)) return no('id', 400);
  if (typeof name !== 'string' || !NAME_OK.test(name) || RUDE.test(name.replace(/[^\p{L}\p{N}]/gu, ''))) return no('name', 422);      // the run stays good: only the name has to change
  const got = await env.DB.prepare('UPDATE runs SET used = 1 WHERE id = ? AND used = 0 RETURNING day, started').bind(run).first();
  if (!got) return no('run', 409);
  if (now - got.started < ms || now - got.started > RUN_LIFE + 60e3 || !believable(ms, d)) return no('time', 422);
  await env.DB.prepare(`INSERT INTO scores (day, player, name, ms, at) VALUES (?1, ?2, ?3, ?4, ?5)
    ON CONFLICT (day, player) DO UPDATE SET name = ?3, at = CASE WHEN ?4 < ms THEN ?5 ELSE at END, ms = MIN(ms, ?4)`).bind(got.day, player, name, ms, now).run();
  const { rank } = await env.DB.prepare('SELECT COUNT(*) + 1 AS rank FROM scores WHERE day = ?1 AND ms < (SELECT ms FROM scores WHERE day = ?1 AND player = ?2)').bind(got.day, player).first();
  return json({ rank });
}
