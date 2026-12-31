// Who asked this device to remember them (docs/plans/one-moment.md): their name and address, to be greeted by at the sign-in,
// also after they sign out. Only whoever asked for it is kept; it is one person's at most, and gone as they say it isn't them.
// It signs nobody in: the email does, as ever. Storage may refuse: then nobody is remembered.
import { accountOf } from './auth-callback.ts'
import type { Identity } from './dev-identity.ts'

const KEY = 'sophia.remembered.v1'
/** They asked, and aren't in yet: the email's link may be opened in another tab. It is kept with the address that link went to. */
const ASKED = 'sophia.remembered.asked.v1'
/** For so long it is still of whoever asked: a link goes stale in a day, and a provider is back in a moment. */
const LASTS = { sent: 24 * 3600_000, ticked: 10 * 60_000 }

export interface Remembered {
  account: string
  email: string
  name: string
}
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function store(): Store | null {
  try {
    return (globalThis as { localStorage?: Storage }).localStorage ?? null
  } catch {
    return null
  }
}

const isText = (v: unknown): v is string => typeof v === 'string' && v !== ''

export function readRemembered(text: string | null): Remembered | null {
  try {
    const is: unknown = JSON.parse(text ?? 'null')
    if (typeof is !== 'object' || is === null) return null
    const [account, email, name] = ['account', 'email', 'name'].map((k): unknown => Reflect.get(is, k))
    return isText(account) && isText(email) && isText(name) ? { account, email, name } : null
  } catch {
    return null
  }
}

function tried<T>(what: () => T, otherwise: T): T {
  try {
    return what()
  } catch {
    return otherwise
  }
}

export const remembered = (on = store()): Remembered | null =>
  tried(() => readRemembered(on?.getItem(KEY) ?? null), null)

interface Asked {
  /** Where the link they asked for went; null until one does, and for whoever comes in without one. */
  email: string | null
  at: number
}

function asked(on: Store | null, now: number): Asked | null {
  const is: unknown = tried(() => JSON.parse(on?.getItem(ASKED) ?? 'null') as unknown, null)
  if (typeof is !== 'object' || is === null) return null
  const [email, at] = ['email', 'at'].map((k): unknown => Reflect.get(is, k))
  if ((email !== null && !isText(email)) || typeof at !== 'number') return null
  const age = now - at
  return age >= 0 && age < (email === null ? LASTS.ticked : LASTS.sent) ? { email, at } : null
}

const keepAsked = (is: Asked | null, on: Store | null) =>
  tried(() => {
    if (is) on?.setItem(ASKED, JSON.stringify(is))
    else on?.removeItem(ASKED)
  }, undefined)

export const askedToRemember = (on = store(), now = Date.now()): boolean => asked(on, now) !== null

export const askToRemember = (asks: boolean, on = store(), now = Date.now()): void =>
  keepAsked(asks ? { email: null, at: now } : null, on)

/** The link goes to this address: whoever comes in as another didn't ask for it. */
export function askedAs(email: string, on = store(), now = Date.now()): void {
  if (asked(on, now)) keepAsked({ email: email.trim(), at: now }, on)
}

const sameAddress = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

/** Once they are in: whoever asked is kept, and whoever was kept already is kept as they are now. An address is what the
 * email goes to: an account without one is nobody to greet. */
export function rememberIfAsked(
  identity: Pick<Identity, 'name' | 'token'>,
  name: string,
  on = store(),
  now = Date.now(),
): void {
  if (!identity.name.includes('@')) return
  const account = accountOf(identity)
  const known = remembered(on)?.account === account
  const ask = asked(on, now)
  const theirs = ask !== null && (ask.email === null || sameAddress(ask.email, identity.name))
  if (!theirs && !known) return
  if (theirs) keepAsked(null, on)
  const is: Remembered = { account, email: identity.name, name }
  tried(() => on?.setItem(KEY, JSON.stringify(is)), undefined)
}

export function forgetRemembered(on = store()): void {
  tried(() => on?.removeItem(KEY), undefined)
}

/** «m•••@company.com»: enough for its owner to know it, and for nobody else to have it. */
export function veiled(email: string): string {
  const at = email.lastIndexOf('@')
  return at < 1 ? email : `${email.charAt(0)}•••${email.slice(at)}`
}
