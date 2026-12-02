# Google's own button at the sign-in

> 2026-11-30 · Luis: Google's consent screen says «to continue to ikigawvpaxnvdjzzzhws.supabase.co». The Supabase
> custom domain ($10/month) was declined; brand verification is blocked while `supabase.co` is an authorized domain.
> Luis chose the free way: «Sí, constrúyelo», after seeing how Google draws its own button in the sign-in row.

## What was measured

- The Google tile leaves for Supabase's `/authorize`, and Google comes back to
  `https://ikigawvpaxnvdjzzzhws.supabase.co/auth/v1/callback`. Google names the redirect's host on its screen.
- The Supabase Google provider already lists the Studio's OAuth client
  (`73915309885-bfedbnmo9s5s1kl1183aplr5mukffo7m`) under «Client IDs», with nonce checks on: an ID token from that
  client is accepted by `signInWithIdToken`, with no change on Supabase.
- Google Identity Services' rendered button, tried in a tab on the live sign-in (in-page only): with `filled_black`
  it is Google's dark button; with a Google session in the browser it becomes Google's white personal button (photo,
  name, address), about 224 px wide at 1280, wider than the tile's 204 px. Google draws it; its colours, type and
  words are Google's and can't take the Studio's.

## What changes

- **Behind `VITE_GOOGLE_CLIENT_ID`.** Unset, nothing changes. Set (with `google` in `VITE_AUTH_PROVIDERS`), the Google
  tile becomes Google's button: GIS's `renderButton` (`standard`, `large`, `rectangular`, `continue_with`, `en`),
  `filled_black` in the room and `outline` on paper, following the root's theme.
- **No page leaves.** The button hands back Google's ID token; `signInWithIdToken({ provider: 'google', token, nonce })`
  signs in, and the auth listener moves the screen on as for any sign-in. The nonce is fresh for each button: Google
  gets its SHA-256 (hex), Supabase the raw value (Supabase's documented pairing). An unlock's pending check is
  forgotten first, as for the redirect.
- **The row.** Google's column is as wide as Google's button (`max-content`), first in the row; the other tiles share
  the rest. The button is asked for the tile's share of the row, so the dark one fills it; the personal one may take
  more, and GitHub's tile gives way. Google's large button is 40 px, so the row's tiles are 40 px wherever Google's
  button stands (from the start, so nothing shifts as it comes); the Studio's tile, back after a failed load, is 44.
- **When Google's script doesn't come** (blocked, offline, slower than 6 s): the Studio's own tile is back, leaving
  as before. No dead affordance.
- **CSP (report-only)** names what GIS loads: `script-src https://accounts.google.com/gsi/client`, `style-src
  https://accounts.google.com/gsi/style`, `frame-src https://accounts.google.com/gsi/`, `connect-src
  https://accounts.google.com/gsi/`. GIS also sets inline styles, which stay reported (no `unsafe-inline`).
- **New words:** none of the Studio's. «Continue with Google» is Google's string on Google's button.

## Not in this piece

- The Unlock sheet's Google confirmation still leaves for Supabase (its next piece: same button, the same account
  checked before the token is exchanged).
- Release: add `https://studio.sophia-ei.com` to the OAuth client's JavaScript origins (sophia-studio.vercel.app and
  localhost:5173 are there), set `VITE_GOOGLE_CLIENT_ID` on Vercel Production, release, and Luis signs in once. Rollback:
  remove the variable and release.

## Checks

- Unit: `google-identity.test.ts` (client id, options by theme, the share, the nonce pair, the CSP,
  and the source: the token exchange, the fallback, the flag).
- `pnpm format`, `pnpm lint`, `pnpm typecheck`, `pnpm test`; measured in the pane at 1280×800 and 390×844, dark and
  light, on localhost:5173 (an authorized origin).

## Follow-up: the personal button's backdrop

> 2026-12-01 · Luis, after the release, on the live sign-in: «No se ve estético». Google's personal button (photo,
> name, address) stood inside a white rectangle in the room.

- **Measured:** the personal button is an iframe whose page is light. An iframe that inherits the room's
  `color-scheme: dark` gets an opaque white backdrop (a light probe iframe in the room: white with the inherited
  scheme, transparent with `color-scheme: light`). Google's plain button is drawn in the page, not an iframe, so it
  never showed this.
- **Change:** `.google-own iframe { color-scheme: light; }`. On paper the root is already light: nothing changes.
- **Then, Luis:** «ese negro no es el mismo que el de GitHub», and the corners differ. Measured in the room: GitHub's
  tile `rgba(12,11,17,0.74)` with a 14 % hairline and 8 px corners; Google's dark button `#202124`, no edge, 4 px. On
  paper: white, `#dadce0` edge, 4 px. GIS offers no other fill or radius.
- **Chosen (Luis):** beside Google's shown button the row's other tiles wear Google's fill, ink, edge and 4 px corners
  (`--r-1`), with GIS's hover and press layers (white 8 %/12 % in the room; blue 8 %/10 % and a `#d2e3fc` edge on
  paper). When Google's script doesn't come, the tiles keep the Studio's material.
- **Not in this piece:** Google's own button keeps Google's look. GIS has no option to turn the personal button off.
