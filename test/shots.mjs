// Screenshots of the demo. node test/shots.mjs <far tv port> <near tv port> <out>
import { createRequire } from 'node:module';
const { chromium } = createRequire(process.env.PW || new URL('../package.json', import.meta.url))('@playwright/test');
const [far, near, out] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome' });
const errs = [];
const open = async (url, width, height, touch, scale = 1) => { const c = await b.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: scale }); const p = await c.newPage(); p.on('pageerror', (e) => errs.push(`${url} ${e.message}`)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text())); await p.goto(url); return p; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function calm() {
  const tv = await open(`http://127.0.0.1:${far}/`, 1920, 1080); await wait(4500); await tv.screenshot({ path: `${out}/tv.png` });
  await tv.mouse.move(500, 700); await wait(500); await tv.screenshot({ path: `${out}/tv-host.png` });
  for (const [w, h] of [[390, 760], [320, 568]]) {
    const p = await open(`http://127.0.0.1:${+far + 1}/`, w, h, true, 2); await wait(4000);
    await p.screenshot({ path: `${out}/phone-${w}.png` });
    await p.tap('#mine'); await wait(600); await p.screenshot({ path: `${out}/phone-hues-${w}.png` }); await p.tap('#hues button >> nth=4'); await wait(330); await p.screenshot({ path: `${out}/phone-pop-${w}.png` });
    await p.tap('.vote >> nth=1'); await wait(700); await p.tap('#t2'); await wait(900); await p.screenshot({ path: `${out}/phone-mid-${w}.png` });
    await p.tap('#t1'); await p.tap('#add'); await wait(1200); await p.screenshot({ path: `${out}/phone-add-${w}.png` });
    await p.fill('#q', w === 390 ? 'abba' : 'zzxqqj'); await wait(2500); await p.screenshot({ path: `${out}/phone-search-${w}.png` });
    if (w === 390) { await p.tap('.res .row >> nth=0'); await wait(1100); await p.screenshot({ path: `${out}/phone-added.png` }); }
  }
}
async function midnight() {
  const tv = await open(`http://127.0.0.1:${near}/`, 1920, 1080), p = await open(`http://127.0.0.1:${+near + 1}/`, 390, 760, true, 1); await wait(1500);
  const { midnight, clock } = await (await fetch(`http://127.0.0.1:${near}/state`)).json(); const t0 = Date.now() + midnight - clock;
  for (const [at, name, phone] of [[-19550, 'lift1'], [-19150, 'lift2'], [-14000, 'minute'], [-6600, 'ten', 1], [250, 'zero'], [1800, 'year', 1], [5000, 'year2'], [23500, 'after', 1]]) {
    await wait(Math.max(0, t0 + at - Date.now())); if (name === 'year2') { for (let i = 0; i < 6; i++) { await p.touchscreen.tap(60 + i * 50, 200 + i * 60); await wait(230); } await p.screenshot({ path: `${out}/mid-tap-phone.png` }); console.log('sparks on TV:', (await (await fetch(`http://127.0.0.1:${near}/state`)).json()).sparks.length); } await tv.screenshot({ path: `${out}/mid-${name}.png` }); if (phone) await p.screenshot({ path: `${out}/mid-${name}-phone.png` });
  }
}
await Promise.all([far !== '0' && calm(), near !== '0' && midnight()]);
await b.close(); console.log('page errors:', errs.length ? errs : 'none');
