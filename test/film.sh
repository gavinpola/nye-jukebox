#!/bin/bash
# usage: test/film.sh <out.mp4> [lock seconds] [seconds before] [seconds after]
cd "$(dirname "$0")/.."; LOCK=${2:-20}; BEFORE=${3:-24}; AFTER=${4:-12}
D=data/demo-film; mkdir -p "$D"; rm -f "$D/room.json"; cp data/demo-house.json "$D/house.json"
export YEAR=2027 LOCK_MS=${LOCK}000 DATA="$D" TV_PORT=3627 GUEST_PORT=3628
export MIDNIGHT=$(node -p "new Date(Date.now()+($BEFORE+6)*1000).toISOString()")
node server.js --demo > "$D/log" 2>&1 & P=$!
trap 'kill $P' EXIT
sleep 0.8; node test/party.mjs http://127.0.0.1:3628 || exit 1
curl -s -o /dev/null -XPOST -H 'x-host: 1' http://127.0.0.1:3627/host/start
node test/film.mjs 3627 "$1" "$BEFORE" "$AFTER"
