import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../lib/room.js';
import { DJ } from '../lib/dj.js';
import { FakePlayer } from '../lib/spotify.js';
const song = (id, ms = 200000) => ({ id, title: id, artist: 'x', ms, art: '', thumb: '' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function rig() {
  const room = R.newRoom(), player = new FakePlayer();
  room.started = true;
  return { room, player, dj: new DJ({ room, player, midnight: Date.now() + 9e6, backup: [song('house')], changed() {}, fallback() {} }) };
}
describe('host at the controls', { concurrency: true }, () => {
test('pausing in Spotify stays paused', async () => {
  const { room, player, dj } = rig();
  R.add(room, 'g', song('a'), 1); dj.run(); await wait(1500);
  await player.pause(); await wait(2500); dj.stop();
  assert.equal(player.s.state, 'paused'); assert.equal(player.log.length, 1);
});
test('a song the host picks in Spotify is left alone', async () => {
  const { room, player, dj } = rig();
  R.add(room, 'g', song('a'), 1); R.add(room, 'g', song('b'), 2); dj.run(); await wait(1500);
  await player.play('hostpick'); await wait(2500); dj.stop();
  assert.equal(room.now.kind, 'host'); assert.equal(room.queue.length, 1);
});
});
