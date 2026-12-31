// The DJ: keeps music going, and lands the midnight song on midnight.
import { lockMidnight, setNow, takeMidnight, takeNext } from './room.js';

export const LOCK_MS = Number(process.env.LOCK_MS || 60_000); // the race locks and the countdown takes over
const FADE_MS = 10_000; // the room does the counting
const LEAD_MS = 450; // Spotify needs a moment to start (measured on this Mac)
const HANDOFF_MS = 4_000; // each song's ending fades over this, then the next one comes straight in
const SKIP_MS = 700;
const BRIDGE_MS = LOCK_MS + 90_000; // a song starting this close to midnight would be cut off
const SWITCH_MS = 7_000; // how long a new song gets to start

export class DJ {
  constructor({ room, player, midnight, backup, changed, fallback }) {
    Object.assign(this, { room, player, midnight, backup, changed, fallback, live: null, readAt: 0, switching: null, fails: 0, last: null, handing: false, set: null, error: '' });
  }
  run() {
    const loop = async () => {
      try { await this.tick(); this.error = ''; }
      catch (e) { if (this.error !== e.message) console.error('player:', e.message); this.error = e.message; }
      this.timer = setTimeout(loop, this.#pace());
    };
    loop();
  }
  stop() { clearTimeout(this.timer); }
  #pace() {
    const left = this.live ? this.live.ms - this.live.pos : 9e9;
    const toMidnight = this.midnight - Date.now();
    return left < HANDOFF_MS + 4000 || (toMidnight > -3000 && toMidnight < 12_000) || this.switching ? 200 : 900;
  }
  /** Where the song is right now, for the screens. */
  position() {
    if (!this.live) return { pos: 0, playing: false };
    const playing = this.live.state === 'playing';
    return { pos: Math.min(this.live.ms, this.live.pos + (playing ? Date.now() - this.readAt : 0)), playing };
  }

  async tick() {
    await this.#midnight();
    const s = await this.player.read();
    if (s.state === 'off') Object.assign(s, { state: 'stopped', id: '', pos: 0, ms: 0 }); // playing a song reopens Spotify
    this.live = s; this.readAt = Date.now();
    const { room } = this;
    if (!room.started) return;
    if (this.handing) return; // a skip is already changing the song
    const away = this.midnight - Date.now();
    if (room.baseVolume !== null && (away < -2000 || away > FADE_MS + 2000)) { await this.player.volume(room.baseVolume); room.baseVolume = null; this.changed(); }

    if (this.switching) {
      const { id, before, at } = this.switching;
      // Spotify may swap in another release of the same song, so "a new song started" counts as ours.
      if (s.state === 'playing' && (s.id === id || s.id !== before) && s.pos < SWITCH_MS + 3000 || (s.id === id && s.state === 'paused' && s.pos > 0)) {
        this.alias = s.id; this.switching = null; this.fails = 0; this.last = s; return;
      }
      if (Date.now() - at < SWITCH_MS) return;
      return this.#stuck();
    }
    if (!room.now) return this.next();

    const mine = s.id === room.now.track.id || s.id === this.alias;
    const nearEnd = this.last && this.last.ms - this.last.pos < 13_000; // wide enough for Spotify's own crossfade
    if (mine) {
      const left = s.ms - s.pos;
      const ended = s.state !== 'playing' && s.pos < 1000 && (!this.last || this.last.pos > 1000);
      const fade = s.ms > 30_000 ? HANDOFF_MS : 0;
      // Will it run out during the last minute? Change songs as the screen changes, and leave the countdown alone.
      const early = !room.midnightDone && away > LOCK_MS && away < LOCK_MS + HANDOFF_MS + 700 && left < away + 1500;
      if (early && s.state === 'playing') return this.next(fade);
      if (ended || (s.state === 'playing' && s.ms && left < fade + 700)) return this.next(fade);
      this.last = s;
    } else if (!this.last && !s.id) {
      return this.next();
    } else if (nearEnd || s.state === 'stopped') {
      return this.next();
    } else if (s.id && s.state === 'playing') {
      // The host picked something in Spotify itself. Let it play, then carry on.
      this.alias = s.id; this.last = s;
      setNow(room, { track: { id: s.id, title: s.title, artist: s.artist, ms: s.ms, art: s.art, thumb: s.art }, by: null, votes: [], kind: 'host' }, Date.now());
      this.changed();
    }
  }

