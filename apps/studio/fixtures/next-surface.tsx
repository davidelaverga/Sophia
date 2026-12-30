// The Violet pilot's surface (VP-04): three specs built by code, rendered through SurfaceHost with simulated handlers
// (600 ms a press), and one deliberately invalid spec that shows the plain list. Fictional people and the project Finch,
// no account and no API. `?refuse=1` makes writes refuse; `?fail=1` makes one card throw while it renders (the others
// stand); `?theme=dark|light` sets the Studio's appearance (the pilot root keeps its own light ground).
import '@fontsource-variable/geist/wght.css'
import { StrictMode, useMemo } from 'react'
import { createRoot } from 'react-dom/client'
import { bootTheme } from '../src/app/theme.ts'
import '../src/app/theme.css'
import { SophiaLight } from '../src/features/light/SophiaLight.tsx'
import { DEMO_CANDIDATES, demoSpecs, invalidSpec, simulatedHandlers } from '../src/next/surface/fixtures/demo-data.ts'
import { SurfaceHost } from '../src/next/surface/SurfaceHost.tsx'
import '../src/next/theme/violet.css'
import '../src/next/theme/field.css'

const root = document.getElementById('root')
if (!root) throw new Error('next-surface.html must contain #root')

const query = new URLSearchParams(location.search)
bootTheme(query.get('theme') ?? 'light')

const FAILING = 'reply:5d21c8a0'

function Page() {
  const handlers = useMemo(() => simulatedHandlers({ delayMs: 600, refuse: query.get('refuse') === '1' }), [])
  const specs = useMemo(() => demoSpecs(), [])
  const invalid = useMemo(() => [invalidSpec()], [])
  const beforeCard = useMemo(
    () =>
      query.get('fail') === '1'
        ? (id: string) => {
            if (id === FAILING) throw new Error('A card failed on purpose (simulated).')
          }
        : undefined,
    [],
  )
  return (
    <main data-next>
      <div className="vn-light">
        <SophiaLight mode="rest" target={null} attention={null} working={false} />
      </div>
      <div className="vn-page">
        <p className="vn-note" role="note">
          Simulated · fictional Finch content, no account
        </p>
        <section className="vs-section" aria-labelledby="surface-head">
          <h1 id="surface-head" className="vs-section-head">
            Cards from specs
          </h1>
          <SurfaceHost specs={specs} candidates={DEMO_CANDIDATES} handlers={handlers} beforeCard={beforeCard} />
        </section>
        <section className="vs-section" aria-labelledby="invalid-head" data-case="invalid">
          <h2 id="invalid-head" className="vs-section-head">
            A spec that fails validation
          </h2>
          <SurfaceHost specs={invalid} candidates={DEMO_CANDIDATES} handlers={handlers} />
        </section>
      </div>
    </main>
  )
}

createRoot(root).render(
  <StrictMode>
    <Page />
  </StrictMode>,
)
