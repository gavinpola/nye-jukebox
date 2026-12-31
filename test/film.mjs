// Films the TV through midnight. node test/film.mjs <tv port> <out.mp4> <seconds before> <seconds after>
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
const { chromium } = createRequire(process.env.PW || new URL('../package.json', import.meta.url))('@playwright/test');
const [port, out, before, after] = process.argv.slice(2), dir = `${out}.frames`;
rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const p = await (await b.newContext({ viewport: { width: 1920, height: 1080 } })).newPage(), errs = [];
p.on('pageerror', (e) => errs.push(e.message));
await p.goto(`http://127.0.0.1:${port}/`);
const j = await (await fetch(`http://127.0.0.1:${port}/state`)).json(), zero = Date.now() + j.midnight - j.clock, wait = (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms)));
await wait(zero - before * 1000 - Date.now());
const cdp = await p.context().newCDPSession(p), frames = [];
cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => { cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {}); writeFileSync(`${dir}/${String(frames.length).padStart(5, '0')}.jpg`, Buffer.from(data, 'base64')); frames.push(metadata.timestamp); }); // straight to disk, a minute of frames is over a gigabyte
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: 1920, maxHeight: 1080 });
await wait(zero + 3500 - Date.now());
for (let i = 0; i < (process.env.NO_TAPS ? 0 : 26) && Date.now() < zero + after * 1000; i++) { // pretend guests tapping their phones
  fetch(`http://127.0.0.1:${+port + 1}/api/spark`, { method: 'POST', headers: { 'x-guest': `partyguest${String(i % 14).padStart(8, '0')}` }, body: '{}' }).catch(() => {}); await wait(180);
}
await wait(zero + after * 1000 - Date.now());
await cdp.send('Page.stopScreencast'); await b.close();
let list = '';
frames.forEach((t, i) => { list += `file ${String(i).padStart(5, '0')}.jpg\nduration ${Math.max(0.001, (frames[i + 1] ?? t + 0.03) - t).toFixed(4)}\n`; });
writeFileSync(`${dir}/list.txt`, list);
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-i', `${dir}/list.txt`, '-vf', 'fps=30,format=yuv420p', '-c:v', 'libx264', '-crf', '19', '-preset', 'veryfast', '-movflags', '+faststart', out]);
rmSync(dir, { recursive: true });
console.log(`${frames.length} frames, ${(frames.length / (frames.at(-1) - frames[0])).toFixed(0)} a second; page errors:`, errs.length ? errs : 'none');
