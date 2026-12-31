#!/bin/bash
# Double click to start the jukebox. Close this window to stop it.
cd "$(dirname "$0")" || exit 1
export PATH="/opt/homebrew/bin:$HOME/.nvm/versions/node/v22.17.0/bin:$PATH"
if curl -s -m 2 -o /dev/null http://127.0.0.1:2027/state; then # already running: just show it
  open -a "Google Chrome" http://127.0.0.1:2027
  exit 0
fi
(sleep 2; open -a "Google Chrome" http://127.0.0.1:2027) &
while true; do
  node server.js
  code=$?
  [ $code -eq 75 ] || [ $code -eq 137 ] || break   # it crashed: bring it straight back, the queue is saved
  sleep 1
done
