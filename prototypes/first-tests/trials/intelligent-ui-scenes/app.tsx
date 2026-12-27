import { ThemeProvider, library } from '@openuidev/intelligent-ui-library'
import { Renderer } from '@openuidev/react-lang'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { scenes, type Scene } from './scenes'
import { LiveSession } from './live'
import tokens from './tokens.json'
import './app.css'

const RATE = 100 // tokens a second, picked for the replay; not a measurement
const violet = {
  fontBody: '"Geist Variable", system-ui, sans-serif', fontHeading: '"Geist Variable", system-ui, sans-serif',
  fontLabel: '"Geist Variable", system-ui, sans-serif', fontNumbers: '"Geist Variable", system-ui, sans-serif',
  intelligentFont: '"Geist Variable", system-ui, sans-serif',
  intelligentCanvas: '#ffffff', intelligentInk: '#1d1b22', intelligentOnInk: '#fbf8f3', intelligentMuted: '#575168', intelligentFaint: '#6f6982',
  intelligentSurface: '#f6f4fb', intelligentSurfaceStrong: '#ece7f6', intelligentBorder: '#e4deef', intelligentBorderStrong: '#d3cae6',
  intelligentFocus: '#6d5bd0', intelligentRangeThumb: '#5546b8', intelligentRangeTrack: '#e4deef',
  intelligentPurple: '#5546b8', intelligentPurpleSoft: '#efebfa', intelligentSuccess: '#0f6b5b', intelligentSuccessSoft: '#e3f1ed',
  intelligentWarning: '#8f5717', intelligentWarningSoft: '#fbf1e4', intelligentDanger: '#a8375a', intelligentDangerSoft: '#f9e8ee',
  intelligentBadgeSuccess: '#0f6b5b', intelligentBadgeSuccessSoft: '#e3f1ed', intelligentBadgeWarning: '#8f5717', intelligentBadgeWarningSoft: '#fbf1e4',
  intelligentChart1: '#6d5bd0', intelligentChart2: '#0f6b5b', intelligentChart3: '#b0a0f6', intelligentChart4: '#c98436', intelligentChart5: '#a8375a', intelligentChart6: '#575168',
  intelligentRadiusSm: '8px', intelligentRadiusMd: '12px', intelligentRadiusLg: '14px', intelligentRadiusXl: '20px',
  textNeutralPrimary: '#1d1b22', textNeutralSecondary: '#575168', interactiveAccentDefault: '#1d1b22', interactiveAccentHover: '#38343f', interactiveAccentPressed: '#38343f',
} as Record<string, string>

type State = Record<string, unknown>
const plain = (v: unknown): unknown => (v && typeof v === 'object' && 'value' in v ? (v as { value: unknown }).value : v)

function useReplay(scene: Scene): { text: string; busy: boolean; replay: () => void; skip: () => void; run: number } {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches || location.hash.includes('still')
  const [n, setN] = useState(still ? Infinity : 0)
  const [run, setRun] = useState(0)
  const seen = useRef(new Set<string>())
  useEffect(() => {
    if (still || (run === 0 && seen.current.has(scene.id))) return setN(Infinity)
    setN(0)
    const perMs = (scene.program.length / tokens[scene.id as keyof typeof tokens]) * (RATE / 1000)
    const from = performance.now() + 500
    const t = setInterval(() => {
      const at = Math.floor((performance.now() - from) * perMs)
      if (at >= scene.program.length) { clearInterval(t); seen.current.add(scene.id); setN(Infinity) } else if (at > 0) setN(at)
    }, 50)
    return () => clearInterval(t)
  }, [scene, run, still])
  useEffect(() => setRun(0), [scene])
  return { text: scene.program.slice(0, n), busy: n !== Infinity, replay: () => setRun((r) => r + 1), skip: () => { seen.current.add(scene.id); setRun(0); setN(Infinity) }, run }
}

const Orb = ({ size, live }: { size: number; live?: boolean }) => <span className="orb" data-live={live || undefined} style={{ width: size, height: size }} aria-hidden="true" />

/** The Finch screen on the canvas. The panel's values move it through CSS variables and three words. */
function Design({ state }: { state: State }) {
  const get = <T,>(k: string, d: T): T => (k in state ? (plain(state[k]) as T) : d)
  const css = { '--a': get('$accent', '#1d1b22'), '--r': `${get('$round', 8)}px`, '--g': `${get('$air', 22)}px` } as React.CSSProperties
  return (
    <div className="design" style={css}>
      <b className="d-brand">Finch</b>
      <h3>{get('$title', 'Request time off')}</h3>
      <div className="d-cols">
        <div className="d-form">
          <div><small>Dates</small><span className="d-field">11 Jan – 15 Jan</span></div>
          {get('$note', true) && <div><small>Note (optional)</small><span className="d-field d-note">Anything your approver should know</span></div>}
          <span className="d-send">Send request</span>
        </div>
        <div className="d-side"><strong>5 days</strong>{get('$days', true) && <span>18 left this year</span>}<span>Approver: Noor</span></div>
      </div>
    </div>
  )
}

