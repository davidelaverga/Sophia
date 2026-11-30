# Unlock leads with a passkey only when there is one

> 2026-11-29 · Luis: «cuando le doy a unlock primero me sale para usar passkey y luego cambia rapidamente a continue
> with Google y despues Email me a code», then «Yes, 1–3 first» (`evaluacion-2026-11-29/recorrido-e2e.md`, point 3).
> Studio only, no new words.

## Seen (production, read only)

Luis's account has no passkey. Opening Unlock on `studio.sophia-ei.com` and reading the sheet every frame:

| When  | The sheet said                                                     |
| ----- | ------------------------------------------------------------------ |
| 38 ms  | «Confirm it’s you with your passkey.» · Use passkey · No passkey? Use another way |
| 440 ms | «Confirm it’s you.» · Continue with Google · Email me a code       |

The sheet led with the passkey while the account's ways loaded (`passkeyAtFirst`: wherever the site offers passkeys).
It then took the ways it learnt: no passkey, so Google and the code. Every open did it again.

## Change

- **`leadsWithPasskey`** (`places-view.ts`, a pure rule with tests): the passkey leads only once the account's ways
  say it has one.
  - While they load, nothing leads. The sheet says «Confirm it’s you.» and waits with the existing «Loading…».
  - Ways that couldn't load leave the passkey to try where the site offers one, as before.
  - Over ways known from before, too: a refresh that fails still leaves the passkey to try, since one may have been
    added since (Codex P2 on #593).
- **The ways each account was last known to have are kept for the page's life** (`KNOWN_WAYS`, in memory, never
  stored). The next open shows them at once and reads them again behind.
- `passkeyAtFirst` becomes `passkeyOffered`: what the site can offer, the fallback only.

## Checks

- `places-view.test.ts`, «leads with the passkey only once the account is known to have one, never on a guess».
- Locally the dev identities' ways come at once (a passkey, nothing checked), so the sheet looks as before.
- The production case (no passkey, ways from Supabase in about 0.4 s) is seen after the next Studio release:
  - a first open waits, then shows Google and the code;
  - later opens show them at once.

## Left

- Nothing.
