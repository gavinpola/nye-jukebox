// Spotify, in two halves.
// Search uses the web API (one "Agree" click, no secret stored). So does starting and lining up songs,
// because asking the app directly pulls its window in front of the TV page.
// Everything else (where the song is, volume, pause, next) talks to the Spotify app on this Mac: instant, no API quota.
import { execFile } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const TOKEN_URL = 'https://accounts.spotify.com/api/token';
const b64 = (buf) => buf.toString('base64url');

export class Search {
  constructor({ clientId, redirect, file }) {
    Object.assign(this, { clientId, redirect, file, cache: new Map(), waitUntil: 0, pending: null });
    try { this.token = JSON.parse(readFileSync(file, 'utf8')); } catch { this.token = null; }
  }
  get connected() { return !!this.token?.refresh; }

  loginUrl() {
    const verifier = b64(randomBytes(48));
    const state = b64(randomBytes(16));
    this.pending = { verifier, state };
    return 'https://accounts.spotify.com/authorize?' + new URLSearchParams({
      client_id: this.clientId, response_type: 'code', scope: 'user-modify-playback-state', redirect_uri: this.redirect, state,
      code_challenge_method: 'S256', code_challenge: b64(createHash('sha256').update(verifier).digest()),
    });
  }
  async finishLogin(code, state) {
    if (!this.pending || state !== this.pending.state) throw new Error('This sign in link expired');
    const { verifier } = this.pending;
    this.pending = null;
    await this.#grant({ grant_type: 'authorization_code', code, redirect_uri: this.redirect, code_verifier: verifier });
  }
  async #grant(body) {
    const r = await fetch(TOKEN_URL, { method: 'POST', body: new URLSearchParams({ ...body, client_id: this.clientId }), signal: AbortSignal.timeout(8000) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      if (j.error === 'invalid_grant' && body.grant_type === 'refresh_token') this.token = null;
      throw new Error(j.error_description || j.error || `Spotify said ${r.status}`);
    }
    this.token = { access: j.access_token, refresh: j.refresh_token || this.token?.refresh, until: Date.now() + (j.expires_in - 120) * 1000, scope: j.scope ?? this.token?.scope ?? '' };
    writeFileSync(this.file, JSON.stringify(this.token), { mode: 0o600 });
  }
  async #access() {
    if (!this.token) throw new Error('not connected');
    if (Date.now() > this.token.until) {
      this.refreshing ||= this.#grant({ grant_type: 'refresh_token', refresh_token: this.token.refresh }).finally(() => (this.refreshing = null));
      await this.refreshing;
    }
    return this.token.access;
  }

  get canPlay() { return this.connected && (this.token.scope || '').includes('user-modify-playback-state'); }
  /** Player commands: start a song, or line one up. */
  async command(method, path, body) {
    const r = await fetch(`https://api.spotify.com/v1/me/player/${path}`, {
      method, headers: { authorization: `Bearer ${await this.#access()}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(3000),
    });
    if (!r.ok) throw new Error(`Spotify ${path.split('?')[0]} ${r.status}: ${(await r.text()).slice(0, 160)}`);
  }

  async find(q, limit = 10) {
    const key = `${limit}:${q.toLowerCase()}`;
    if (this.cache.has(key)) return this.cache.get(key);
    if (Date.now() < this.waitUntil) throw new Error('busy');
    const job = this.#find(q, limit);
    this.cache.set(key, job); // two phones typing the same thing share one request
    job.catch(() => this.cache.delete(key));
    if (this.cache.size > 3000) this.cache.delete(this.cache.keys().next().value);
    return job;
  }
  async #find(q, limit) {
    const r = await fetch('https://api.spotify.com/v1/search?' + new URLSearchParams({ q, type: 'track', limit }), {
      headers: { authorization: `Bearer ${await this.#access()}` }, signal: AbortSignal.timeout(8000),
    });
    if (r.status === 429) {
      this.waitUntil = Date.now() + Math.min(Number(r.headers.get('retry-after')) || 5, 600) * 1000;
      console.error('Spotify search limit:', (await r.text()).slice(0, 200), 'retry-after', r.headers.get('retry-after'));
      throw new Error('busy');
    }
    if (!r.ok) throw new Error(`Spotify search ${r.status}: ${(await r.text()).slice(0, 200)}`);
    const seen = new Set();
    return (await r.json()).tracks.items.filter(Boolean).map(toTrack).filter((t) => {
      const k = `${t.title}|${t.artist}`.toLowerCase();
      return !seen.has(k) && seen.add(k);
    });
  }
}

const toTrack = (t) => ({
  id: t.id, title: t.name, artist: t.artists.map((a) => a.name).join(', '), ms: t.duration_ms,
  art: t.album.images[0]?.url || '', thumb: (t.album.images.find((i) => i.width <= 300) || t.album.images[0])?.url || '',
});

const osa = (script) => new Promise((ok, no) =>
  execFile('/usr/bin/osascript', ['-e', script], { timeout: 9000 }, (e, out, err) => (e ? no(new Error(err || e.message)) : ok(out.trim()))));

const ID = /^[A-Za-z0-9]{10,40}$/;
const READ = `if application "Spotify" is not running then return "off"
tell application "Spotify"
  set v to sound volume
  try
    set t to current track
    return (player state as string) & linefeed & v & linefeed & (id of t) & linefeed & (player position) & linefeed & (duration of t) & linefeed & (name of t) & linefeed & (artist of t) & linefeed & (artwork url of t)
  on error
    return "stopped" & linefeed & v
  end try
end tell`;

export class MacPlayer {
  constructor(api = null) { this.api = api; }
  get canLine() { return !!this.api?.canPlay; }
  /** Put a song next in Spotify's own queue, so Spotify blends into it. */
  async lineUp(id) {
    if (!ID.test(id)) throw new Error('bad track id');
    await this.api.command('POST', `queue?uri=spotify%3Atrack%3A${id}`);
  }
  /** Go to the lined up song. */
  next(volume = null) { return osa(`tell application "Spotify"\n next track\n ${volume === null ? '' : `set sound volume to ${Math.round(volume)}`}\nend tell`); }
  async read() {
    const [state, vol, uri = '', pos = '0', ms = '0', title = '', artist = '', art = ''] = (await osa(READ)).split('\n');
    return { state, vol: Number(vol) || 0, id: uri.split(':').pop(), pos: Number(pos.replace(',', '.')) * 1000, ms: Number(ms), title, artist, art };
  }
  /** Start a song. `volume` puts the sound back after a fade; `rise` eases it in over half a second instead of all at once. */
  async play(id, volume = null, rise = false) {
    if (!ID.test(id)) throw new Error('bad track id');
    const steps = volume === null ? [] : rise ? [0.45, 0.65, 0.85, 1].map((k) => Math.round(volume * k)) : [Math.round(volume)];
    let direct = `play track "spotify:track:${id}"`;
    if (this.canLine) {
      try { await this.api.command('PUT', 'play', { uris: [`spotify:track:${id}`] }); direct = ''; }
      catch (e) { console.error(e.message, '(asking the app instead)'); }
    }
    if (!direct && !steps.length) return;
    return osa(`tell application "Spotify"
  ${direct}
  repeat with v in {${steps}}
    set sound volume to v
    delay 0.12
  end repeat
end tell`);
  }
  /** Fade one song down. Stops early if it is paused or changes. */
  fade(id, from, to, ms) {
    if (!ID.test(id)) return;
    const n = Math.max(4, Math.round(ms / 160));
    const steps = Array.from({ length: n }, (_, i) => Math.round(to + (from - to) * Math.cos(((i + 1) / n) * Math.PI / 2)));
    return osa(`tell application "Spotify"
  repeat with v in {${steps}}
    if player state is not playing or (id of current track) does not end with "${id}" then exit repeat
    set sound volume to v
    delay 0.13
  end repeat
end tell`);
  }
  pause() { return osa('tell application "Spotify" to pause'); }
  resume() { return osa('tell application "Spotify" to play'); }
  volume(v) { return osa(`tell application "Spotify" to set sound volume to ${Math.round(v)}`); }
}

/** A silent stand-in for tests and the demo. */
export class FakePlayer {
  constructor(speed = 1) { Object.assign(this, { s: { state: 'stopped', vol: 80, id: '', pos: 0, ms: 0 }, at: Date.now(), speed, log: [], lookup: () => null, canLine: false, lined: [], crossfade: 0 }); }
  async read() {
    const n = Date.now();
    if (this.s.state === 'playing') this.s.pos += (n - this.at) * this.speed;
    this.at = n;
    if (this.lined.length && this.s.state === 'playing' && this.s.pos >= this.s.ms - this.crossfade) await this.next();
    if (this.s.ms && this.s.pos >= this.s.ms) Object.assign(this.s, { state: 'paused', pos: 0 });
    return { ...this.s, title: '', artist: '', art: '' };
  }
  async fade(id, from, to, ms) { await new Promise((r) => setTimeout(r, ms)); if (this.s.state === 'playing') this.s.vol = to; }
  async play(id, volume = null) { if (volume !== null) this.s.vol = Math.round(volume); this.at = Date.now(); this.s = { ...this.s, state: 'playing', id, pos: 0, ms: this.lookup(id)?.ms || 200000 }; this.log.push([this.at, id]); }
  async lineUp(id) { this.lined.push(id); }
  async next(volume = null) { const id = this.lined.shift(); if (id) await this.play(id, volume); }
  async pause() { await this.read(); this.s.state = 'paused'; }
  async resume() { await this.read(); this.s.state = 'playing'; }
  async volume(v) { this.s.vol = Math.round(v); }
}
