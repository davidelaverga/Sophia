// The Violet pilot's look (VP-01, e2e/next-look.spec.ts): the field, Sophia's light at rest in it, and three
// cards, the primary pill in ink (Davide's choice over violet). Static markup over fictional Finch content, no
// account and no API. `?theme=dark|light` sets the Studio's appearance (the pilot root keeps its own light ground).
import '@fontsource-variable/geist/wght.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { bootTheme } from '../src/app/theme.ts'
import '../src/app/theme.css'
import { SophiaLight } from '../src/features/light/SophiaLight.tsx'
import { ActionCard } from '../src/next/cards/ActionCard.tsx'
import { PillCard } from '../src/next/cards/PillCard.tsx'
import { TilesCard } from '../src/next/cards/TilesCard.tsx'
import '../src/next/theme/violet.css'
import '../src/next/theme/field.css'
import '../src/next/theme/orb.css'

const root = document.getElementById('root')
if (!root) throw new Error('next-look.html must contain #root')

bootTheme(new URLSearchParams(location.search).get('theme') ?? 'light')

createRoot(root).render(
  <StrictMode>
    <main data-next>
      <div className="vn-light">
        <SophiaLight mode="rest" target={null} attention={null} working={false} onPaper />
      </div>
      <div className="vn-page">
        <p className="vn-note" role="note">
          Simulated · fictional Finch content, no account
        </p>
        <section className="vn-cards" aria-label="Cards">
          <PillCard />
          <TilesCard who="Luis" />
          <ActionCard />
        </section>
        <div className="vn-dock">
          <button type="button" className="vn-pill vn-room" data-room>
            Enter the room · Finch
          </button>
          <p className="vn-composer" data-composer>
            <span aria-hidden>+</span>
            <span>Ask Sophia · private to you</span>
          </p>
        </div>
      </div>
    </main>
  </StrictMode>,
)
