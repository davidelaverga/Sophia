// The way in on the pilot's page (docs/plans/one-moment.md): `way=1` opens it signed out, with Auth answered here, so nothing leaves
// the page and nobody is asked for anything real. Any address gets its email at once; the code is 123456 and any other is refused.
// With commas: `slow` (an email and a code take 2 s), `stall` (they never answer), `down` (Auth can't be reached), `limit` (too many
// emails), `known` (this device remembers Mara), `late` (the session's answer takes 9 s). Home's reads, with `fx`: `opens` (each at
// its own time, as on a real line), `slow`, `projects-late`, `empty`.
import { shortName } from '../src/features/voice/room-view.ts'

const KEY = 'fixture.next.way'
export const CODE = '123456'

interface Person {
  id: string
  email: string
}
const asked = new URLSearchParams(window.location.search).get('way')
if (asked !== null) sessionStorage.setItem(KEY, asked)
const ways = new Set((sessionStorage.getItem(KEY) ?? '').split(',').filter(Boolean))

export const onTheWay = (): boolean => ways.size > 0

const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } })
const after = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

async function takes(): Promise<void> {
  if (ways.has('stall')) await new Promise(() => undefined)
  if (ways.has('down')) throw new TypeError('Failed to fetch')
  await after(ways.has('slow') ? 2000 : 420)
}

interface Session {
  user: object
}

async function answers(path: string, body: string, sessionOf: (email?: string) => Session): Promise<Response> {
  if (path.endsWith('/otp')) {
    await takes()
    return ways.has('limit')
      ? json({ code: 429, error_code: 'over_email_send_rate_limit', msg: 'Try after 41 seconds.' }, 429)
      : json({})
  }
  if (path.endsWith('/verify')) {
    await takes()
    const given: unknown = JSON.parse(body)
    const of = (name: string) => (typeof given === 'object' && given !== null ? String(Reflect.get(given, name)) : '')
    const [email, token] = [of('email'), of('token')]
    return token === CODE ? json(sessionOf(email)) : json({ code: 403, error_code: 'otp_expired', msg: 'Expired' }, 403)
  }
  // A link that carries a session (`#access_token=…&refresh_token=…`) is asked whose it is.
  if (path.endsWith('/user')) return json(sessionOf().user)
  if (path.endsWith('/token')) return json(sessionOf())
  if (path.endsWith('/logout')) return new Response(null, { status: 204 })
  return json({})
}

/** Signed out as it opens, unless this is only the tab going on. */
export function startWay(person: Person, sessionOf: (person: Person) => Session): void {
  if (asked !== null) {
    for (const key of Object.keys(localStorage)) if (/^sb-.+-auth-token$/u.test(key)) localStorage.removeItem(key)
    localStorage.removeItem('sophia.remembered.v1')
    localStorage.removeItem('sophia.remembered.asked.v1')
    if (ways.has('known'))
      localStorage.setItem(
        'sophia.remembered.v1',
        JSON.stringify({ account: person.id, email: person.email, name: shortName(person.email) }),
      )
  }
  const passOn = window.fetch.bind(window)
  window.fetch = async (input, init) => {
    const { pathname } = new URL(input instanceof Request ? input.url : String(input), window.location.href)
    if (!pathname.startsWith('/synthetic-auth/')) return passOn(input, init)
    const body = input instanceof Request ? await input.text() : typeof init?.body === 'string' ? init.body : ''
    return answers(pathname, body, (email = person.email) => sessionOf({ ...person, email }))
  }
}

/** How long each of Home's reads takes with `fx=opens`. */
const OPENS: readonly (readonly [RegExp, number])[] = [
  [/^\/api\/v1\/projects$/u, 700],
  [/^\/api\/v1\/me\/needs$/u, 1300],
  [/\/(plans|snapshot)$/u, 1500],
  [/^\/api\/v1\/projects\/[^/]+$/u, 1500],
  [/^\/api\/v1\/personal$/u, 1900],
]
export const opensIn = (path: string): number => OPENS.find(([of]) => of.test(path))?.[1] ?? 0
