// NYE jukebox. Two doors:
//   TV and host controls  http://127.0.0.1:2027  (this Mac only)
//   Guest phones          port 2028, reached through the public link in the QR code
import http from 'node:http';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { extname, join as path } from 'node:path';
import QRCode from 'qrcode';
import * as R from './lib/room.js';
import { DJ, LOCK_MS } from './lib/dj.js';
import { FakePlayer, MacPlayer, Search } from './lib/spotify.js';
import { HOUSE, MIDNIGHT_FALLBACK, MIDNIGHT_IDEAS } from './lib/house.js';
import { Tunnel } from './lib/tunnel.js';

try { process.loadEnvFile(path(import.meta.dirname, '.env')); } catch {}
const DEMO = process.argv.includes('--demo');
const env = process.env;
const TV_PORT = Number(env.TV_PORT || 2027), GUEST_PORT = Number(env.GUEST_PORT || 2028);
const DATA = env.DATA || path(import.meta.dirname, DEMO ? 'data/demo' : 'data');
const MIDNIGHT = env.MIDNIGHT ? new Date(env.MIDNIGHT).getTime() : new Date('2027-01-01T00:00:00-08:00').getTime();
const YEAR = Number(env.YEAR) || new Date(MIDNIGHT + 36e5).getFullYear();
if (!DEMO && !env.SPOTIFY_CLIENT_ID) { console.error('Add your Spotify Client ID to .env first. See the README.'); process.exit(1); }
mkdirSync(DATA, { recursive: true });

// ---------- state ----------
const file = path(DATA, 'room.json');
let room = R.newRoom();
if (existsSync(file)) try { room = { ...room, ...JSON.parse(readFileSync(file, 'utf8')) }; } catch { renameSync(file, `${file}.bad-${Date.now()}`); }
let version = Date.now(), saving;
function changed() {
  version++;
  saving ||= setTimeout(() => { saving = null; save(); }, 150);
}
function save() { writeFileSync(`${file}.tmp`, JSON.stringify(room)); renameSync(`${file}.tmp`, file); }

const search = new Search({ clientId: env.SPOTIFY_CLIENT_ID || '', redirect: `http://127.0.0.1:${TV_PORT}/callback`, file: path(DATA, 'token.json') });
if (DEMO) {
  const { demoSearch } = await import('./test/demo-search.js');
  search.find = demoSearch; search.token = { refresh: 'demo' };
}

// Guests can only add songs Spotify itself returned, so nobody can put their own words on the TV.
const known = new Map();
const remember = (list) => { for (const t of list) known.set(t.id, t); return list; };
remember([...room.queue, ...room.midnight].map((x) => x.track));

const backup = [];
const houseFile = path(DATA, 'house.json');
async function loadHouse() {
  if (backup.length || !search.connected) return;
  let list = [];
  try { list = JSON.parse(readFileSync(houseFile, 'utf8')); } catch {}
  if (list.length < HOUSE.length * 0.8) {
    list = [];
    for (let i = 0; i < HOUSE.length; i += 4) {
      const got = await Promise.all(HOUSE.slice(i, i + 4).map(([t, a]) => search.find(`${t} ${a}`, 10).then((r) => r.find((x) => R.norm(x.title).startsWith(R.norm(t).slice(0, 12)) && !/remix|live|karaoke|cover|sped|slowed/i.test(x.title))).catch((e) => void console.error('house:', t, e.message))));
      list.push(...got.filter(Boolean));
    }
    if (list.length) writeFileSync(houseFile, JSON.stringify(list));
  }
  backup.push(...remember(list));
  console.log(`House list: ${backup.length} songs`);
  changed();
}
const houseSong = (name) => backup.find((t) => t.title.toLowerCase().startsWith(name.toLowerCase()));

const player = DEMO ? new FakePlayer(Number(env.SPEED || 1)) : new MacPlayer(search);
if (DEMO) player.lookup = (id) => known.get(id);
const dj = new DJ({ room, player, midnight: MIDNIGHT, backup, changed, fallback: () => houseSong(MIDNIGHT_FALLBACK) || backup[0] });
const tunnel = new Tunnel(GUEST_PORT, changed, path(DATA, 'tunnel.pid'));

