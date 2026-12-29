import { lasted } from '../../app/time-words.ts'

/** How long they have waited: "just now", then "5 min" (app/time-words.ts). */
export function waitedFor(requestedAt: string, now: number): string {
  const waited = now - Date.parse(requestedAt)
  return waited < 60_000 ? 'just now' : lasted(waited)
}
