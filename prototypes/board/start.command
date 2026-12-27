#!/bin/bash
# Asks for the OpenAI key in a hidden window, keeps it only in the running program, and opens the page.
cd "$(dirname "$0")" || exit 1
command -v node >/dev/null || { echo "Node 22 or later is needed: https://nodejs.org"; exit 1; }
if [ -z "$OPENAI_API_KEY" ]; then
  if command -v osascript >/dev/null; then
    OPENAI_API_KEY=$(osascript -e 'text returned of (display dialog "OpenAI key for the design studio. It stays in the running program and is not saved." default answer "" with hidden answer with title "Design studio" buttons {"Cancel", "Start"} default button "Start")') || exit 1
  else
    read -r -s -p "OpenAI key (it is not shown or saved): " OPENAI_API_KEY; echo
  fi
  export OPENAI_API_KEY
fi
address="http://localhost:${PORT:-4755}"
( for _ in $(seq 40); do curl -s -o /dev/null "$address" && { command -v open >/dev/null && { open -a "Google Chrome" "$address" 2>/dev/null || open "$address"; }; break; }; sleep 0.25; done ) &
exec node server.mjs
