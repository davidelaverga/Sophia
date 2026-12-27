#!/bin/bash
# Asks for the OpenAI key in a hidden window, keeps it only in the running program, and opens the page.
cd "$(dirname "$0")" || exit 1
command -v node >/dev/null || { echo "Node 22 or later is needed: https://nodejs.org"; exit 1; }
if [ -z "$OPENAI_API_KEY" ]; then
  if command -v osascript >/dev/null; then
    OPENAI_API_KEY=$(osascript -e 'text returned of (display dialog "OpenAI key for Sophia. It stays in the running program and is not saved." default answer "" with hidden answer with title "Sophia" buttons {"Cancel", "Start"} default button "Start")') || exit 1
  else
    read -r -s -p "OpenAI key (it is not shown or saved): " OPENAI_API_KEY; echo
  fi
  export OPENAI_API_KEY
fi
# Only to try the mail: without this key the mail is made as a file, and nothing is sent.
if [ -z "$RESEND_API_KEY" ] && command -v osascript >/dev/null; then
  RESEND_API_KEY=$(osascript -e 'text returned of (display dialog "Resend key, if you want to send a real email. It stays in the running program and is not saved. Without it, everything else works." default answer "" with hidden answer with title "Sophia: email" buttons {"Without email", "Use this key"} default button "Use this key" cancel button "Without email")' 2>/dev/null) || RESEND_API_KEY=""
  export RESEND_API_KEY
fi
# Real driving times, trains, the hours of the sky and Google's map. Google is asked right away whether it takes the key.
if [ -z "$GOOGLE_MAPS_API_KEY" ] && command -v osascript >/dev/null; then
  says="Google Maps key, for real driving times, trains, the weather by the hour, the map with a route, and photos of places. It stays in the running program and is not saved. Without it no train is known, and the way is OpenStreetMap's."
  # Asked until Google takes it, or they say that it goes without: it is never missing without a word.
  while :; do
    GOOGLE_MAPS_API_KEY=$(osascript -e 'on run argv' -e 'text returned of (display dialog (item 1 of argv) default answer "" with hidden answer with title "Sophia: trips" buttons {"Without Google", "Use this key"} default button "Use this key" cancel button "Without Google")' -e 'end run' "$says" 2>/dev/null) || { GOOGLE_MAPS_API_KEY=""; echo "Without Google: ways are approximate, and there are no trains and no pictures of places. It can still be connected in the page."; break; }
    export GOOGLE_MAPS_API_KEY
    why=$(node check-key.mjs); is=$?
    echo "$why"
    [ "$is" = 0 ] && break
    if [ "$is" = 3 ]; then
      osascript -e 'on run argv' -e 'display dialog (item 1 of argv) with title "Sophia: trips" buttons {"Go on"} default button "Go on"' -e 'end run' "$why What Google refuses is asked elsewhere, and trains are not known without the Routes API." >/dev/null 2>&1
      break
    fi
    says="$why"
    GOOGLE_MAPS_API_KEY=""
  done
  export GOOGLE_MAPS_API_KEY
fi
address="http://localhost:4762"
( for _ in $(seq 40); do curl -s -o /dev/null "$address" && { command -v open >/dev/null && { open -a "Google Chrome" "$address" 2>/dev/null || open "$address"; }; break; }; sleep 0.25; done ) &
exec node server.mjs