// ---------- what the screens see ----------
const dots = (votes) => votes.map((g) => R.colorOf(room, g));
const tidy = (t) => ({ ...t, title: t.title.replace(/\s*[([](feat|ft|with)\b[^)\]]*[)\]]/gi, '').replace(/ - .*(remaster|version|edit|mono|stereo).*$/i, '') || t.title });
const row = (x, me) => ({ ...tidy(x.track), dots: dots(x.votes).slice(0, 12), votes: x.votes.length, ...(me && { mine: x.votes.includes(me) }) });
function view(me) {
  const now = room.now && { ...tidy(room.now.track), ...dj.position(), kind: room.now.kind, dots: dots(room.now.votes || []).slice(0, 12) };
  return {
    version, clock: Date.now(), midnight: MIDNIGHT, year: YEAR, lock: LOCK_MS, started: room.started, done: room.midnightDone, now,
    queue: R.sortedQueue(room).sort((a, b) => (b.track.id === dj.lined?.track.id) - (a.track.id === dj.lined?.track.id)).slice(0, me ? 60 : 8).map((q) => row(q, me)),
    race: R.sortedMidnight(room).slice(0, me ? 40 : 5).map((m) => row(m, me)),
    winner: room.winner && { ...tidy(room.winner.track), dots: dots(room.winner.votes) },
    ...(me ? { color: R.colorOf(room, me), palette: R.COLORS } : {
      sparks,
      waiting: room.queue.length, connected: search.connected, ready: backup.length > 0, colors: [...new Set(Object.keys(room.guests).map((g) => R.colorOf(room, g)))],
      link: tunnel.link(), trouble: !search.connected ? 'Search is signed out' : dj.error ? 'Spotify is not answering' : '',
    }),
  };
}

