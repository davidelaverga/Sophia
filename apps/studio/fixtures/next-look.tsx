// The Violet pilot's look (VP-01, e2e/next-look.spec.ts): the field, Sophia's light at rest in it, and the same three
// cards twice, differing only in the primary pill (A ink, B violet). Static markup over fictional Finch content, no
// account and no API. `?theme=dark|light` sets the Studio's appearance (the pilot root keeps its own light ground).
import '@fontsource-variable/geist/wght.css'
import { StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { bootTheme } from '../src/app/theme.ts'
import '../src/app/theme.css'
import { SophiaLight } from '../src/features/light/SophiaLight.tsx'
import '../src/next/theme/violet.css'
import '../src/next/theme/field.css'

const root = document.getElementById('root')
if (!root) throw new Error('next-look.html must contain #root')

bootTheme(new URLSearchParams(location.search).get('theme') ?? 'light')

/** A card's scope line: whose it is, a state in words, and that it is not live. */
function Scope({ who, state, word }: { who: string; state: 'ok' | 'wait' | 'stop'; word: string }) {
  return (
    <p className="vn-scope" data-scope>
      <span>{who}</span>
      <span className="vn-state" data-state={state}>
        {word}
      </span>
      <span className="vn-sim">simulated</span>
    </p>
  )
}

function Sentence({ children }: { children: ReactNode }) {
  return (
    <p className="vn-sentence">
      <span className="vn-icon" aria-hidden />
      <span>{children}</span>
    </p>
  )
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="vn-tile">
      <span className="vn-tile-label">{label}</span>
      <span className="vn-tile-value">{value}</span>
    </div>
  )
}

function PillCard() {
  return (
    <article className="vn-card" data-card="pill">
      <Sentence>
        Your note on <strong>Finch B2</strong> is saved.
      </Sentence>
      <Scope who="only you" state="ok" word="Done" />
    </article>
  )
}

function TilesCard() {
  return (
    <article className="vn-card" data-card="tiles">
      <Sentence>
        Luis pinned <strong>2 comments</strong> on Finch B2 before the review.
      </Sentence>
      <Scope who="Finch · shared with 3" state="wait" word="Waiting on Luis" />
      <div className="vn-tiles">
        <Tile label="Report" value="Finch B2 · checked" />
        <Tile label="Transcript" value="Room · 14 Dec" />
      </div>
    </article>
  )
}

function ActionCard() {
  return (
    <article className="vn-card" data-card="action">
      <Sentence>
        Finch B2 is <strong>ready for your approval</strong>.
      </Sentence>
      <Scope who="Finch · shared with 3" state="wait" word="Waiting on you" />
      <div className="vn-actions">
        <button type="button" className="vn-pill" data-kind="secondary">
          Not yet
        </button>
        <button type="button" className="vn-pill" data-kind="primary">
          Approve B2
        </button>
      </div>
    </article>
  )
}

function Candidate({ id, title }: { id: 'a' | 'b'; title: string }) {
  return (
    <section className="vn-candidate" data-candidate={id} aria-labelledby={`vn-title-${id}`}>
      <h2 className="vn-candidate-title" id={`vn-title-${id}`}>
        {title}
      </h2>
      <PillCard />
      <TilesCard />
      <ActionCard />
    </section>
  )
}

createRoot(root).render(
  <StrictMode>
    <main data-next>
      <div className="vn-light">
        <SophiaLight mode="rest" target={null} attention={null} working={false} />
      </div>
      <div className="vn-page">
        <p className="vn-note" role="note">
          Simulated · fictional Finch content, no account
        </p>
        <div className="vn-candidates">
          <Candidate id="a" title="Candidate A · ink" />
          <Candidate id="b" title="Candidate B · violet" />
        </div>
        <div className="vn-dock">
          <button type="button" className="vn-pill vn-room" data-room>
            Join the room · Finch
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
