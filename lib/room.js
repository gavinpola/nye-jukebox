// The room: queue, votes, midnight race. Pure state, no network, no clock of its own.

export const COLORS = ['#FF5A3C', '#3D7BFF', '#FFB020', '#9B5CFF', '#3DE6A8', '#FF4FA3', '#22D3EE'];
export const MAX_WAITING = 5; // songs one guest can have waiting at once
export const REPEAT_MS = 60 * 60 * 1000; // a song can come back after an hour

export function newRoom() {
  return {
    guests: {}, // id -> color index
    queue: [], // { track, votes: [guest], by, at }
    midnight: [], // { track, votes: [guest], at }
    now: null, // { track, by, votes, kind }
    history: [], // { id, at }
    backupAt: 0,
    started: false,
    midnightDone: false,
    winner: null, // locked midnight song
    baseVolume: null, // set while fading, so a restart can put it back
  };
}

export function join(room, guest) {
  if (!(guest in room.guests)) room.guests[guest] = Object.keys(room.guests).length;
  return colorOf(room, guest);
}

export function colorOf(room, guest) {
  const i = room.guests[guest];
  return i === undefined ? '#FFFFFF' : typeof i === 'string' ? i : COLORS[i % COLORS.length];
}

/** Any color, made to glow on black: never near black, gray or white. Hue is kept. */
export function glowing(hex) {
  const c = [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16) / 255), hi = Math.max(...c), lo = Math.min(...c);
  if (hi - lo < 0.02) return '#FFFFFF'; // black, gray and white have no hue to brighten: plain white light
  const sat = Math.max((hi - lo) / hi, 0.5), top = Math.max(hi, 0.85);
  return '#' + c.map((x) => Math.round(255 * top * (1 - sat * (hi - x) / (hi - lo))).toString(16).padStart(2, '0')).join('').toUpperCase();
}

/** A guest picks a color: one of ours by number, or any "#rrggbb". Their votes and fireworks follow. */
export function recolor(room, guest, i) {
  if (typeof i === 'string' && /^#[0-9a-f]{6}$/i.test(i)) { room.guests[guest] = glowing(i); return { ok: true }; }
  if (!Number.isInteger(i) || i < 0 || i >= COLORS.length) return { ok: false, why: 'Pick another color' };
  room.guests[guest] = i;
  return { ok: true };
}

const byVotes = (a, b) => b.votes.length - a.votes.length || a.at - b.at;
export const sameSong = (a, b) =>
  a.id === b.id || (norm(a.title) === norm(b.title) && norm(a.artist) === norm(b.artist));
// "Mr. Brightside - 2004 Remaster" and "Mr. Brightside" are the same song to a party.
export const norm = (s) => s.toLowerCase().split(' - ')[0].replace(/\((feat|with)[^)]*\)/g, '').replace(/[^\p{L}\p{N}]/gu, '');

export function sortedQueue(room) { return [...room.queue].sort(byVotes); }
export function sortedMidnight(room) { return [...room.midnight].sort(byVotes); }

/** Add a song. Adding something already waiting is a vote for it. */
export function add(room, guest, track, now) {
  const there = room.queue.find((q) => sameSong(q.track, track));
  if (there) {
    if (!there.votes.includes(guest)) there.votes.push(guest);
    return { ok: true, id: there.track.id, place: placeOf(room, there) };
  }
  if (room.now && sameSong(room.now.track, track)) return { ok: false, why: "It's playing right now" };
  if (room.history.some((h) => sameSong(h, track) && now - h.at < REPEAT_MS)) return { ok: false, why: 'We just played that' };
  if (room.queue.filter((q) => q.by === guest).length >= MAX_WAITING) return { ok: false, why: `${MAX_WAITING} of yours are waiting. Let one play first` };
  const item = { track, votes: [guest], by: guest, at: now };
  room.queue.push(item);
  return { ok: true, id: track.id, place: placeOf(room, item) };
}
const placeOf = (room, item) => sortedQueue(room).indexOf(item) + 1;

