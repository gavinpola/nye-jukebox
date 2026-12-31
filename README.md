# NYE jukebox

A New Year's Eve jukebox for one TV and everyone's phone. Guests scan a code, add songs and vote. No app, no sign in. At midnight the song the room picked starts, and every phone becomes a firework launcher.

![Midnight](docs/midnight.jpg)

- **Songs:** search Spotify and tap to add. One vote per person per song, and the most votes plays next.
- **Midnight:** everyone gets one movable vote for the song that starts at 12:00:00.
- **The last minute:** the votes on screen fly into a ring that lights up once a second, then bursts at zero.
- **Fireworks:** pick your color, any color. After midnight, tap your phone and one goes off on the TV.
- **Transitions:** the next song is lined up in Spotify about 20 seconds early, so Spotify's Crossfade blends the two.

## Run it

You need a Mac with the Spotify app, Spotify Premium, Node 20.12 or newer, and `brew install cloudflared`.

1. Create an app in the [Spotify dashboard](https://developer.spotify.com/dashboard) with the redirect URI `http://127.0.0.1:2027/callback`.
2. `cp .env.example .env` and paste in the Client ID. No secret is needed.
3. `npm install`
4. Double click **Start the party.command**, click Connect Spotify once and then Agree, and put the page full screen on the TV.

In Spotify's playback settings, set Crossfade to 8 seconds and turn off Autoplay. Keep the Mac plugged in with the lid open.

**Host controls:** move the mouse on the TV page for Pause, Skip and Full screen, and hover a song for the x that removes it. Keys: space, right arrow, F.

**See midnight early:** double click **Preview midnight.command**. It is silent and uses pretend guests.

## How it works

| File | What it does |
|---|---|
| `server.js` | TV and host page on port 2027 (this Mac only), guest page on 2028 |
| `lib/room.js` | Queue, votes, midnight race |
| `lib/dj.js` | Song changes, fades, midnight |
| `lib/spotify.js` | The web API searches, starts and lines up songs. AppleScript does volume, pause and skip |
| `lib/tunnel.js` | A free Cloudflare quick tunnel, so guests can use cell service |
| `lib/house.js` | Songs that play when nobody has picked |

Midnight is 12:00 Pacific on Jan 1 2027. Set `MIDNIGHT` in `.env` to change it, for example `MIDNIGHT=2028-01-01T00:00:00-05:00`.

`npm test` runs the tests. The scripts in `test/` that drive a browser need Playwright (`npm install --no-save @playwright/test`) and Chrome.

The night's data (queue, votes, Spotify sign in) stays in `data/`, which is never committed. Anyone with the guest link can add songs while the app is running. The typeface is [Geist](https://github.com/vercel/geist-font), under the Open Font License.
