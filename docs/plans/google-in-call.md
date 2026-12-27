# Google in a call

Luis, 2026-12-08: «Ofrécelo». The Unlock sheet now offers Google during a call too.

## Why it was held back

In a call the sheet offered no provider. Signing in again left the page, and the call couldn't come along. The sheet
said «Leave the call, then continue with Google.» instead.

Google's own button (google-identity-unlock.md) checks on the page: Google answers in its own popup, and the page never
leaves. So in a call it can be offered like anywhere else.

## What changes

- **In a call, Google's own button is offered**: the one drawn when the Studio has Google's client id.
- **A provider that still leaves the page stays out in a call**: GitHub, Microsoft, and Google without a client id. The
  sheet names only those: «Leave the call, then continue with GitHub.»
- **If Google's script doesn't come during a call**, its fallback would leave the page. The sheet shows the same note
  for Google in its place.
- **«No other way is set up for this account.»** shows only when nothing at all is offered.

No new words: both notes are the sheet's own.

## Where

- `places-view.ts`: `offeredWays` (which providers a sheet offers) and `otherWaysNote` (named for those left out), pure
  and tested.
- `PlaceDialogs.tsx` `OtherWays`: uses both. In a call, Google's fallback is the note instead of the pill.

## Not covered

- Pressing Google's button in a real call, with the audio and video kept, is checked with dev identities only (the
  popup is Google's). Luis unlocks once in a live call after the release.
