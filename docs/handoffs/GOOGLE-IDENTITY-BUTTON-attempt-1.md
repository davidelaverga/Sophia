# Handoff: Google's own button at the sign-in, attempt 1

Goal and attempt: GOOGLE-IDENTITY-BUTTON (`docs/plans/google-identity-button.md`; Luis 2026-11-30, «Sí, constrúyelo»
after seeing Google's button in the row), attempt 1.
Human owner / executor resource: Luis (review and integration) / Claude Code (Opus 5.5) in the desktop app.
Native session: this Claude Code session; its id is not recorded in the repository.
Starting worktree/commit: `D:\Descargas\SophiaV4\Sophia-ui-mejoras`, branch `studio/google-identity-button` from
`origin/main` `853c3d74c`.
Changed files: Studio only.
- Code: `google-identity.ts` (pure), `GoogleButton.tsx`, `ProviderButtons.tsx`, `auth.ts`, `vite-env.d.ts`, `theme.css`.
- Policy: `public/vercel.json` (report-only CSP).
- Test: `google-identity.test.ts`. This note and its record.

## Outcome

- With `VITE_GOOGLE_CLIENT_ID` set, the Google tile is Google's own button; it signs in on the page with
  `signInWithIdToken` and a fresh nonce, so Google's screen names the Studio's address, not `supabase.co`.
- Unset, nothing changes. If Google's script doesn't come within 6 s, the Studio's tile is back.

## Evidence

- Studio unit tests: 2736 of 2738 pass. The two that fail compare paths with `/` and fail on Windows only, not
  in this piece (`attention.test.ts`, `browser-imports.test.ts`).
- `pnpm lint` and `tsc` clean.
- Measured on the app fixture (synthetic Auth) at `localhost:5173`, an authorized origin:
  - 1280×800 dark: Google 204×40 beside GitHub 204×40.
  - 390×844 light: Google 190×40, GitHub 160×40, same top, no horizontal overflow.
  - With the script's address broken on purpose, both tiles come back at 44 px.

## Remaining obligations

- Not signed in end to end: that needs a real Google account on a real Supabase project. Luis signs in once after
  the release.
- Release steps:
  1. Add `https://studio.sophia-ei.com` to the OAuth client's JavaScript origins.
  2. Set `VITE_GOOGLE_CLIENT_ID` on Vercel Production with `--no-sensitive`.
  3. Release.
- Rollback: remove the variable and release.
- Next piece: the Unlock sheet's Google confirmation, which still leaves for Supabase.
