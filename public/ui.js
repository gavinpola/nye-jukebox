// Small helpers both screens share.
export const $ = (id) => document.getElementById(id);
export function el(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; }
export const setText = (n, t) => { if (n.textContent !== String(t)) n.textContent = t; };
const cover = (url) => (/^https:\/\//.test(url || '') ? `url("${encodeURI(url)}")` : '');
export function setArt(n, url) { const v = cover(url); if (n.dataset.art !== v) { n.dataset.art = v; n.style.backgroundImage = v; } }

/** Keep a list of nodes in step with data, sliding rows that change place. */
export function keyed(box, items, make, update) {
  const old = new Map([...box.children].map((n) => [n.dataset.id, n]));
  const before = new Map([...old].map(([k, n]) => [k, n.offsetTop]));
  const keep = new Set(items.map((i) => i.id));
  for (const [k, n] of old) if (!keep.has(k)) n.remove();
  items.forEach((it, i) => {
    let n = old.get(it.id);
    const fresh = !n;
    if (fresh) { n = make(it); n.dataset.id = it.id; }
    update(n, it, i);
    if (box.children[i] !== n) box.insertBefore(n, box.children[i] || null);
    if (fresh && box.dataset.ready) n.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 500, easing: 'cubic-bezier(.22,1,.36,1)' });
  });
  for (const n of box.children) {
    const was = before.get(n.dataset.id);
    if (was !== undefined && was !== n.offsetTop) n.animate([{ transform: `translateY(${was - n.offsetTop}px)` }, { transform: 'none' }], { duration: 650, easing: 'cubic-bezier(.22,1,.36,1)' });
  }
  box.dataset.ready = 1;
}
export function setDots(n, colors, max = 7) {
  const list = colors.slice(0, max), key = list.join();
  if (n.dataset.k === key) return;
  n.dataset.k = key;
  while (n.children.length > list.length) n.lastChild.remove();
  list.forEach((c, i) => { const d = n.children[i] || n.appendChild(el('i')); d.style.setProperty('--c', c); });
}
/** Light the room with the album cover. */
export function ambient(box, url) {
  if (box.dataset.url === url) return;
  box.dataset.url = url;
  const v = cover(url);
  if (!v) return;
  const img = new Image();
  img.onload = () => {
    if (box.dataset.url !== url) return;
    const n = el('i'); n.style.backgroundImage = v; box.append(n);
    requestAnimationFrame(() => requestAnimationFrame(() => { n.classList.add('on'); for (const o of [...box.children]) if (o !== n) { o.classList.remove('on'); setTimeout(() => o.remove(), 2600); } }));
  };
  img.src = url;
}
export function clockText(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, p = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${p(m)}:${p(s % 60)}` : `${m}:${p(s % 60)}`;
}
/** Server time, from the reply with the least travel. */
export function syncClock() {
  let best = Infinity, off = 0, at = 0;
  return { now: () => Date.now() + off, learn(server, sent) { const rtt = Date.now() - sent; if (rtt < best || Date.now() - at > 120000) { best = rtt; at = Date.now(); off = server + rtt / 2 - Date.now(); } } };
}
