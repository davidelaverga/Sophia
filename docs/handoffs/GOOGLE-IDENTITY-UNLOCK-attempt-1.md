# Handoff: Google's own button in the Unlock sheet, attempt 1

Goal and attempt: GOOGLE-IDENTITY-UNLOCK (`docs/plans/google-identity-unlock.md`; Luis 2026-12-01, «Sí, sigue con
Unlock»), attempt 1. Stacked on GOOGLE-IDENTITY-BUTTON (PR #597).
Human owner / executor resource: Luis (review and integration) / Claude Code (Opus 5.5) in the desktop app.
Native session: this Claude Code session; its id is not recorded in the repository.
Starting worktree/commit: `D:\Descargas\SophiaV4\Sophia-ui-mejoras`, branch `studio/google-identity-unlock` from
`studio/google-identity-button` `182cfc4af`.
Changed files: Studio only.
- Code: `google-identity.ts` (pure: the token's account, the person's Google account, the button's size),
  `unlock-check.ts` (pure: the `google` check), `reauth.ts`, `GoogleButton.tsx`, `ProviderButtons.tsx`,
  `PlaceDialogs.tsx`, `theme.css`.
- Test: `google-identity.test.ts`, `unlock-check.test.ts`. The note and this record.

## Outcome

- With `VITE_GOOGLE_CLIENT_ID` set, the Unlock sheet's Google pill is Google's own button. Its token is checked on
  the checks' own client like the passkey and the code: the session it got is ended, and only the signed-in person
  opens the side. No page leaves.
- A token naming another Google account is refused before it is sent (no stray account is made by trying).
- Refusals use the sheet's existing words. No new words.
- Unset, nothing changes. If Google's script doesn't come within 6 s, the sheet's own pill is back.

## Evidence

- Studio unit tests: 2741 of 2743 pass. The two that fail compare paths with `/` and fail on Windows only
  (`attention.test.ts`, `browser-imports.test.ts`), as on #597.
- `pnpm lint`, the Studio's `tsc` and Prettier clean.
- Measured on the dev identities at `localhost:5173` (the sheet's Google button against the «Email me a code» pill):
  - 1280×800 dark and light: 379×32 against 379×32.
  - 390×844 dark and light (`pointer: coarse`): 358×40 against 358×40, no horizontal overflow.
  - With the script's address broken on purpose: «Continue with Google» 358×40 is back. The address is restored.

## Remaining obligations

- Not checked end to end: dev identities check nothing. Luis unlocks once with Google after the release, and once
  with another Google account to see it refused.
- Release: as for #597.
- Luis's calls: offering Google in a call (it no longer leaves the page; the sheet's note would change), and removing
  `supabase.co` from Google's authorized domains (it ends the fallback's redirect).