function App() {
  const first = scenes.find((s) => location.hash.includes(s.id)) ?? scenes[0]!
  const [scene, setScene] = useState<Scene>(first)
  const [live, setLive] = useState(location.hash.includes('live'))
  const [sent, setSent] = useState<string | null>(null)
  const [state, setState] = useState<State>({})
  const [code, setCode] = useState(false)
  const { text, busy, replay, skip, run } = useReplay(scene)
  const end = useRef<HTMLDivElement>(null)
  const go = (s: Scene): void => { setLive(false); setScene(s); setSent(null); setState({}); history.replaceState(null, '', `#${s.id}`) }
  const act = useCallback((e: { type: string; humanFriendlyMessage?: string; params?: Record<string, unknown> }) => {
    const said = e.humanFriendlyMessage ?? (e.params?.['message'] as string | undefined)
    if (said) { setSent(said); setTimeout(() => end.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 60) }
  }, [])
  const view = useMemo(() => (
    <ThemeProvider key={`${scene.id}-${run}`} mode="light" lightTheme={violet}>
      <Renderer response={text} library={library} isStreaming={busy} onAction={act as never} onStateUpdate={setState}
        onError={(errors) => { if (!busy && errors.length) console.error('view errors', JSON.stringify(errors)) }} />
    </ThemeProvider>
  ), [scene, run, text, busy, act])
  useEffect(() => { const t = document.querySelector<HTMLElement>('.tabs [aria-pressed=true]'); t?.parentElement?.scrollTo({ left: t.offsetLeft - 60 }) }, [scene])
  const mine = scenes.filter((s) => s.place === scene.place)
  const count = tokens[scene.id as keyof typeof tokens]

  const you = <p className="you"><span className="sr">You: </span>{scene.ask}</p>
  const her = <div className="her"><Orb size={26} live={busy} /><p><span className="sr">Sophia: </span>{scene.say}</p></div>
  const after = sent && (
    <div className="after" ref={end} role="status">
      <p className="you">{sent}</p>
      <div className="her"><Orb size={26} /><p>{scene.back} <em>Simulated. Nothing was changed or sent.</em></p></div>
    </div>
  )
  const box = <div className="view" data-busy={busy || undefined} aria-busy={busy}>{view}</div>

  return (
    <div className="page">
      <header>
        <div className="title">
          <h1>Sophia with Open Intelligent UI</h1>
          <p>{live ? 'One session that makes and reviews a picture. OpenAI’s models made these pictures and changes, and the times come from two typed test runs. The spoken words are scripted: no voice has run yet.' : 'Six simulations. I wrote each view by hand in the language a model would use, and the real Open Intelligent UI components draw it. No model ran, and Finch’s facts are made up.'}</p>
        </div>
        <nav aria-label="Place">
          {(['conversation', 'studio'] as const).map((p) => (
            <button key={p} aria-pressed={!live && scene.place === p} onClick={() => (live || scene.place !== p) && go(scenes.find((s) => s.place === p)!)}>{p === 'studio' ? 'Studio' : 'Conversation'}</button>
          ))}
          <button aria-pressed={live} onClick={() => { setLive(true); history.replaceState(null, '', '#live') }}>Live session</button>
        </nav>
        {!live && <nav className="tabs" aria-label="Simulation">
          {mine.map((s) => <button key={s.id} aria-pressed={s === scene} onClick={() => go(s)}>{s.tab}</button>)}
        </nav>}
      </header>
      {live ? <main><LiveSession Orb={Orb} /></main> : <>

      <main className="stage" data-shape={scene.shape}>
        {scene.shape === 'inline' && <div className="chat">{you}{her}{box}{after}</div>}
        {scene.shape === 'beside' && <div className="split"><div className="chat">{you}{her}{after}</div>{box}</div>}
        {scene.shape === 'voice' && <div className="voice"><Orb size={104} live /><p className="heard">You said “{scene.ask}”</p><p className="spoken">{scene.say}</p>{box}{after}</div>}
        {scene.place === 'studio' && (
          <div className="studio">
            <div className="versions"><span>B1</span><span className="on">B2</span><p>{scene.shape === 'panel' ? 'You are viewing B2' : 'You are exploring from B2'}</p></div>
            {scene.shape === 'panel'
              ? <div className="split-panel"><div className="frame"><Design state={state} /></div>{box}</div>
              : <div className="frame canvas">{box}</div>}
            <div className="bar">{you}{her}{after}</div>
          </div>
        )}
      </main>

      <footer>
        <div className="notes">
          <p><b>{scene.where}.</b> {scene.notice}</p>
          <div className="press">
            <button onClick={busy ? skip : () => { setSent(null); setState({}); replay() }}>{busy ? 'Skip to the end' : 'Watch it appear again'}</button>
            <button aria-expanded={code} onClick={() => setCode(!code)}>{code ? 'Hide what she writes' : 'See what she writes'}</button>
          </div>
        </div>
        <p className="meta">{count.toLocaleString('en')} tokens, so about {Math.round(count / RATE)} seconds to write in full at the {RATE} tokens a second I assumed for this replay. Components: Open Intelligent UI 0.0.7 by Thesys, MIT licence.</p>
        {code && <pre tabIndex={0}>{text}</pre>}
      </footer>
      </>}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
