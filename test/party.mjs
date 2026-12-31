// Simulated guests. node test/party.mjs http://127.0.0.1:2028 14
const [base, count = 14] = process.argv.slice(2);
const SONGS = ['Mr. Brightside The Killers', 'Espresso Sabrina Carpenter', 'One More Time Daft Punk', 'Pink Pony Club Chappell Roan', 'Dancing On My Own Robyn', 'Yeah! Usher'];
const RACE = ['Midnight City M83', 'Titanium David Guetta', 'I Gotta Feeling Black Eyed Peas'];
const once = async (g, path, body) => (await fetch(`${base}/api/${path}`, { method: body ? 'POST' : 'GET', headers: { 'x-guest': g }, body: body && JSON.stringify(body) })).json();
const api = async (...a) => { for (let i = 0; ; i++) try { return await once(...a); } catch (e) { if (i > 3) throw e; await new Promise((r) => setTimeout(r, 300)); } };
const guests = Array.from({ length: Number(count) }, (_, i) => `partyguest${String(i).padStart(8, '0')}`);
for (const g of guests) await api(g, 'state');
const find = async (g, q) => (await api(g, `search?q=${encodeURIComponent(q)}`)).tracks?.[0];
const got = [], race = [];
for (const [i, q] of SONGS.entries()) { const t = await find(guests[i], q); if (t) { got.push(t); await api(guests[i], 'add', { id: t.id }); } }
for (const [i, q] of RACE.entries()) { const t = await find(guests[i + 6], q); if (t) race.push(t); }
await Promise.all(guests.flatMap((g, i) => [
  ...got.filter((_, k) => (i * 7 + k * 3) % (k + 2) === 0).map((t) => api(g, 'vote', { id: t.id, on: true })),
  api(g, 'midnight', { id: race[i % 5 < 3 ? 0 : i % 5 === 3 ? 1 : 2]?.id, on: true }),
]));
const s = await api(guests[0], 'state');
console.log('queue', s.queue.map((q) => `${q.title}:${q.votes}`).join(' | ')); console.log('race', s.race.map((q) => `${q.title}:${q.votes}`).join(' | '));
