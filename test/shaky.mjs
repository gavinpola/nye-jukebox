// The clumsy guest: double taps, slow signal, offline. node test/shaky.mjs <guest port>
import { createRequire } from 'node:module';
const { chromium } = createRequire(process.env.PW || new URL('../package.json', import.meta.url))('@playwright/test');
const url = `http://127.0.0.1:${process.argv[2]}/`, wait = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await chromium.launch({ channel: 'chrome' }); const errs = [], out = [];
const ok = (name, pass, extra = '') => out.push(`${pass ? 'ok  ' : 'FAIL'} ${name} ${extra}`);
async function guest(delay = 0) { const c = await b.newContext({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true }); const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message)); if (delay) await p.route('**/api/{add,vote,midnight}', async (r) => { await wait(delay); await r.continue(); }); await p.goto(url); await wait(1200); return [p, c]; }
const mine = (p) => p.locator('.vote.on').count();
await Promise.all([
  (async () => { const [p] = await guest(); const a = await p.locator('#add').boundingBox(); for (let i = 0; i < 2; i++) { await p.touchscreen.tap(a.x + 150, a.y + 20); await wait(150); } await wait(900); ok('double tap on Add queues nothing', (await mine(p)) === 0 && await p.locator('#sheet.on').count() === 1); })(),
  (async () => { const [p] = await guest(); await p.tap('#add'); await wait(800); await p.fill('#q', 'abba'); await wait(400); await p.press('#q', 'Enter'); await wait(1500); ok('Search key keeps the results', /ABBA/.test(await p.locator('.res .row').first().innerText())); })(),
  (async () => { const [p] = await guest(2000); await p.tap('#add'); await wait(1200); const rows = p.locator('.res .row'); for (const i of [7, 8, 9]) { await rows.nth(i).tap(); await wait(120); } ok('tapped row shows a check at once', await rows.nth(7).locator('.plus.on').count() === 1); await wait(2900); ok('slow signal adds one song, stays on the page', (await mine(p)) === 1 && p.url() === url, String(await mine(p))); })(),
  (async () => { const [p] = await guest(); const v = await p.locator('.vote').nth(3).boundingBox(); for (let i = 0; i < 2; i++) { await p.touchscreen.tap(v.x + 20, v.y + 20); await wait(160); } await wait(1200); ok('double tap votes for one song', (await mine(p)) === 1); })(),
  (async () => { const [p, c] = await guest(); await c.setOffline(true); await p.locator('.vote').nth(1).tap(); await wait(900); ok('offline vote is put back', (await mine(p)) === 0); await p.tap('#t2'); await wait(300); ok('tabs still work offline', await p.locator('#mid').isVisible()); await c.setOffline(false); await p.tap('#add'); await wait(1500); ok('sheet fills after signal returns', await p.locator('.res .row').count() > 0); })(),
  (async () => { const [p] = await guest(2500); await p.locator('.vote').nth(0).tap(); let flips = 0; for (let i = 0; i < 30; i++) { if ((await mine(p)) !== 1) flips++; await wait(100); } ok('vote never flickers on slow signal', flips === 0); })(),
  (async () => { const [p] = await guest(); await p.tap('#t2'); await wait(300); await p.locator('.vote').nth(0).tap(); await wait(900); const t = await p.locator('#add').innerText(); ok('button knows you voted', t === 'Change my pick', t); const w = await p.evaluate(() => document.documentElement.scrollWidth); ok('no sideways scroll', w === 390, String(w)); })(),
]);
await b.close(); console.log(out.join('\n')); console.log('page errors:', errs.length ? errs : 'none');
