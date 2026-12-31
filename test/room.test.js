import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../lib/room.js';
import { DJ } from '../lib/dj.js';
import { FakePlayer } from '../lib/spotify.js';

const song = (id, title = id, ms = 200000) => ({ id, title, artist: 'x', ms, art: '', thumb: '' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('most votes plays next, ties go to whoever asked first', () => {
  const r = R.newRoom();
  R.add(r, 'a', song('1'), 1); R.add(r, 'b', song('2'), 2); R.add(r, 'c', song('3'), 3);
  R.vote(r, 'd', '3', true);
  assert.deepEqual(R.sortedQueue(r).map((q) => q.track.id), ['3', '1', '2']);
  assert.equal(R.takeNext(r, [], 5).track.id, '3');
});
test('one vote per person per song, however often they tap', () => {
  const r = R.newRoom();
  R.add(r, 'a', song('1'), 1);
  for (let i = 0; i < 5; i++) { R.vote(r, 'b', '1', true); R.add(r, 'b', song('1'), 2); }
  assert.equal(r.queue[0].votes.length, 2);
});
test('taking back the last vote removes the song', () => {
  const r = R.newRoom();
  R.add(r, 'a', song('1'), 1); R.vote(r, 'a', '1', false);
  assert.equal(r.queue.length, 0);
});
test('remasters and other releases count as the same song', () => {
  const r = R.newRoom();
  R.add(r, 'a', song('1', 'September'), 1); R.add(r, 'b', song('9', 'September - 2018 Remaster'), 2);
  assert.equal(r.queue.length, 1); assert.equal(r.queue[0].votes.length, 2);
});
test('a guest cannot fill the queue, or bring back a song that just played', () => {
  const r = R.newRoom();
  for (let i = 0; i < R.MAX_WAITING; i++) assert.ok(R.add(r, 'a', song('s' + i), i).ok);
  assert.equal(R.add(r, 'a', song('extra'), 9).ok, false);
  R.takeNext(r, [], 10);
  R.takeNext(r, [], 11);
  assert.equal(R.add(r, 'b', song('s0'), 12).ok, false);
  assert.equal(R.add(r, 'b', song('s0'), 12 + 61 * 60e3).ok, true);
});
test('one midnight vote per person, and it moves', () => {
  const r = R.newRoom();
  R.voteMidnight(r, 'a', song('1'), true, 1); R.voteMidnight(r, 'b', song('1'), true, 1); R.voteMidnight(r, 'a', song('2'), true, 2);
  assert.deepEqual(R.sortedMidnight(r).map((m) => m.votes.length), [1, 1]);
  R.lockMidnight(r, null);
  assert.equal(r.winner.track.id, '1');
  assert.equal(R.voteMidnight(r, 'c', song('2'), true, 3).ok, false);
});
test('the house list does not use up a song that is up for midnight', () => {
  const r = R.newRoom();
  R.voteMidnight(r, 'a', song('1'), true, 1);
  assert.equal(R.takeNext(r, [song('1'), song('2')], 2).track.id, '2');
});

test('a guest picks a color and their votes follow', () => {
  const r = R.newRoom();
  R.join(r, 'a'); R.join(r, 'b');
  assert.ok(R.recolor(r, 'a', 4).ok); assert.equal(R.colorOf(r, 'a'), R.COLORS[4]);
  for (const bad of [7, -1, 1.5, '2', null]) assert.equal(R.recolor(r, 'a', bad).ok, false);
});
test('any color works, and always glows', () => {
  const r = R.newRoom(); R.join(r, 'a');
  R.recolor(r, 'a', '#ff5a3c'); assert.equal(R.colorOf(r, 'a'), '#FF5A3C');
  R.recolor(r, 'a', '#200010'); assert.equal(R.colorOf(r, 'a'), '#D9006C');
  R.recolor(r, 'a', '#000000'); assert.equal(R.colorOf(r, 'a'), '#FFFFFF');
  for (const bad of ['red', '#12345', '#1234567', '#ff5a3c;x', {}]) assert.equal(R.recolor(r, 'a', bad).ok, false);
});
describe('the DJ', { concurrency: true }, () => {
const rig = (midnightIn, songs) => {
  const room = R.newRoom(), player = new FakePlayer(), all = Object.fromEntries(songs.map((s) => [s.id, s]));
  player.lookup = (id) => all[id];
  room.started = true;
  const dj = new DJ({ room, player, midnight: Date.now() + midnightIn, backup: [song('house')], changed() {}, fallback: () => song('fall') });
  return { room, player, dj };
};
test('songs run back to back, then the house list takes over', async () => {
  const songs = [song('a', 'a', 1500), song('b', 'b', 1500)];
  const { room, player, dj } = rig(9e6, songs);
  R.add(room, 'g', songs[0], 1); R.add(room, 'g', songs[1], 2);
  dj.run(); await wait(3500); dj.stop();
  assert.deepEqual(player.log.map((l) => l[1]), ['a', 'b', 'house']);
});
test('a song that will not start is skipped', async () => {
  const songs = [song('bad'), song('good')];
  const { room, player, dj } = rig(9e6, songs);
  const play = player.play.bind(player);
  player.play = async (id) => (id === 'bad' ? undefined : play(id));
  R.add(room, 'g', songs[0], 1); R.add(room, 'g', songs[1], 2);
  dj.run(); await wait(15500); dj.stop();
  assert.equal(room.now.track.id, 'good'); assert.equal(player.log.length, 1);
});
test('an ending fades out, a late vote still counts, and the volume never creeps', async () => {
  const songs = [song('a', 'a', 31000), song('b'), song('c')];
  const { room, player, dj } = rig(9e6, songs);
  const read = player.read.bind(player);
  player.read = async () => { const s = await read(); return { ...s, vol: s.vol - 1 }; }; // like the real one
  player.s.vol = 71;
  R.add(room, 'g', songs[0], 1);
  dj.run(); await wait(600); player.s.pos = 31000 - 5000;
  R.add(room, 'g', songs[1], 2); R.add(room, 'h', songs[2], 3);
  await wait(2500); assert.equal(room.now.track.id, 'a'); R.vote(room, 'z', 'c', true);
  await wait(4500); assert.equal(room.now.track.id, 'c'); const v = player.s.vol;
  await dj.skip(); await wait(1000); dj.stop();
  assert.equal(room.now.track.id, 'b'); assert.equal(player.s.vol, v); assert.equal(room.baseVolume, null);
});
test('a song that ended while the app was restarting does not leave silence', async () => {
  const songs = [song('a'), song('b')];
  const { room, player, dj } = rig(9e6, songs);
  room.now = { track: songs[0], votes: [], kind: 'guest' }; Object.assign(player.s, { id: 'a', state: 'paused', pos: 0, ms: 200000 });
  R.add(room, 'g', songs[1], 1); dj.run(); await wait(1500); dj.stop();
  assert.equal(room.now.track.id, 'b');
});
test('two quick skips only skip one song', async () => {
  const songs = [song('a'), song('b'), song('c')];
  const { room, dj } = rig(9e6, songs);
  songs.forEach((x, i) => R.add(room, 'g', x, i)); dj.run(); await wait(2200);
  await Promise.all([dj.skip(), dj.skip()]); await dj.skip(); await wait(300); dj.stop();
  assert.equal(room.now.track.id, 'b');
});
test('the winner lands on midnight and the volume comes back', async () => {
  const songs = [song('a'), song('win')];
  const { room, player, dj } = rig(4000, songs);
  player.s.vol = 70;
  R.add(room, 'g', songs[0], 1); R.voteMidnight(room, 'g', songs[1], true, 1);
  dj.run(); await wait(3000);
  assert.ok(player.s.vol < 50, 'music dips for the count');
  await wait(3500); dj.stop();
  const hit = player.log.find((l) => l[1] === 'win');
  assert.ok(Math.abs(hit[0] - dj.midnight) < 500, `off by ${hit[0] - dj.midnight}ms`);
  assert.equal(player.s.vol, 70); assert.equal(room.now.kind, 'midnight');
});
});
