# Handoff: the personal Google button's backdrop, attempt 1

Goal and attempt: follow-up in `docs/plans/google-identity-button.md` (Luis 2026-12-01, «No se ve estético»), attempt 1.
Human owner / executor resource: Luis (review and integration) / Claude Code (Opus 5.5) in the desktop app.
Starting worktree/commit: `D:\Descargas\SophiaV4\Sophia-ui-mejoras`, branch `studio/google-button-frame` from
`origin/main` `2c1b0d36a`.
Changed files: `apps/studio/src/app/theme.css`, `google-identity.test.ts`, the plan note and this handoff.

## Outcome

- Google's iframe takes the light scheme of its own page, so the room no longer paints a white rectangle around
  Google's personal button.
- Beside Google's shown button, the row's other tiles wear Google's fill, ink, edge and 4 px corners, with its hover
  and press layers (Luis's choice after the measured mismatch).

## Evidence

- Studio unit tests: 2743 of 2745 pass; the two that fail are the Windows-only path tests. Prettier and `pnpm lint`
  are clean.
- Measured on the app fixture at `localhost:5173`, 1280×800 and 390×844: GitHub's tile and Google's button read
  `#202124`, no edge, 4 px in the room; white, `#dadce0`, 4 px on paper; 40 px tall, no horizontal overflow.
- On `localhost:5173` (dark): Google's iframe computes `color-scheme: light`. A probe iframe in the room is white with
  the inherited scheme and transparent with `light`.

## Remaining obligations

- The personal button itself shows only where Google recognises a signed-in browser (the live site), not on
  localhost: Luis sees the result after the release.
