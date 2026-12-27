// Asking for the sign-in email once more, for both sign-ins (SignIn.tsx, next/way-in): once the wait has passed it counts down,
// sends, and says so. A refusal waits as long as it says, or Auth's window when it says too many and gives no time; a send that
// never answers ends after a write's 90 s as not confirmed, and waits the window too, since the email may still arrive.
import { useEffect, useState } from 'react'
import { WRITE_TIMEOUT_MS } from '../api/timeouts.ts'
import { EMAIL_NOT_CONFIRMED, waitAfter } from './auth-words.ts'
import { endsWithin } from './deadline.ts'
import { useSlow } from './useSlow.ts'

/** How long a new email waits before it can be asked for again, in seconds: hosted Supabase Auth's own window per
 * address. Asked sooner, it answers how long is left, and the countdown takes that. */
const RESEND_AFTER = 60

/**
 * How long an email or a code may take before it is said not confirmed: Supabase's calls have no limit of their own,
 * and each is a write, which the Studio gives 90 s (CONTRIBUTING, «No wait is endless»; docs/plans/signin-limits.md).
 */
export const AUTH_LIMIT_MS = WRITE_TIMEOUT_MS

/**
 * A sign-in email that ends: sent, refused, or not confirmed once a write's time has passed, said in `words` (a first
 * one, with no code field yet, says what still works if it arrives).
 */
export const sendInTime = (sending: Promise<void>, words = EMAIL_NOT_CONFIRMED) =>
  endsWithin(sending, AUTH_LIMIT_MS, words)

export function useSendAgain(email: string, send: (email: string) => Promise<void>) {
  // Counted from when it may be asked again, not by subtracting ticks: a throttled background tab still reads true.
  const [until, setUntil] = useState(() => Date.now() + RESEND_AFTER * 1000)
  const [now, setNow] = useState(() => Date.now())
  const [sending, setSending] = useState(false)
  const [said, setSaid] = useState<{ text: string; failed: boolean }>({ text: '', failed: false })
  // A long send says so once it has lasted, as every long wait in the Studio does.
  const slow = useSlow(sending)
  const left = Math.max(0, Math.ceil((until - now) / 1000))
  useEffect(() => {
    const tick = left > 0 ? setInterval(() => setNow(Date.now()), 1000) : undefined
    return () => clearInterval(tick)
  }, [left])
  const waitFor = (seconds: number) => {
    setNow(Date.now())
    setUntil(Date.now() + seconds * 1000)
  }
  const waiting = left > 0 || sending
  const again = async () => {
    if (waiting) return
    setSending(true)
    setSaid({ text: 'Sending…', failed: false })
    try {
      await sendInTime(send(email))
      setSaid({ text: 'Sent again. Only the newest link and code work.', failed: false })
      waitFor(RESEND_AFTER)
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Could not send it again.'
      setSaid({ text: message, failed: true })
      waitFor(message === EMAIL_NOT_CONFIRMED ? RESEND_AFTER : waitAfter(message, RESEND_AFTER))
    }
    setSending(false)
  }
  return { left, waiting, said, slow, again }
}
