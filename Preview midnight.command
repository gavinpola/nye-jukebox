#!/bin/bash
# Shows the last 75 seconds before midnight with pretend guests. Silent, and separate from the real party.
cd "$(dirname "$0")" || exit 1
export PATH="$HOME/.nvm/versions/node/v22.17.0/bin:$PATH"
D=data/demo-preview; mkdir -p "$D"; rm -f "$D/room.json"; cp data/demo-house.json "$D/house.json"
export YEAR=2027 TV_PORT=3527 GUEST_PORT=3528 DATA="$D"
export MIDNIGHT=$(node -p 'new Date(Date.now()+77000).toISOString()')
node server.js --demo & P=$!
trap 'kill $P' EXIT
sleep 1; node test/party.mjs http://127.0.0.1:3528
curl -s -XPOST -H 'x-host: 1' http://127.0.0.1:3527/host/start
open -a "Google Chrome" http://127.0.0.1:3527
sleep 170
