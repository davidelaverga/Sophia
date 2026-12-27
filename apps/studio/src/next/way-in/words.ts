// What the way in says (docs/plans/one-moment.md), pure: each line says what happens, whose it is and what comes next, and each
// press what it does. New words, to be approved.
import type { Place } from '../../app/route.ts'
import type { AuthState } from '../../app/auth.ts'
import { veiled } from '../../app/remembered.ts'

export const WORDS = {
  title: 'Sign in to Sophia',
  how: 'We’ll email you a link and a code. No password needed.',
  field: 'Your email',
  send: 'Email me a link and a code',
  sending: 'Sending the email…',
  first: 'First time here? This also creates your account.',
  keep: 'Remember me on this device',
  keeps: 'Your name, email and figure stay on this device, even after you sign out.',
  others: 'Sign in another way',
  mine: 'Use my email instead',
  check: 'Check your email',
  checkHow: 'Type the code from the email, or open its link in this browser.',
  code: 'Code from the email',
  enter: 'Sign in with this code',
  entering: 'Checking the code…',
  another: 'Use another email',
  again: 'Send a new email',
  empty: 'Type your email first.',
  offline: 'You’re offline. Connect to the internet to get your email.',
  offer: 'Is this your account?',
  yes: 'Yes, sign me in',
  no: 'No, it isn’t mine',
  late: 'This can take up to a minute. Keep this page open.',
  slow: 'It’s taking longer than usual. You can keep waiting or start over.',
  over: 'Start over',
} as const

export const signInAs = (name: string) => `Sign in as ${name}`
export const emailsTo = (email: string) => `We’ll email a link and a code to ${veiled(email)}. No password needed.`
export const isNot = (name: string) => `I’m not ${name}`
export const forgotten = (name: string) => `${name} is no longer remembered on this device.`
export const sentTo = (email: string) => `Sent to ${email}`
export const opensMail = (name: string) => `Open ${name}`
export const againIn = (seconds: number) => (seconds > 0 ? `Send a new email in ${String(seconds)} s` : WORDS.again)
export const offers = (account: string) =>
  `This link signs you in to Sophia as ${account}. Continue only if that address is yours.`

/** What is going on once there is nothing left for the person to do. */
export const opening = (status: AuthState['status'], to: Place | 'project'): string =>
  status === 'signed_in' ? OPENING[to] : 'Signing you in'
const OPENING: Record<Place | 'project', string> = {
  home: 'Opening your Home',
  work: 'Opening your projects',
  personal: 'Opening your space',
  project: 'Opening your project',
}
export const stillOpening = (words: string) => `Still ${words.charAt(0).toLowerCase()}${words.slice(1)}`

/** Where in the sign-in they are; `works`: they asked to see how Sophia works. */
export type At = 'address' | 'ways' | 'works' | 'sent'
export type Step = At | 'offer' | 'opening'

/** What the one piece holds. `sent`: an email is on its way, or they chose another way. */
export function stepOf(status: AuthState['status'], guest: boolean, at: At): Step {
  if (status === 'link_offer') return 'offer'
  if (status === 'signed_out' || guest) return at
  return 'opening'
}