// ---------- http ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.ttf': 'font/ttf', '.svg': 'image/svg+xml' };
const FILES = new Set(['tv.html', 'tv.js', 'phone.html', 'phone.js', 'shared.css', 'ui.js', 'fireworks.js', 'fonts/Geist-Medium.ttf', 'fonts/Geist-SemiBold.ttf', 'fonts/Geist-Bold.ttf']);
function send(res, code, body, type = 'application/json', extra = {}) {
  res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', ...extra });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
function serve(res, name) {
  if (!FILES.has(name)) return send(res, 404, 'Not found', 'text/plain');
  send(res, 200, readFileSync(path(import.meta.dirname, 'public', name)), TYPES[extname(name)], name.startsWith('fonts/') ? { 'cache-control': 'public, max-age=86400' } : {});
}
async function body(req) {
  let s = '';
  for await (const c of req) { s += c; if (s.length > 2000) throw new Error('too big'); }
  const j = JSON.parse(s || '{}');
  return j && typeof j === 'object' ? j : {};
}
const door = (handler) => http.createServer((req, res) => {
  (async () => handler(req, res, new URL(req.url, 'http://x')))().catch((e) => { if (!res.headersSent) send(res, 400, { ok: false, why: 'Something went wrong. Try again' }); if (!(e instanceof SyntaxError)) console.error(req.url.split('?')[0], e.message); });
});

const LOCAL = new Set([`127.0.0.1:${TV_PORT}`, `localhost:${TV_PORT}`]);
const tv = door(async (req, res, url) => {
  if (!LOCAL.has(req.headers.host)) return send(res, 403, 'Host only', 'text/plain');
  const p = url.pathname;
  if (req.method === 'GET') {
    if (p === '/') return serve(res, 'tv.html');
    if (p === '/state') return send(res, 200, view());
    if (p === '/qr.svg') return send(res, 200, await QRCode.toString(tunnel.link(), { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#0A0A0C', light: '#0000' } }), TYPES['.svg']);
    if (p === '/connect') return send(res, 302, '', 'text/plain', { location: search.loginUrl() });
    if (p === '/callback') {
      if (url.searchParams.get('code')) await search.finishLogin(url.searchParams.get('code'), url.searchParams.get('state'));
      loadHouse(); changed();
      return send(res, 302, '', 'text/plain', { location: '/' });
    }
    return serve(res, p.slice(1));
  }
  if (req.method !== 'POST' || req.headers['x-host'] !== '1') return send(res, 403, { ok: false });
  const b = await body(req);
  if (p === '/host/start') { room.started = true; changed(); }
  else if (p === '/host/skip') { room.started = true; await dj.skip(); }
  else if (p === '/host/toggle') await dj.toggle();
  else if (p === '/host/remove') R.remove(room, b.list, b.id);
  else return send(res, 404, { ok: false });
  changed();
  send(res, 200, { ok: true });
});

// At midnight a tap on a phone is a firework on the TV.
let sparks = [], sparkN = 0;
const sparkAt = new Map();
function spark(me) {
  const now = Date.now(), since = now - MIDNIGHT;
  if (since < -500 || since > 25_000 || now - (sparkAt.get(me) || 0) < 200) return false;
  sparkAt.set(me, now);
  sparks = [...sparks, { n: ++sparkN, color: R.colorOf(room, me) }].slice(-40);
  return true;
}

const lastSearch = new Map();
const guests = door(async (req, res, url) => {
  const p = url.pathname;
  if (req.method === 'GET' && p === '/') return serve(res, 'phone.html');
  if (req.method === 'GET' && !p.startsWith('/api/')) return p.startsWith('/tv') ? send(res, 404, 'Not found', 'text/plain') : serve(res, p.slice(1));
  const me = req.headers['x-guest'];
  if (typeof me !== 'string' || !/^[a-z0-9]{16,40}$/.test(me)) return send(res, 400, { ok: false, why: 'Reload the page' });
  if (!(me in room.guests)) { if (Object.keys(room.guests).length >= 2000) return send(res, 429, { ok: false, why: 'Full house' }); R.join(room, me); changed(); }

  if (req.method === 'GET' && p === '/api/state') return send(res, 200, view(me));
  if (req.method === 'GET' && p === '/api/ideas') {
    const list = url.searchParams.get('for') === 'midnight' ? MIDNIGHT_IDEAS.map(houseSong).filter(Boolean) : backup.filter((t) => !(room.now && R.sameSong(room.now.track, t)) && !room.history.some((h) => R.sameSong(h, t) && Date.now() - h.at < R.REPEAT_MS)).slice(0, 20);
    return send(res, 200, { ok: true, tracks: list.map(tidy) });
  }
  if (req.method === 'GET' && p === '/api/search') {
    const q = (url.searchParams.get('q') || '').trim().slice(0, 80);
    if (!q) return send(res, 200, { ok: true, tracks: [] });
    const recent = (lastSearch.get(me) || []).filter((t) => Date.now() - t < 20_000);
    if (recent.length >= 25) return send(res, 429, { ok: false, why: 'Slow down a little' });
    lastSearch.set(me, [...recent, Date.now()]);
    try { return send(res, 200, { ok: true, tracks: remember(await search.find(q)).map(tidy) }); }
    catch (e) { console.error('search:', e.message); return send(res, 503, { ok: false, why: 'Search needs a minute. Pick one of these' }); }
  }
  if (req.method !== 'POST') return send(res, 404, { ok: false });
  const b = await body(req);
  if (p === '/api/color') { const out = R.recolor(room, me, b.color); if (out.ok) changed(); return send(res, 200, { ...out, state: view(me) }); }
  if (p === '/api/spark') return send(res, 200, { ok: spark(me) });
  const track = known.get(b.id);
  if (!track) return send(res, 400, { ok: false, why: 'Search for that one again' });
  const now = Date.now();
  let out;
  if (p === '/api/add') out = R.add(room, me, track, now);
  else if (p === '/api/vote') out = b.on ? R.add(room, me, track, now) : R.vote(room, me, b.id, false); // voting for a song that was just removed brings it back
  else if (p === '/api/midnight') out = R.voteMidnight(room, me, track, !!b.on, now);
  else return send(res, 404, { ok: false });
  if (out.ok) changed();
  send(res, 200, { ...out, state: view(me) });
});

// ---------- go ----------
for (const [s, port, host] of [[tv, TV_PORT, '127.0.0.1'], [guests, GUEST_PORT, '0.0.0.0']]) {
  s.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `The jukebox is already running (port ${port}).` : e.message); process.exit(1); });
  s.keepAliveTimeout = 65_000;
  s.listen(port, host);
}
dj.run();
loadHouse().catch((e) => console.error('house:', e.message));
setInterval(() => loadHouse().catch(() => {}), 60_000);
if (!DEMO || env.TUNNEL) tunnel.start();
if (!DEMO) spawn('/usr/bin/caffeinate', ['-dims', '-w', String(process.pid)], { stdio: 'ignore' }); // keep the Mac and TV awake
console.log(`TV: http://127.0.0.1:${TV_PORT}`);

for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { save(); tunnel.stop(); process.exit(0); });
process.on('uncaughtException', (e) => { console.error('crash:', e); save(); process.exit(75); }); // the starter brings it back
process.on('unhandledRejection', (e) => console.error('missed:', e));