  /** Hand over to the next song. Votes count until the fade is done. */
  async next(fade = 0) {
    if (this.handing) return;
    this.handing = true;
    try { await this.#handoff(fade); } finally { this.handing = false; }
  }
  skip() {
    if (this.switching && Date.now() - this.switching.at < 1500) return; // pressed just as the song changed
    return this.next(SKIP_MS);
  }
  async #handoff(fade) {
    const left = this.midnight - Date.now();
    if (!this.room.midnightDone && left > 0 && left < Math.min(FADE_MS + 10_000, LOCK_MS)) return; // nothing new this close to midnight
    if (fade && this.live?.state === 'playing') {
      const { id } = this.live;
      this.room.baseVolume = this.#volume(); this.changed();
      await this.player.fade(id, this.room.baseVolume, 6, fade);
      const s = await this.player.read();
      if (s.id === id && s.state === 'paused' && s.pos > 1000) { // the host paused during the fade
        await this.player.volume(this.room.baseVolume); this.room.baseVolume = null;
        return;
      }
    }
    const entry = takeNext(this.room, this.backup, Date.now(), this.#bridge());
    if (!entry) return;
    this.changed();
    await this.#start(entry, 'rise');
  }
  #bridge() {
    const left = this.midnight - Date.now();
    return !this.room.midnightDone && left > 0 && left < BRIDGE_MS ? left : 0;
  }
  /** Spotify reports its volume one off from what was set, which would creep down a notch with every song. */
  #volume() {
    const v = this.live?.vol || 100;
    if (this.set === null || Math.abs(this.set - v) > 1) this.set = v;
    return this.set;
  }

  async #start(entry, how) {
    if (!entry) return;
    this.switching = { id: entry.track.id, before: this.live?.id, at: Date.now(), entry, tries: (this.switching?.entry === entry ? this.switching.tries : 0) + 1 };
    this.last = null;
    const volume = this.room.baseVolume;
    await this.player.play(entry.track.id, volume, how === 'rise');
    if (volume !== null) { this.room.baseVolume = null; this.changed(); }
  }

  /** A song would not start. Try once more, then move on. If two in a row fail it is the internet, so wait and keep the song. */
  async #stuck() {
    const { entry, tries } = this.switching;
    if (tries < 2) return this.#start(entry);
    if (++this.fails % 4 >= 2) {
      console.error('Spotify is not starting songs. Is the internet up? Retrying.');
      this.switching.tries = 0; this.switching.at = Date.now();
      return;
    }
    console.error('Skipped, would not play:', entry.track.title);
    this.switching = null;
    return this.next();
  }

  async #midnight() {
    const { room, player } = this;
    if (room.midnightDone) return;
    const left = this.midnight - Date.now();
    if (left < -LOCK_MS) { room.midnightDone = true; this.changed(); return; } // opened after midnight
    if (left <= LOCK_MS && !room.winner) { lockMidnight(room, this.fallback()); this.changed(); }
    if (!room.started) return;
    if (left <= FADE_MS && left > LEAD_MS + 1000) {
      if (room.baseVolume === null) { this.live ||= await player.read(); room.baseVolume = this.#volume(); this.changed(); }
      await player.volume(room.baseVolume * (0.15 + 0.85 * (left / FADE_MS)));
      return;
    }
    if (left <= LEAD_MS + 1000) {
      if (left > LEAD_MS) await new Promise((r) => setTimeout(r, left - LEAD_MS));
      const entry = takeMidnight(room, Date.now());
      this.changed();
      if (entry) await this.#start(entry);
      if (room.baseVolume !== null) { await player.volume(room.baseVolume); room.baseVolume = null; }
      this.changed();
    }
  }

  async toggle() { if (this.live?.state === 'playing') await this.player.pause(); else await this.player.resume(); this.live = await this.player.read(); this.readAt = Date.now(); }
}
