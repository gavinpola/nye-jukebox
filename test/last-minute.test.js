// The run-up to midnight, with a 12 second "last minute" so it can be tested quickly.
process.env.LOCK_MS = '12000';
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { FakePlayer } from '../lib/spotify.js';
const R = await import('../lib/room.js');
const { DJ } = await import('../lib/dj.js');

const song = (id, ms = 200000) => ({ id, title: id, artist: 'x', ms, art: '', thumb: '' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** Midnight is 19s away. The current song has `left` ms to go. */
function rig(left) {
  const room = R.newRoom(), player = new FakePlayer(), now = song('current');
  const house = [song('up-for-midnight'), song('too-short', 9000), song('house')];
  const all = Object.fromEntries([now, ...house, song('guest'), song('win')].map((x) => [x.id, x]));
  player.lookup = (id) => all[id];
  Object.assign(room, { started: true, now: { track: now, votes: [], kind: 'guest' } });
  Object.assign(player.s, { id: 'current', state: 'playing', ms: 200000, pos: 200000 - left, vol: 80 });
  R.add(room, 'a', all.guest, 1);
  R.voteMidnight(room, 'a', all.win, true, 1); R.voteMidnight(room, 'b', all.win, true, 1); R.voteMidnight(room, 'c', house[0], true, 1);
  const dj = new DJ({ room, player, midnight: Date.now() + 19000, backup: house, changed() {}, fallback() {} });
  return { room, player, dj, all };
}
const at = (dj, l) => ((l[0] - dj.midnight) / 1000).toFixed(1);

describe('the last minute', { concurrency: true }, () => {
  test('a song that would run out hands over as the screen changes, and the guest pick is saved', async () => {
    const { room, player, dj } = rig(14000); // would end 5s before midnight
    dj.run(); await wait(9500);
    assert.deepEqual(player.log.map((l) => l[1]), ['house']);
    assert.ok(Math.abs(Number(at(dj, player.log[0])) + 12) < 1.6, `changed at ${at(dj, player.log[0])}s`);
    assert.equal(room.queue.length, 1);
    await dj.skip(); // too close now
    await wait(11500); dj.stop();
    assert.deepEqual(player.log.map((l) => l[1]), ['house', 'win']);
    assert.ok(Math.abs(player.log[1][0] - dj.midnight) < 600, `midnight song ${at(dj, player.log[1])}s`);
    assert.equal(player.s.vol, 80);
  });
  test('a song that ends just before the last minute is followed by a house song that lasts', async () => {
    const { room, player, dj } = rig(6000);
    dj.run(); await wait(20500); dj.stop();
    assert.deepEqual(player.log.map((l) => l[1]), ['house', 'win']);
    assert.equal(room.queue.length, 1);
  });
  test('with Spotify blending, the song still lands on midnight and nothing starts twice', async () => {
    const { room, player, dj } = rig(14000);
    player.canLine = true; player.crossfade = 12000;
    dj.run(); await wait(20500); dj.stop();
    assert.deepEqual(player.log.map((l) => l[1]), ['house', 'win']);
    assert.ok(Math.abs(player.log[1][0] - dj.midnight) < 600, `midnight song ${at(dj, player.log[1])}s`);
    assert.equal(player.s.vol, 80); assert.equal(player.lined.length, 0); assert.equal(room.queue.length, 1);
  });
  test('a song with plenty left is not touched until midnight', async () => {
    const { player, dj } = rig(90000);
    dj.run(); await wait(20500); dj.stop();
    assert.deepEqual(player.log.map((l) => l[1]), ['win']);
  });
});
