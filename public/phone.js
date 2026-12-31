import { $, ambient, clockText, el, keyed, setArt, setText, syncClock } from '/ui.js';
import { fireworks } from '/fireworks.js';
let me;
try { me = localStorage.guest; } catch {}
if (!/^[a-z0-9]{16,40}$/.test(me || '')) { me = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join(''); try { localStorage.guest = me; } catch {} }
let s = null, tab = 'next', wanted = 0, misses = 0, shown = '', party = false;
const clock = syncClock(), fw = fireworks($('fw')), UP = 'M7 1.5 12.6 7M7 1.5 1.4 7M7 1.5V12.8', PLUS = 'M7 1v12M1 7h12', CHECK = 'M1.5 7.5 5.3 11.3 12.5 3';
function icon(d) { const v = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); v.setAttribute('viewBox', '0 0 14 14'); for (const [k, x] of Object.entries({ d, fill: 'none', stroke: 'currentColor', 'stroke-width': 2.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) p.setAttribute(k, x); v.append(p); return v; }
let tt; function toast(t) { setText($('toast'), t); $('toast').classList.add('on'); clearTimeout(tt); tt = setTimeout(() => $('toast').classList.remove('on'), 2600); }
const NAMES = ['Coral', 'Blue', 'Amber', 'Violet', 'Mint', 'Pink', 'Cyan'];
const nth = (n) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');

async function api(path, body) {
  const sent = Date.now();
  const r = await fetch(`/api/${path}`, { method: body ? 'POST' : 'GET', headers: { 'x-guest': me }, body: body && JSON.stringify(body), signal: AbortSignal.timeout?.(9000) });
  const j = await r.json();
  if (j.clock) clock.learn(j.clock, sent);
  return j;
}
const listNow = () => (!s ? [] : tab === 'next' ? s.queue : s.winner ? [s.winner] : s.race);

function draw() {
  document.documentElement.style.setProperty('--me', s.color);
  const [r, g, b] = [1, 3, 5].map((k) => parseInt(s.color.slice(k, k + 2), 16));
  document.documentElement.style.setProperty('--on', r * 0.3 + g * 0.59 + b * 0.11 < 105 ? '#fff' : '#0A0A0C'); // readable on any color
  if (s.done && tab === 'midnight') setTab('next');
  $('tabs').hidden = s.done;
  $('now').hidden = !s.now;
  if (s.now) { setArt($('art'), s.now.thumb || s.now.art); ambient($('amb'), s.now.thumb || s.now.art); setText($('title'), s.now.title); setText($('artist'), s.now.artist); }
  $('mid').hidden = tab !== 'midnight';
  const picked = tab === 'midnight' && s.race.some((x) => x.mine);
  setText($('add'), tab === 'next' ? 'Add a song' : picked ? 'Change my pick' : 'Pick a midnight song');
  $('add').classList.toggle('quiet', picked);
  setText($('ask'), s.winner ? 'Playing at midnight' : 'What should play at midnight?');
  $('dock').hidden = tab === 'midnight' && !!s.winner;
  const list = listNow();
  $('none').hidden = list.length > 0; setText($('none'), tab === 'next' ? 'The next song is yours.' : 'Be the first to pick.');
  keyed($('list'), list, () => {
    const r = el('div', 'row'), t = el('div', 'min'), v = el('button', 'vote glass num');
    t.append(el('div', 'n clip'), el('div', 'a clip')); v.append(icon(UP), el('span')); r.append(el('div', 'art'), t, v);
    v.onclick = () => vote(r.dataset.id);
    return r;
  }, (r, it) => {
    setArt(r.children[0], it.thumb); setText(r.querySelector('.n'), it.title); setText(r.querySelector('.a'), it.artist);
    const v = r.children[2]; v.hidden = it.votes === undefined; v.classList.toggle('on', it.mine); setText(v.lastChild, it.votes); v.setAttribute('aria-pressed', it.mine); v.setAttribute('aria-label', `Vote for ${it.title}`);
  });
}
function take(next, force) { if (next && (force || !s || next.version >= s.version)) { s = next; draw(); } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Changes go out one at a time and polls wait for them, so a slow signal never flips a button back and forth.
let sending = 0, line = Promise.resolve(), tapped = 0;
function change(path, body) {
  sending++; wanted++;
  const job = line.then(() => api(path, body));
  line = job.catch(() => {});
  return job.finally(() => sending--);
}

async function vote(id) {
  if (performance.now() - tapped < 500) return; // rows move after a vote: a double tap must not hit the next song
  tapped = performance.now();
  const at = tapped, mode = tab, it = listNow().find((x) => x.id === id);
  if (!it) return;
  const on = !it.mine, before = structuredClone(s);
  navigator.vibrate?.(8);
  if (mode === 'midnight' && on) for (const o of s.race) if (o.mine) { o.mine = false; o.votes--; }
  it.mine = on; it.votes += on ? 1 : -1; draw(); // feels instant, the server has the last word
  if (!it.votes) toast('Removed');
  try {
    const r = await change(mode === 'midnight' ? 'midnight' : 'vote', { id, on });
    if (!r.ok) toast(r.why);
    await sleep(600 - (performance.now() - at));
    if (!sending) take(r.state, true);
  } catch { toast('That did not go through. Try again'); if (!sending) take(before, true); }
}

let picking = false, opened = 0, openedAt = 0;
async function choose(t, plus) {
  if (picking || performance.now() - openedAt < 600) return; // the second half of a double tap on "Add a song"
  picking = true; $('q').blur(); navigator.vibrate?.(12);
  const mode = tab, sheet = opened, was = plus.firstChild;
  plus.classList.add('on'); plus.replaceChildren(icon(CHECK));
  const undo = (why) => { plus.classList.remove('on'); plus.replaceChildren(was); toast(why); };
  try {
    const r = await change(mode === 'midnight' ? 'midnight' : 'add', { id: t.id, on: true });
    if (!r.ok) return undo(r.why);
    if (sheet === opened) closeSheet();
    take(r.state, true);
    toast(mode === 'midnight' ? 'Your midnight vote is in' : r.place === 1 ? 'You are up next' : `You are ${nth(r.place)} in line`);
  } catch { undo('That did not go through. Try again'); } finally { picking = false; }
}

let typing, asked = 0, sent = '';
const isOpen = () => $('sheet').classList.contains('on');
function results(tracks) {
  const mine = new Set(listNow().filter((x) => x.mine).map((x) => x.id));
  $('res').replaceChildren(...tracks.map((t) => {
    const r = el('button', 'row'), m = el('div', 'min'), a = el('div', 'art'), p = el('div', 'plus glass' + (mine.has(t.id) ? ' on' : ''));
    m.append(el('div', 'n clip', t.title), el('div', 'a clip', t.artist)); setArt(a, t.thumb); p.append(icon(mine.has(t.id) ? CHECK : PLUS)); r.append(a, m, p);
    r.onclick = () => choose(t, p);
    return r;
  }));
}
async function ideas() { const n = ++asked; try { const r = await api(`ideas?for=${tab}`); if (n === asked) results(r.tracks); } catch { if (n === asked && isOpen()) { await sleep(1200); if (n === asked) ideas(); } } }
async function find() {
  const q = $('q').value.trim(), n = asked + 1;
  if (!q) { sent = ''; return ideas(); }
  if (q === sent) return;
  sent = q;
  asked = n;
  try {
    const r = await api(`search?q=${encodeURIComponent(q)}`);
    if (n !== asked) return;
    if (!r.ok) { sent = ''; toast(r.why); return ideas(); }
    if (!r.tracks.length) return $('res').replaceChildren(el('div', 'say', 'No songs found. Try the artist.'));
    results(r.tracks); $('res').scrollTop = 0;
  } catch { if (n === asked) { sent = ''; toast('No signal. Try again'); } }
}
$('q').oninput = () => { clearTimeout(typing); typing = setTimeout(find, 320); };
$('q').onkeydown = (e) => { if (e.key === 'Enter') { clearTimeout(typing); find(); $('q').blur(); } };
$('res').addEventListener('touchmove', () => $('q').blur(), { passive: true });
$('add').onclick = () => { if (isOpen()) return; opened++; openedAt = performance.now(); sent = ''; document.body.classList.add('open'); $('q').value = ''; $('res').replaceChildren(); $('sheet').classList.add('on'); $('q').focus({ preventScroll: true }); history.pushState({ sheet: 1 }, ''); ideas(); };
function hideSheet() { $('sheet').classList.remove('on'); document.body.classList.remove('open'); $('q').blur(); clearTimeout(typing); asked++; }
function closeSheet() { if (isOpen()) { hideSheet(); history.back(); } }
addEventListener('popstate', hideSheet);
if (history.state?.sheet) history.replaceState(null, '');
$('close').onclick = closeSheet;
function setTab(t) { tab = t; document.body.dataset.tab = t; $('t1').setAttribute('aria-selected', t === 'next'); $('t2').setAttribute('aria-selected', t === 'midnight'); delete $('list').dataset.ready; $('list').replaceChildren(); draw(); }
$('t1').onclick = () => s && setTab('next'); $('t2').onclick = () => s && setTab('midnight');

async function poll() {
  const t = wanted;
  try { const next = await api('state'); misses = 0; if (t === wanted && !sending && next.queue) take(next); }
  catch { if (++misses === 3) toast('Reconnecting'); }
}
(async function loop() { if (!document.hidden) await poll(); setTimeout(loop, 2000 + Math.random() * 400); })();
document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });

