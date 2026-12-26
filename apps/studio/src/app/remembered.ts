// Who asked this device to remember them (docs/plans/one-moment.md): their name and address, to be greeted by at the sign-in,
// also after they sign out. Only whoever asked for it is kept; it is one person's at most, and gone as they say it isn't them.
// It signs nobody in: the email does, as ever. Storage may refuse: then nobody is remembered.
import { accountOf } from './auth-callback.ts'
import type { Identity } from './dev-identity.ts'

const KEY = 'sophia.remembered.v1'
/** They asked, and aren't in yet: the email's link may be opened in another tab. */
const ASKED = 'sophia.remembered.asked.v1'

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

export const askedToRemember = (on = store()): boolean => tried(() => on?.getItem(ASKED) === '1', false)

export function askToRemember(asks: boolean, on = store()): void {
  tried(() => {
    if (asks) on?.setItem(ASKED, '1')
    else on?.removeItem(ASKED)
  }, undefined)
}

/** Once they are in: whoever asked is kept, and whoever was kept already is kept as they are now. An address is what the
 * email goes to: an account without one is nobody to greet. */
export function rememberIfAsked(identity: Pick<Identity, 'name' | 'token'>, name: string, on = store()): void {
  const account = accountOf(identity)
  const known = remembered(on)?.account === account
  if ((!askedToRemember(on) && !known) || !identity.name.includes('@')) return
  askToRemember(false, on)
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