/** One vote per person per song. `on` says what the guest wants, so a double tap or a retry cannot flip it twice. */
export function vote(room, guest, id, on) {
  const item = room.queue.find((q) => q.track.id === id);
  if (!item) return { ok: false, why: 'That one already played' };
  item.votes = item.votes.filter((g) => g !== guest);
  if (on) item.votes.push(guest);
  if (!item.votes.length) room.queue = room.queue.filter((q) => q !== item); // nobody wants it: this is also "undo"
  return { ok: true };
}

/** One midnight vote per person. Voting again moves it. */
export function voteMidnight(room, guest, track, on, now) {
  if (room.midnightDone || room.winner) return { ok: false, why: 'The midnight song is locked in' };
  for (const m of room.midnight) m.votes = m.votes.filter((g) => g !== guest);
  if (on) {
    let item = room.midnight.find((m) => sameSong(m.track, track));
    if (!item) room.midnight.push((item = { track, votes: [], at: now }));
    item.votes.push(guest);
  }
  room.midnight = room.midnight.filter((m) => m.votes.length);
  return { ok: true };
}

export function remove(room, list, id) {
  if (list === 'midnight') room.midnight = room.midnight.filter((m) => m.track.id !== id);
  else room.queue = room.queue.filter((q) => q.track.id !== id);
}

/** Take the next song: most votes first, then the house list. Songs waiting for midnight are not used up early.
 *  `bridge` is the time left until midnight when it is close: a guest's pick would be cut off, so a long enough house song fills in. */
export function takeNext(room, backup, now, bridge = 0) {
  const top = bridge && backup.length ? null : sortedQueue(room)[0];
  if (top) {
    room.queue = room.queue.filter((q) => q !== top);
    return setNow(room, { track: top.track, by: top.by, votes: top.votes, kind: 'guest' }, now);
  }
  for (let i = 0; i < backup.length; i++) {
    const track = backup[room.backupAt++ % backup.length];
    const saved = !room.midnightDone && room.midnight.some((m) => sameSong(m.track, track));
    if (!saved && track.ms > bridge + 21_000 && !room.history.some((h) => sameSong(h, track) && now - h.at < 2 * REPEAT_MS)) {
      return setNow(room, { track, by: null, votes: [], kind: 'house' }, now);
    }
  }
  if (!backup.length) return null;
  return setNow(room, { track: backup[room.backupAt++ % backup.length], by: null, votes: [], kind: 'house' }, now);
}

/** Lock the race. With no votes, `fallback` wins. */
export function lockMidnight(room, fallback) {
  if (room.winner) return room.winner;
  const [top] = sortedMidnight(room);
  room.winner = top ? { track: top.track, votes: top.votes } : fallback ? { track: fallback, votes: [] } : null;
  return room.winner;
}

export function takeMidnight(room, now) {
  room.midnightDone = true;
  if (!room.winner) return null;
  room.queue = room.queue.filter((q) => !sameSong(q.track, room.winner.track));
  return setNow(room, { ...room.winner, by: null, kind: 'midnight' }, now);
}

/** What would play next, without taking it. `take()` makes it so. */
export function peekNext(room, backup, now, bridge) {
  const trial = structuredClone(room), entry = takeNext(trial, backup, now, bridge);
  if (!entry) return null;
  return {
    ...entry,
    take(at) {
      const item = room.queue.find((q) => q.track.id === entry.track.id);
      room.queue = room.queue.filter((q) => q !== item);
      room.backupAt = trial.backupAt;
      return setNow(room, { track: entry.track, by: entry.by, votes: item?.votes || entry.votes, kind: entry.kind }, at);
    },
  };
}

export function setNow(room, entry, now) {
  room.now = entry;
  const { id, title, artist } = entry.track;
  room.history = [...room.history, { id, title, artist, at: now }].slice(-300);
  return entry;
}