// At ten seconds every phone lights up in its owner's color.
function tick() {
  requestAnimationFrame(tick);
  if (!s) return;
  const left = s.midnight - clock.now(), sec = Math.ceil(left / 1000), ten = left > 0 && sec <= 10, yr = left <= 0 && left > -20000;
  setText($('clock'), clockText(left));
  const on = s.started && (ten || yr);
  $('show').classList.toggle('on', on); $('show').classList.toggle('yr', yr);
  const text = yr ? s.year : sec;
  if (on && shown !== text) { shown = text; const b = $('big'); setText(b, text); b.classList.remove('beat'); void b.offsetWidth; b.classList.add('beat'); }
  if (on && yr && !party) { party = true; fw.show(16000, null, 1); }
}
// After zero, a tap is a firework here and on the TV, in your color.
$('show').addEventListener('pointerdown', (e) => {
  if (!s || clock.now() < s.midnight) return;
  fw.tap(e.clientX / innerWidth, e.clientY / innerHeight, s.color); navigator.vibrate?.(15);
  api('spark', {}).catch(() => {});
});

// Your color: tap your dot, pick one.
const pop = fireworks($('pop'));
$('mine').onclick = () => {
  if (!s) return;
  $('hues').replaceChildren(...s.palette.map((c, i) => {
    const b = el('button'); b.append(el('i')); b.style.setProperty('--c', c); b.setAttribute('aria-pressed', c === s.color); b.setAttribute('aria-label', NAMES[i]);
    b.onclick = () => paint(i, b);
    return b;
  }), anyColor());
  $('top').classList.add('hue');
};
/** The last dot opens the phone's own color picker. */
function anyColor() {
  const b = el('label', 'any'), pick = el('input'), dot = el('i');
  pick.type = 'color'; pick.value = s.color.toLowerCase(); pick.setAttribute('aria-label', 'Any color');
  b.append(dot, pick); if (!s.palette.includes(s.color)) b.classList.add('on');
  let soon;
  const save = async () => { try { const r = await change('color', { color: pick.value }); if (!sending) take(r.state, true); } catch {} };
  pick.oninput = () => { clearTimeout(soon); soon = setTimeout(save, 700); }; // still choosing: save quietly, and leave the picker alone
  pick.onchange = () => { clearTimeout(soon); paint(pick.value, b); };
  return b;
}
addEventListener('pointerdown', (e) => { if (!$('top').contains(e.target)) $('top').classList.remove('hue'); });
async function paint(i, b) {
  const at = b.getBoundingClientRect(), was = s.color;
  s.color = s.palette[i] || i; draw(); navigator.vibrate?.(12);
  pop.tap((at.x + at.width / 2) / innerWidth, (at.y + at.height / 2) / innerHeight, s.color);
  $('top').classList.remove('hue');
  try { const r = await change('color', { color: i }); if (!sending) take(r.state, true); } catch { s.color = was; draw(); toast('That did not go through. Try again'); }
}
tick();
