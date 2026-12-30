// The Violet pilot's Home (VP-06, first slice) on the repository's fixture API: the same canned needs today's
// fixtures/home.tsx serves (fixture-api.ts), read through the Studio's own `listNeeds`. Simulated: fictional people, the
// fixture project, no account. Query flags: `slow=1` (the read takes 8 s), `refuse=403|401` (the service refuses),
// `empty=1` (nothing waits), `unknown=1` (adds a need of a kind the Studio does not know, after the validated read:
// the validator would refuse it on the wire), `expired=1` (adds one need two hours and one five days past its deadline),
// `room=1` (a second project whose room is live), `decider=sim|late|wild` with `seed=` (a simulated decider suggests the
// opening order inside the guarantees: next-home-decider.ts).
// `window.nextHomeFixture.pressed` lists what was pressed.
import '@fontsource-variable/geist/wght.css'
import { StrictMode, useCallback, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { listNeeds, markNeedSeen } from '../src/api/needs.ts'
import { bootTheme } from '../src/app/theme.ts'
import '../src/app/theme.css'
import { NextHome } from '../src/next/home/NextHome.tsx'
import { useNeedsRead } from '../src/next/home/use-needs-read.ts'
import type { Destination } from '../src/next/home/handlers.ts'
import { answerFor, flagsOf, projectsFor, UNKNOWN_NEED } from './next-home-data.ts'
import { DECIDER_LABEL, deciderMode, simulatedDecider } from './next-home-decider.ts'

declare global {
  interface Window {
    nextHomeFixture?: { pressed: string[] }
  }
}

const root = document.getElementById('root')
if (!root) throw new Error('next-home.html must contain #root')
const query = new URLSearchParams(location.search)
bootTheme(query.get('theme') ?? 'light')
const flags = flagsOf(query)
const PROJECTS = projectsFor(flags)
const mode = deciderMode(query.get('decider'))
const DECIDER = mode
  ? { onDevice: true, port: simulatedDecider(mode, Number(query.get('seed') ?? '7') || 7), label: DECIDER_LABEL }
  : undefined
const TOKEN = 'fixture-token'
const pressed: string[] = []
window.nextHomeFixture = { pressed }
const seen = new Set<string>()

const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } })
const wait = (ms: number, signal?: AbortSignal | null) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => {
      clearTimeout(timer)
      reject(new DOMException('aborted', 'AbortError'))
    })
  })

// The API as the fixture serves it: the needs read and the seen mark; anything else goes to the page's own fetch.
const real = window.fetch.bind(window)
window.fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  const { pathname } = new URL(url, location.href)
  const marked = /^\/api\/v1\/me\/needs\/([^/]+)\/seen$/.exec(pathname)
  if (marked && init?.method === 'POST') {
    const id = decodeURIComponent(marked[1] ?? '')
    seen.add(id)
    pressed.push(`seen ${id}`)
    return new Response(null, { status: 204 })
  }
  if (pathname !== '/api/v1/me/needs') return real(input, init)
  if (flags.slow) await wait(8000, init?.signal)
  if (flags.refuse) return json({ error: { code: 'forbidden', message: 'Not permitted' } }, flags.refuse)
  return json(answerFor(flags, Date.now(), seen))
}

const where = (d: Destination) =>
  d.kind === 'personal' ? `personal ${d.turnId ?? ''}` : `${d.view} ${d.projectId}${JSON.stringify(d.at)}`

function Page() {
  const read = useCallback(async (signal: AbortSignal) => {
    const list = await listNeeds(TOKEN, signal)
    return flags.unknown ? { ...list, needs: [...list.needs, UNKNOWN_NEED] } : list
  }, [])
  const reading = useNeedsRead(read)
  const [last, setLast] = useState('Nothing pressed yet.')
  const navigate = useCallback((d: Destination) => {
    pressed.push(`open ${where(d)}`)
    setLast(`Would open: ${d.path}`)
  }, [])
  const markSeen = useCallback((id: string) => markNeedSeen(TOKEN, id), [])
  const footer = useMemo(
    () => (
      <p className="vn-note" data-fixture-log role="note">
        {last}
      </p>
    ),
    [last],
  )
  return (
    <NextHome
      state={reading.state}
      account="fixture"
      refreshFailed={reading.refreshFailed}
      projects={PROJECTS}
      source="simulated"
      navigate={navigate}
      markSeen={markSeen}
      onRetry={reading.retry}
      onStopWaiting={reading.stop}
      onSignIn={() => setLast('Would sign in again.')}
      footer={footer}
      {...(DECIDER ? { decider: DECIDER } : {})}
    />
  )
}

createRoot(root).render(
  <StrictMode>
    <Page />
  </StrictMode>,
)
