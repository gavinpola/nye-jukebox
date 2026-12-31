// Slow, luminous fireworks in the guests' own colors. No flashes, no strobing.
export const FLIGHT = 1420; // ms from launch to burst, the same on any screen
export function fireworks(canvas) {
  const g = canvas.getContext('2d');
  let sparks = [], shells = [], raf = 0, last = 0, W = 0, H = 0, colors = ['#FF5A3C', '#3D7BFF', '#FFB020', '#9B5CFF', '#3DE6A8', '#FF4FA3', '#22D3EE'], timer = 0, owed = 0, tapped = 0;
  const still = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const size = () => { const d = Math.min(devicePixelRatio || 1, 1.5); W = canvas.width = canvas.clientWidth * d; H = canvas.height = canvas.clientHeight * d; };
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  function burst(x, y, color, power) {
    const n = Math.round(90 * power + 40), u = Math.min(W, H) * 0.0062 * (0.8 + power * 0.55);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.2, v = u * (Math.random() < 0.65 ? 0.85 + Math.random() * 0.2 : Math.random() * 0.7);
      sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, fade: 0.0055 + Math.random() * 0.005, c: Math.random() < 0.14 ? '#FFFFFF' : color, r: Math.max(1, H / 640) * (0.8 + Math.random() * 0.9) });
    }
  }
  function frame(t) {
    const k = Math.min(3, (t - last) / 16.7 || 1); last = t;
    // Fade in bigger, rarer steps: tiny ones round to nothing and leave gray trails behind.
    if ((owed += k) >= 3) { g.globalCompositeOperation = 'destination-out'; g.fillStyle = `rgba(0,0,0,${Math.min(0.6, 0.08 * owed)})`; g.fillRect(0, 0, W, H); owed = 0; }
    g.globalCompositeOperation = 'lighter';
    for (const s of shells) {
      const sx = s.x, sy = s.y;
      const u = Math.min(1, (s.age + k) / (FLIGHT / 16.7)); s.y = H - (H - s.to) * (1 - Math.pow(1 - u, 2.2)); s.x += s.vx * k;
      g.globalAlpha = 0.55; g.strokeStyle = s.c; g.lineWidth = Math.max(1.6, H / 420); g.lineCap = 'round'; g.beginPath(); g.moveTo(sx, sy); g.lineTo(s.x, s.y); g.stroke();
      if ((s.age += k) >= FLIGHT / 16.7) { s.dead = true; burst(s.x, s.y, s.c, s.power); }
    }
    shells = shells.filter((s) => !s.dead);
    for (const p of sparks) {
      const drag = Math.pow(0.968, k), px = p.x, py = p.y;
      p.vx *= drag; p.vy = p.vy * drag + 0.00004 * H * k; p.x += p.vx * k; p.y += p.vy * k; p.life -= p.fade * k;
      if (p.life <= 0) continue;
      g.globalAlpha = Math.min(1, p.life * 1.3); g.strokeStyle = p.c; g.lineWidth = p.r * 2 * (0.4 + p.life * 0.6); g.lineCap = 'round';
      g.beginPath(); g.moveTo(px, py); g.lineTo(p.x + 0.1, p.y); g.stroke();
    }
    sparks = sparks.filter((p) => p.life > 0);
    if (sparks.length || shells.length || timer) raf = requestAnimationFrame(frame); else { raf = 0; g.clearRect(0, 0, W, H); }
  }
  function go() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } }
  function launch(power = 0.6, at = 0.12 + Math.random() * 0.76, high = 0.14 + Math.random() * 0.36) {
    shells.push({ x: W * at, y: H, vx: (Math.random() - 0.5) * W * 0.0007, age: 0, to: H * high, c: pick(colors), power });
    go();
  }
  return {
    /** Six at once, above the numbers: midnight itself. */
    volley(list) { if (still) return; if (list?.length) colors = list; size(); [0.1, 0.25, 0.42, 0.58, 0.75, 0.9].forEach((x) => launch(1.4, x, 0.12 + Math.random() * 0.1)); },
    /** The countdown ring blows outward: every light throws a fan of sparks. `r` is a share of the height. */
    ring(list, r) {
      if (still) return;
      if (!W) size();
      const u = Math.min(W, H) * 0.0062;
      list.forEach((c, i) => {
        const a = (i * 6 - 90) * Math.PI / 180;
        for (let k = 0; k < 22; k++) {
          const t = a + (Math.random() - 0.5) * 0.9, v = u * (0.35 + Math.random() * 2.6);
          sparks.push({ x: W / 2 + Math.cos(a) * r * H, y: H / 2 + Math.sin(a) * r * H, vx: Math.cos(t) * v, vy: Math.sin(t) * v, life: 1, fade: 0.006 + Math.random() * 0.006, c: k < 1 ? '#FFFFFF' : c, r: Math.max(1, H / 640) * (0.8 + Math.random()) });
        }
      });
      go();
    },
    /** One burst right where a finger is. */
    tap(x, y, color) { if (still) return; if (!W) size(); burst(x * W, y * H, color, 0.45); go(); },
    /** Bursts sent in by phones, straight into the sky so they feel connected to the tap. */
    guests(list) { if (still) return; if (!W) size(); tapped = Date.now(); list.forEach((c, i) => setTimeout(() => { burst(W * (0.08 + Math.random() * 0.84), H * (0.08 + Math.random() * 0.42), c, 0.8); go(); }, i * 30)); },
    show(ms, list, busy = 1) {
      if (still) return;
      if (list?.length) colors = list;
      size(); clearTimeout(timer);
      const end = Date.now() + ms;
      const next = () => {
        if (Date.now() > end) { timer = 0; return; }
        const left = (end - Date.now()) / ms;
        launch(0.35 + Math.random() * 0.75);
        if (left > 0.75 && Math.random() < 0.55) setTimeout(() => launch(0.5 + Math.random() * 0.6), 160);
        timer = setTimeout(next, (260 + Math.random() * 520 + (1 - left) * 1300) / busy * (Date.now() - tapped < 2000 ? 2 : 1));
      };
      next();
    },
  };
}
