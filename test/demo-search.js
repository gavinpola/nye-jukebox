// Demo catalog: real titles and covers from Apple's public search, so the demo needs no Spotify sign in.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const DIR = new URL('../data/demo-cache/', import.meta.url);
mkdirSync(DIR, { recursive: true });
export async function demoSearch(q, limit = 10) {
  const f = new URL(createHash('md5').update(`${q}|${limit}`).digest('hex') + '.json', DIR);
  try { return JSON.parse(readFileSync(f, 'utf8')); } catch {}
  const r = await fetch('https://itunes.apple.com/search?' + new URLSearchParams({ term: q, entity: 'song', limit }), { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`demo search ${r.status}`);
  const list = (await r.json()).results.map((t) => ({
    id: createHash('md5').update(String(t.trackId)).digest('hex').slice(0, 22), title: t.trackName, artist: t.artistName, ms: t.trackTimeMillis || 200000,
    art: t.artworkUrl100.replace('100x100', '600x600'), thumb: t.artworkUrl100.replace('100x100', '300x300'),
  }));
  writeFileSync(f, JSON.stringify(list));
  return list;
}
