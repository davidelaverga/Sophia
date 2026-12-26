#!/bin/bash
# Asks for the OpenAI key in a hidden window, keeps it only in the running program, and opens the page.
cd "$(dirname "$0")" || exit 1
command -v node >/dev/null || { echo "Node 22 or later is needed: https://nodejs.org"; exit 1; }
if [ -z "$OPENAI_API_KEY" ]; then
  if command -v osascript >/dev/null; then
    OPENAI_API_KEY=$(osascript -e 'text returned of (display dialog "OpenAI key for the live letter. It stays in the running program and is not saved." default answer "" with hidden answer with title "The live letter" buttons {"Cancel", "Start"} default button "Start")') || exit 1
  else
    read -r -s -p "OpenAI key (it is not shown or saved): " OPENAI_API_KEY; echo
  fi
  export OPENAI_API_KEY
fi
# Only to try the mail: without this key the mail is made as a file, and nothing is sent.
if [ -z "$RESEND_API_KEY" ] && command -v osascript >/dev/null; then
  RESEND_API_KEY=$(osascript -e 'text returned of (display dialog "Resend key, if you want to send a real email. It stays in the running program and is not saved. Without it, everything else works." default answer "" with hidden answer with title "The live letter: email" buttons {"Without email", "Use this key"} default button "Use this key" cancel button "Without email")' 2>/dev/null) || RESEND_API_KEY=""
  export RESEND_API_KEY
fi
address="http://127.0.0.1:4762"
( for _ in $(seq 40); do curl -s -o /dev/null "$address" && { command -v open >/dev/null && { open -a "Google Chrome" "$address" 2>/dev/null || open "$address"; }; break; }; sleep 0.25; done ) &
exec node server.mjs
