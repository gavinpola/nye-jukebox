// A public link for the guest page, through Cloudflare's free quick tunnel.
// The tunnel outlives a server crash (phones keep their link) but not a normal quit.
import { execFileSync, spawn } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';

const METRICS = '127.0.0.1:2029';
const ask = async (path) => (await fetch(`http://${METRICS}${path}`, { signal: AbortSignal.timeout(2000) })).json();

export class Tunnel {
  constructor(port, changed, pidFile) { Object.assign(this, { port, changed, pidFile, url: '', ready: false, bad: 0 }); }

  async start() { await this.check(); this.timer = setInterval(() => this.check(), 5000); }
  async check() {
    const was = `${this.url}${this.ready}`;
    try {
      const { hostname } = await ask('/quicktunnel');
      const { readyConnections } = await ask('/ready');
      if (hostname) this.url = `https://${hostname}`;
      this.ready = !!hostname && readyConnections > 0;
      this.bad = 0;
      // Offline for two minutes: Cloudflare has likely dropped the link, so get a new one for the QR code.
      if (this.ready) this.readyAt = Date.now();
      else if (Date.now() - Math.max(this.readyAt || 0, this.spawnedAt || 0) > 120_000) this.#spawn();
    } catch {
      this.ready = false;
      if (!this.spawnedAt || (++this.bad > 2 && Date.now() - this.spawnedAt > 25_000)) this.#spawn();
    }
    if (was !== `${this.url}${this.ready}`) { console.log(this.ready ? `Guests: ${this.url}` : 'Tunnel is reconnecting'); this.changed(); }
  }
  #spawn() {
    this.#kill(); // never two at once
    this.spawnedAt = Date.now(); this.bad = 0;
    const p = spawn('cloudflared', ['tunnel', '--no-autoupdate', '--config', '/dev/null', '--metrics', METRICS, '--url', `http://127.0.0.1:${this.port}`], { detached: true, stdio: 'ignore' });
    p.on('error', (e) => console.error('tunnel:', e.message));
    if (p.pid) writeFileSync(this.pidFile, String(p.pid));
    p.unref();
  }
  /** What the QR code opens: the public link, or this Mac on the Wi-Fi until that is up. */
  link() {
    if (this.url) return this.url;
    const ip = Object.values(networkInterfaces()).flat().find((n) => n.family === 'IPv4' && !n.internal)?.address;
    return `http://${ip || '127.0.0.1'}:${this.port}`;
  }
  #kill() {
    try {
      const pid = Number(readFileSync(this.pidFile, 'utf8'));
      // After a restart that number may belong to something else, so check first.
      if (pid > 1 && execFileSync('/bin/ps', ['-p', String(pid), '-o', 'command='], { encoding: 'utf8' }).includes(`--metrics ${METRICS}`)) process.kill(pid, 'SIGTERM');
    } catch {}
    rmSync(this.pidFile, { force: true });
  }
  stop() { clearInterval(this.timer); this.#kill(); }
}
