// Spotify's own crossfade: the next song is lined up shortly before the end.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../lib/room.js';
import { DJ } from '../lib/dj.js';
import { FakePlayer } from '../lib/spotify.js';
const song = (id, ms = 200000) => ({ id, title: id, artist: 'x', ms, art: '', thumb: '' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function rig(crossfade = 8000) {
  const room = R.newRoom(), player = new FakePlayer(), all = Object.fromEntries(['a', 'b', 'c', 'house', 'stray'].map((x) => [x, song(x)]));
  Object.assign(player, { canLine: true, crossfade, lookup: (id) => all[id] });
  Object.assign(room, { started: true, now: { track: all.a, votes: [], kind: 'guest' } });
  Object.assign(player.s, { id: 'a', state: 'playing', ms: 200000, pos: 200000 - 21000 });
  const title = player.read.bind(player); player.read = async () => { const s = await title(); return { ...s, title: s.id }; };
  R.add(room, 'g', all.b, 1); R.add(room, 'g', all.c, 2);
  return { room, player, all, dj: new DJ({ room, player, midnight: Date.now() + 9e6, backup: [all.house], changed() {}, fallback() {} }) };
}
describe('blending', { concurrency: true }, () => {
  test('Spotify moves to the top song by itself, and votes stay with the rest', async () => {
    const { room, player, dj } = rig();
    dj.run(); await wait(2000);
    assert.equal(dj.lined.track.id, 'b'); assert.equal(room.queue.length, 2);
    R.vote(room, 'z', 'c', true); // too late to jump ahead, still counts for next time
    await wait(13500); dj.stop();
    assert.equal(room.now.track.id, 'b'); assert.deepEqual(room.queue.map((q) => q.track.id), ['c']);
    assert.deepEqual(player.log.map((l) => l[1]), ['b']); assert.equal(player.s.vol, 80);
  });
  test('Skip goes to the lined up song, once', async () => {
    const { room, player, dj } = rig();
    dj.run(); await wait(2000); await dj.skip(); await wait(1500); dj.stop();
    assert.equal(room.now.track.id, 'b'); assert.deepEqual(player.log.map((l) => l[1]), ['b']); assert.equal(player.lined.length, 0); assert.equal(player.s.vol, 80);
  });
  test('something left over in Spotify\'s own queue is skipped past', async () => {
    const { room, player, dj } = rig(18000);
    player.lined.push('stray'); player.crossfade = 0;
    dj.run(); await wait(1500); player.crossfade = 18000; await wait(4000); dj.stop();
    assert.equal(player.s.id, 'b'); assert.equal(room.now.track.id, 'b');
  });
  test('if lining up fails, the plain fade still works', async () => {
    const { room, player, dj } = rig();
    player.lineUp = async () => { throw new Error('offline'); };
    dj.run(); await wait(1500); player.s.pos = 200000 - 6000; await wait(7500); dj.stop();
    assert.equal(room.now.track.id, 'b'); assert.equal(player.s.vol, 80);
  });
});
