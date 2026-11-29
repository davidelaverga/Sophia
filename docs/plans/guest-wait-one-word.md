# One guest, one wait

> 2026-11-29 · Luis: «Note and wait time», after the local walk with every feature on (`sophia-all-on`). Studio only; no
> API change, no new words.

## Seen (local stack, every feature on)

- A guest knocked. Within the same minute:
  - Home's «What needs you» said «Ana Ruiz · Sophia founder project (dev) · Waiting 1 min»;
  - the room's door card said «Ana Ruiz · Just now».
- Home shows the service's words. The service writes `'Waiting ' || greatest(m, 1) || ' min'` (migration 0065),
  clamping to one minute from the first second. The door card counts from the knock itself (`LobbyPanel`'s
  `waitedFor`: under a minute «just now», then `lasted`).
- `docs/plans/guest-wait-says-more.md` said `GET /me/needs` was the API's still to serve. The same walk showed it
  served.

## Change

- Home says a guest's wait from the knock, as the door does (`guestWaited`, `needs-you.ts`): «Just now» under a
  minute, then «Waiting 2 min».
  - The wire's `at` (the knock, A15) is kept for a guest as `since` (`needsOf`).
  - `needNote` reads it on Home's clock: the service's, through its skew, the clock Home already reads expiries on.
  - The service's words stand for every other kind, and for a knock time that isn't one.
  - Reading it at the service's moment of answering (`readAt`) was tried first. The Home fixture dates its needs on
    Home's clock, which stands still, while its `readAt` is the browser's, so that read gave «Waiting 2 h 38 min».
    Home's own clock is the one both sides share.
- The fixture's knock (`fixture-api.ts`) is dated 2.5 minutes back, so the Home fixture still reads «Waiting 2 min»
  while its clock stands at its first moment.
- `guest-wait-says-more.md` and its handoff now say Home's «At the door» is served and shows with
  `VITE_SOPHIA_ATTENTION=1`.

## Measured (Home fixture, `needs=api`)

| Theme | Size       | The guest's row                                      | Overflow |
| ----- | ---------- | ---------------------------------------------------- | -------- |
| Dark  | 1280 × 800 | Marco Pereira is in the lobby · Fixture project · Waiting 2 min | none |
| Light | 1280 × 800 | same                                                 | none     |
| Dark  | 390 × 844  | same                                                 | none     |

The other kinds' notes are unchanged: «expires in 20 min», «Asked 10 min ago», «Yesterday».

Live, on the local stack with every feature on (after its dev database container was reset, Luis's yes), a guest
knocked at 18:43:10:

| Seconds after the knock | Home's row                         | The room's door card |
| ----------------------- | ---------------------------------- | -------------------- |
| 4                       | … · Just now                       | —                    |
| 8                       | —                                  | Ana Ruiz · just now  |
| 52                      | … · Just now                       | —                    |
| 75                      | … · Waiting 1 min                  | —                    |

Before the change, Home said «Waiting 1 min» from the first seconds.

## Checks

- `needs-you.test.ts`:
  - «Just now» to 59.999 s, then «Waiting 1 min» and «Waiting 12 min»;
  - nothing for a time that isn't one;
  - the knock wins for a guest only.
  - The minute's bound and the guest-only rule were seen failing under their mutants.
- `needs.test.ts`: a guest's knock is kept as `since`; another kind keeps none.
- `home-needs.spec.ts` still reads «Waiting 2 min» for the fixture's knock two minutes old.
