#!/bin/bash
# Runs a calm demo and a fast midnight side by side, then takes screenshots. usage: test/demo.sh <outdir> [seconds to midnight]
cd "$(dirname "$0")/.."; out=$1; mkdir -p "$out"; rm -rf data/demo-far data/demo-near; mkdir -p data/demo-far data/demo-near
cp data/demo-house.json data/demo-far/house.json 2>/dev/null; cp data/demo-house.json data/demo-near/house.json 2>/dev/null
DATA=data/demo-far TV_PORT=3127 GUEST_PORT=3128 node server.js --demo > "$out/far.log" 2>&1 & a=$!
YEAR=2027 LOCK_MS=20000 MIDNIGHT=$(node -p "new Date(Date.now()+${2:-27}000).toISOString()") DATA=data/demo-near TV_PORT=3227 GUEST_PORT=3228 node server.js --demo > "$out/near.log" 2>&1 & b=$!
trap 'kill $a $b' EXIT; sleep 1
for p in 3128 3228; do node test/party.mjs http://127.0.0.1:$p; done
for p in 3127 3227; do curl -s -XPOST -H 'x-host: 1' 127.0.0.1:$p/host/start; done; echo
node test/shots.mjs 3127 3227 "$out"; cat "$out"/*.log | sort | uniq -c
