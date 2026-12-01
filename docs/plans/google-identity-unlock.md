# Google's own button in the Unlock sheet

> 2026-12-01 · Luis: «Sí, sigue con Unlock», the piece after Google's own button at the sign-in
> (`google-identity-button.md`, PR #597). Stacked on it.

## What was measured

- The Unlock sheet's «Continue with Google» leaves for Supabase's `/authorize` (`leaveFor`) and comes back through
  `ikigawvpaxnvdjzzzhws.supabase.co/auth/v1/callback`: Google's screen names `supabase.co` here too, and while any
  sign-in still goes through that callback, `supabase.co` can't leave Google's authorized domains.
- The passkey and the code are checked on the checks' own client (`checkClient`): nothing stored, the session it got
  ended at once, and `checked` compares the account that came back with the signed-in person.
- The sheet's pills fill the sheet's width and are 32 px tall, 40 for a finger (`pointer: coarse`); Google's `medium`
  button is 32 px, its `large` one 40.

## What changes

- **Behind the same `VITE_GOOGLE_CLIENT_ID`.** Unset, nothing changes. Set, the sheet's Google pill is Google's
  button, as tall as the pills beside it (`medium`; `large` for a finger) and the sheet's width, with the person's
  address as `login_hint`, so Google offers that account first.
- **Checked like the passkey and the code.** Google's ID token is exchanged on the checks' own client
  (`signInWithIdToken`, a fresh nonce for each button), the session it got is ended, and only the signed-in person
  opens the side (`checked('google', …)`).
- **Another account is refused before the exchange.** The token's `sub` is read and compared with the Google account
  the person signed in with (their Google identity, read with the ways). Another account is said at once and its
  token is never sent, so no stray account is made by trying. The Auth service's answer is still what opens.
- **No page leaves,** so nothing is pending across a page load for this way.
- **Refused or not answered:** the sheet's existing words (`notConfirmed`, `network`, `tooMany`,
  `otherAccount`); the button comes back with a fresh nonce. **No new words.**
- **Google's script not coming:** the sheet's own pill is back and leaves as before.
- `GoogleButton` takes where it stands (the sign-in row or a sheet) and what to do with the token; the sign-in row
  keeps its behaviour.

## Not in this piece

- In a call the sheet still offers no provider. Google no longer leaves the page, so it could be offered there; that
  changes the sheet's note («Leave the call, then continue with Google»), so it waits for Luis.
- Release: as for #597 (the JS origin, the variable, the release).
- Removing `supabase.co` from Google's authorized domains: the fallback (Google's script not coming) still leaves
  through Supabase's callback, so removing it ends that fallback. Luis's call, after the release.

## Checks

- Unit: `tokenSubject`, `googleAccountOf`, `checked('google', …)`, the medium options, and the source: the exchange on
  the checks' client, the refusal before it, the sheet's fallback.
- `pnpm format`, `pnpm lint`, `pnpm typecheck`, `pnpm test`; the sheet measured at 1280×800 and 390×844, dark and
  light, on `localhost:5173`.
