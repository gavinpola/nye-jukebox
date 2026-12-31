import { $, ambient, clockText, el, keyed, setArt, setDots, setText, syncClock } from '/ui.js';
import { FLIGHT, fireworks } from '/fireworks.js';
let s = null, got = 0, qr = '', shown = '', party = 0, hue = -1, spark = 0, boom = 0;
const clock = syncClock(), fw = fireworks($('fw'));
const post = (path, body = {}) => fetch(path, { method: 'POST', headers: { 'x-host': '1' }, body: JSON.stringify(body) }).then(poll);

const make = (list) => () => {
  const r = el('div', 'row'), t = el('div', 't'), x = el('button', 'x glass', '\u00d7');
  t.append(el('div', 'n clip'), el('div', 'a clip'));
  x.setAttribute('aria-label', 'Remove'); x.onclick = () => post('/host/remove', { list, id: r.dataset.id });
  r.append(el('div', 'art'), t, el('div', 'dots'), el('div', 'v num'), x);
  return r;
};
const fill = (max) => (r, it) => {
  setArt(r.children[0], it.thumb); setText(r.querySelector('.n'), it.title); setText(r.querySelector('.a'), it.artist);
  setDots(r.children[2], it.dots, max); setText(r.children[3], it.votes);
};
function draw() {
  const n = s.now;
  $('start').classList.toggle('on', !s.started);
  if (!s.started) { setText($('hello'), s.connected ? 'Ready when you are' : 'One quick thing'); setText($('go'), !s.connected ? 'Connect Spotify' : s.ready ? 'Start the music' : 'Getting the songs'); $('go').disabled = s.connected && !s.ready; }
  $('stage').style.visibility = s.started ? '' : 'hidden';
  if (n) {
    setArt($('art'), n.art); ambient($('amb'), n.art); setText($('title'), n.title); setText($('artist'), n.artist);
    $('title').classList.toggle('long', $('title').textContent.length > 26); setDots($('who'), n.dots, 12);
  }
  keyed($('queue'), s.queue.slice(0, 4), make('queue'), fill(7));
  $('empty').hidden = s.queue.length > 0; $('uph').hidden = !s.queue.length;
  keyed($('race'), s.race.slice(0, 3), make('midnight'), fill(5));
  document.body.classList.toggle('after', s.done);
  setText($('toggle'), n && !n.playing ? 'Play' : 'Pause'); $('trouble').hidden = !s.trouble; setText($('trouble'), s.trouble);
  if (s.link !== qr) { qr = s.link; $('qrimg').src = `/qr.svg?${Date.now()}`; }
  const top = s.winner || s.race[0];
  $('win').style.visibility = top ? '' : 'hidden';
  if (top) { setArt($('wart'), top.thumb); setText($('wn'), top.title); }
  setText($('yy'), s.year);
}
async function poll() {
  const sent = Date.now();
  try {
    const next = await (await fetch('/state', { signal: AbortSignal.timeout(3000) })).json();
    clock.learn(next.clock, sent); got = performance.now();
    s = next; draw();
    // Guests tapping their phones at midnight
    const fresh = (s.sparks || []).filter((x) => x.n > spark);
    if (fresh.length) { spark = fresh.at(-1).n; fw.guests(fresh.slice(-8).map((x) => x.color)); }
  } catch {}
}
for (let i = 0; i < 60; i++) { const d = el('i'); d.style.setProperty('--i', i); $('ring').append(d); }
let rung = 0;
const ringColors = () => Array.from({ length: 60 }, (_, i) => s.colors[i % (s.colors.length || 1)] || '#FFB020');
/** Every vote on screen leaves its song and flies into the ring. */
function gather() {
  const from = [...document.querySelectorAll('.stage .dots i')].map((d) => { const r = d.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, c: d.style.getPropertyValue('--c') }; }).filter((d) => d.x);
  const colors = ringColors(), mid = { x: innerWidth / 2, y: innerHeight / 2 }, R = 25.4 * parseFloat(getComputedStyle(document.documentElement).fontSize);
  [...$('ring').children].forEach((d, i) => {
    d.style.setProperty('--d', colors[i]);
    const same = from.filter((f) => f.c === colors[i]), src = same.length ? same[i % same.length] : from.length ? from[i % from.length] : mid;
    const a = (i * 6 - 90) * Math.PI / 180, dx = src.x - (mid.x + Math.cos(a) * R), dy = src.y - (mid.y + Math.sin(a) * R);
    const bend = 0.22 * (i % 2 ? 1 : -1);
    const at = (k) => `rotate(${i * 6}deg) translateY(-25.4rem) scale(${k})`, glow = from.length < 20 ? 'none' : `0 0 2.4rem .3rem ${colors[i]}`, rest = at(i ? 0.55 : 1);
    d.animate([
      { transform: at(1.1), boxShadow: glow, translate: `${dx}px ${dy}px`, opacity: 1, easing: 'cubic-bezier(.5,0,.6,1)' },
      { transform: at(1.1), boxShadow: glow, translate: `${dx * 0.45 - dy * bend}px ${dy * 0.45 + dx * bend}px`, opacity: 1, offset: 0.5, easing: 'cubic-bezier(.2,.7,.2,1)' },
      { transform: rest, translate: '0 0', opacity: 1, offset: 0.92 }, { transform: rest, translate: '0 0', opacity: i ? 0.26 : 1 },
    ], { duration: 1700, delay: (i % 12) * 45, fill: 'backwards' });
  });
}
/** Each second throws one light from behind the number into its place on the ring. */
function toss(d, i) {
  const a = (i * 6 - 90) * Math.PI / 180, r = 25.4 * 0.62 * parseFloat(getComputedStyle(document.documentElement).fontSize);
  d.animate([{ translate: `${-Math.cos(a) * r}px ${-Math.sin(a) * r}px`, opacity: 0 }, { opacity: 1, offset: 0.25 }, { translate: '0 0', opacity: 1 }], { duration: 700, easing: 'cubic-bezier(.3,0,.15,1)' });
}
/** The corner clock lifts out of its card and becomes the countdown. The leading song comes with it. */
function lift(sec) {
  const big = $('big'), from = $('clock').getBoundingClientRect(), row = $('race').firstElementChild?.getBoundingClientRect();
  setText(big, sec); shown = sec;
  const ease = 'cubic-bezier(.6,0,.12,1)';
  const fly = (n, a, ms) => {
    const b = n.getBoundingClientRect(); if (!a?.width || !b.width) return;
    const k = a.height / b.height;
    n.animate([{ transformOrigin: '0 0', transform: `translate(${a.left - b.left}px,${a.top - b.top}px) scale(${k})` }, { transformOrigin: '0 0', transform: 'none' }], { duration: ms, easing: ease });
  };
  fly(big, from, 1500); fly($('win'), row, 1500);
  gather();
}
// The clock runs on its own, so nothing on the network can make midnight late.
function tick() {
  requestAnimationFrame(tick);
  if (!s) return;
  const left = s.midnight - clock.now(), sec = Math.ceil(left / 1000);
  setText($('clock'), clockText(left));
  if (s.now) $('prog').style.transform = `scaleX(${Math.min(1, (s.now.pos + (s.now.playing ? performance.now() - got : 0)) / (s.now.ms || 1))})`;
  if (!s.started) return;
  const counting = left > 0 && left <= s.lock, ten = counting && sec <= 10, year = left <= 0 && left > -22000;
  document.body.classList.toggle('show', counting || year);
  if (counting && !$('count').classList.contains('on')) lift(sec);
  $('count').classList.toggle('on', counting); $('year').classList.toggle('on', year);
  // The room warms up all minute, then follows each number.
  const g = $('glow');
  g.classList.toggle('on', counting || year); g.classList.toggle('fast', ten);
  g.style.opacity = counting && !ten ? (0.15 + 0.5 * (1 - left / s.lock)).toFixed(2) : '';
  if (year) { const k = Math.floor(-left / 3000); if (k !== hue) { hue = k; $('glow').style.setProperty('--c', s.colors[k % (s.colors.length || 1)] || '#FFB020'); } }
  $('count').style.transitionDuration = year ? '0s' : '';
  if (counting) {
    const lit = Math.floor((1 - left / s.lock) * 60) + 1;
    if (lit !== rung) { rung = lit;
      [...$('ring').children].forEach((d, i) => { if (i < lit && !d.classList.contains('lit')) { d.classList.add('lit'); if (left < s.lock - 2500) toss(d, i); } });
      if (!ten && lit % 5 === 1) $('glow').style.setProperty('--c', ringColors()[lit - 1] || '#fff'); }
  }
  if (counting && shown !== sec) {
    shown = sec; const b = $('big'), c = s.colors[sec % (s.colors.length || 1)] || '#fff';
    setText(b, sec); b.classList.toggle('ten', ten); b.classList.remove('beat');
    if (ten) { b.style.setProperty('--c', c); g.style.setProperty('--c', c); }
    if (ten || sec % 10 === 0) { $('ring').classList.remove('beat'); void b.offsetWidth; b.classList.add('beat'); $('ring').classList.add('beat'); }
  }
  if (left <= 0 && left > -2000 && !boom) { boom = 1; fw.ring(ringColors(), 25.4 / 56.25); } // the finished ring bursts
  if (left <= FLIGHT - 450 && left > -90000 && !party) { party = 1; if (left > 0) fw.volley(s.colors); fw.show(90000 + left, s.colors, 1.5); } // the first wave bursts at zero
}
$('go').onclick = () => { if (!s.connected) { location.href = '/connect'; return; } document.documentElement.requestFullscreen?.().catch(() => {}); post('/host/start'); };
$('skip').onclick = () => post('/host/skip'); $('toggle').onclick = () => post('/host/toggle');
$('trouble').onclick = () => { if (!s.connected) location.href = '/connect'; };
$('fs').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen());
let idle; addEventListener('mousemove', () => { document.body.classList.add('host'); clearTimeout(idle); idle = setTimeout(() => document.body.classList.remove('host'), 2500); });
addEventListener('keydown', (e) => { if (e.repeat || !s?.started) return; if (e.code === 'Space') { e.preventDefault(); post('/host/toggle'); } if (e.code === 'ArrowRight') post('/host/skip'); if (e.key === 'f') $('fs').click(); });
(async function loop() { await poll(); const left = s ? s.midnight - clock.now() : 1; setTimeout(loop, left < 2000 && left > -25000 ? 250 : 700); })();
tick();
