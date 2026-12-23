// The demo's guide on the pilot's fixture page (`demo=1`, fixtures/next-app.tsx): a strip above the app that names the
// scene in view, says what to press and what to watch, and moves between scenes. A scene opens the page afresh in the
// state it shows (its `fx`), with what earlier scenes left in the browser let go. The pilot's Home also leads to screens
// the pilot has not redrawn, so the strip says when the screen in view is one of those, and offers the way back.
// Fixture only: nothing of it is in the app, and it is not on the page without `demo=1`.
import { PROJECT } from './data.ts'
import { RESEARCH_TASK } from './next-research.ts'
import { SESSION } from './next-studio-data.ts'

interface Scene {
  title: string
  /** The fixture's modes for the scene (fixtures/next-app.tsx lists them). */
  fx: string
  /** Where the scene opens; Home when absent. */
  path?: string
  press: string
  watch: string
}

const HOME = '/'
const STUDIO = `/p/${PROJECT}/studio`

const SCENES: readonly Scene[] = [
  {
    title: 'Home at rest',
    fx: 'map',
    press:
      'Move the pointer over a card, then over the project under it. Press a piece of it, or carry a card anywhere.',
    watch: 'A card lets a thread down to the piece it is about, and says which. A press opens the map right there.',
  },
  {
    title: 'A decision, answered where it is shown',
    fx: 'map,decide=slow',
    press: 'Open the decision, “Should the checklist go…”, and choose one of its two ways.',
    watch: 'Your choice turns to ink, says it is sending, then that it was recorded. No trip to the project.',
  },
  {
    title: 'A decision that changed meanwhile',
    fx: 'map,decide=conflict',
    press: 'Open “A decision is waiting” and choose one.',
    watch:
      'It says why nothing was chosen, and shows the decision as it is now: its whole question, no choice pressed.',
  },
  {
    title: 'A press and its result',
    fx: 'map,seen=slow',
    press: 'Press “Mark seen” on Sophia’s reply.',
    watch: 'The pill works, a tick is drawn, the card leaves and the others glide into its place.',
  },
  {
    title: 'A refusal, with a way back',
    fx: 'map,seen=fail',
    press: 'Press “Mark seen”, then “Try again”.',
    watch: 'The card says why, and the pill you pressed is the retry. The second press goes through.',
  },
  {
    title: 'A message to Sophia',
    fx: 'map,send=slow',
    press: 'Type in “Ask Sophia” and send it.',
    watch: 'Your words stay in view while they are sent; then it says where the answer will be.',
  },
  {
    title: 'A message that is refused',
    fx: 'map,send=refuse',
    press: 'Type in “Ask Sophia” and send it.',
    watch: 'It says nothing was sent, keeps your words, and offers to try again.',
  },
  {
    title: 'Something arrives while you look',
    fx: 'map,arrive',
    press: 'Wait about 15 seconds.',
    watch: 'A mention arrives wearing “new”, and a line above the cards says what changed.',
  },
  {
    title: 'Past their deadline',
    fx: 'map,expired',
    press: 'Open “Everything waiting”, press “Let it go” on one, then “Undo”.',
    watch: 'The row folds away, and can be brought back for six seconds.',
  },
  {
    title: 'While it reads',
    fx: 'map,slow',
    press: 'Only watch: the read takes eight seconds.',
    watch: 'The cards’ shapes hold their places, and “Stop waiting” is offered.',
  },
  {
    title: 'Nothing waits',
    fx: 'map,empty',
    press: 'Only look.',
    watch: 'It says what will show up here, in place of an empty page.',
  },
  {
    title: 'Her sources, as she reads them',
    fx: 'sources',
    path: `/p/${PROJECT}/work#task-${RESEARCH_TASK}`,
    press: 'Only watch for about 25 seconds, then press the line it folds into.',
    watch: 'Each search and page is a row: under way, then what it brought. At the end it says which ones are cited.',
  },
  {
    title: 'When what she reads can’t be loaded',
    fx: 'sources=fail',
    path: `/p/${PROJECT}/work#task-${RESEARCH_TASK}`,
    press: 'Press “Try again” now, and once more after 12 seconds.',
    watch: 'It says she is still at work and what is missing. The research itself never stops.',
  },
  {
    title: 'The Studio loop',
    fx: '',
    path: `${STUDIO}?lens=build&loop=${SESSION}`,
    press: 'Look around: B1 and B2, the approval, the comments.',
    watch: 'The pilot’s other screen. Only the softer outlines reach it; the rest is as it was.',
  },
  {
    title: 'The project as a map',
    fx: 'map',
    path: `/p/${PROJECT}/map`,
    press: 'Go into a goal, open a report, come out with Esc. Scroll to go closer, drag to move.',
    watch:
      'Each goal is built as it gets done: solid is done, violet is under way, an outline is still to do, amber waits on you.',
  },
  {
    title: 'Back at the map, some days later',
    fx: 'map,map=away',
    path: `/p/${PROJECT}/map`,
    press: 'Watch for ten seconds. Then “Show me again” at the top, or go into a goal.',
    watch: 'The model is as you left it. Sophia’s light goes to each thing that changed, and it happens under it.',
  },
  {
    title: 'A question, asked on the map',
    fx: 'map',
    path: `/p/${PROJECT}/map`,
    press: 'Type “Why did two teams leave in week three?” below, press Enter, and watch for half a minute.',
    watch:
      'She goes to your own reports where they stand, then to pages. What she cites stays, joined to what she made.',
  },
]

const SCENE_KEY = 'fixture.next.scene'
/** What a scene must not inherit: the padlock a call shut, a message left unsent, the lens, the build remembered. */
const LET_GO = [
  'sophia.personal.lock.',
  'sophia.personal.draft.',
  'sophia.viewer.',
  'sophia.next.build.',
  'sophia.next.desk.',
  'sophia.map.stood.',
]
const ELSEWHERE = 'You are in another section of the same room. The bar takes you to any other.'
const MOVED = 'You moved on from this scene, to another of the pilot’s screens.'

const STYLE = `
.fixture-label { display: none; }
.tour { position: sticky; top: 0; z-index: 2147483000; display: flex; align-items: center; gap: 20px; box-sizing: border-box; min-height: 58px;
  padding: 8px 16px; background: #1d1b22; color: #f3f0f9; font: 13px/1.35 Geist, system-ui, sans-serif; }
.tour-at { flex: none; display: flex; flex-direction: column; gap: 2px; max-width: 260px; }
.tour-count { color: #b7aaf5; font-size: 11px; letter-spacing: 0.02em; }
.tour-title { font-weight: 600; }
.tour-say { flex: 1; min-width: 0; margin: 0; display: grid; gap: 2px; color: #d9d4e6; }
.tour-say b { color: #b7aaf5; font-weight: 500; margin-right: 6px; }
.tour-go { flex: none; display: flex; gap: 6px; }
.tour button { min-height: 32px; padding: 0 12px; border: 0; border-radius: 8px; background: #34303f; color: inherit;
  font: inherit; cursor: pointer; transition: background-color 120ms ease-out; }
.tour button:hover:not(:disabled) { background: #4a4459; }
.tour button:active:not(:disabled) { background: #5a5370; }
.tour button:focus-visible { outline: 2px solid #b7aaf5; outline-offset: 2px; }
.tour button:disabled { opacity: 0.4; cursor: default; }
.tour button[data-main] { background: #6d5bd0; color: #fff; }
.tour button[data-main]:hover:not(:disabled) { background: #7d6be0; }
.tour[data-away] { background: #3a2c12; }
.tour[data-away] .tour-count, .tour[data-away] .tour-say b { color: #f0c36a; }
html body .places { top: 58px; } html body .shell > .lobby { margin-top: 58px; } @media (max-width: 1000px) { html body .shell:has(> main.mapped) > .lobby { margin-top: 0; } } html body .shell[data-view='studio'] { height: calc(100dvh - 58px); min-height: 0; } html body :is(.studio, .room-stage) { height: calc(100dvh - 58px - var(--topbar)); } html body .page.mapped { --map-h: calc(100dvh - 58px); } html body .shell:has(> .page.mapped) { min-height: calc(100dvh - 58px); }
@media (min-width: 761px) {
  html body .ws[data-section='goals'] .ws-stage { top: 58px; height: calc(100dvh - 58px - var(--topbar)); }
}
html body main[data-next].vh-home, html body [data-next] .vh-page { min-height: calc(100vh - 58px); }
@media (max-width: 760px) { .tour { gap: 8px; } .tour-at { flex: 1; min-width: 0; } .tour-say { display: none; } }
`

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ''): HTMLElementTagNameMap[K] => {
  const made = document.createElement(tag)
  made.className = className
  made.textContent = text
  return made
}

/** The scene the address names (`scene=`, from 1), else the one this tab was on, else the first. */
function sceneAt(): number {
  const named = Number(new URLSearchParams(window.location.search).get('scene') ?? sessionStorage.getItem(SCENE_KEY))
  return Number.isInteger(named) && named >= 1 && named <= SCENES.length ? named - 1 : 0
}

/**
 * A scene's address opens it afresh: what an earlier scene left in this tab and browser is let go before the page reads
 * any of it. So "Again", a reload and a pasted address all show the scene from its start.
 */
export function arriving(): void {
  const search = new URLSearchParams(window.location.search)
  if (search.get('demo') !== '1' || !search.has('scene')) return
  sessionStorage.clear()
  for (const key of Object.keys(localStorage)) {
    if (LET_GO.some((start) => key.startsWith(start))) localStorage.removeItem(key)
  }
}

/** Goes to a scene by its address (arriving does the rest). */
function open(index: number): void {
  const scene = SCENES[index]
  if (!scene) return
  const at = new URL(scene.path ?? HOME, window.location.origin)
  at.searchParams.set('work', 'lost')
  at.searchParams.set('demo', '1')
  at.searchParams.set('scene', String(index + 1))
  at.searchParams.set('fx', scene.fx)
  window.location.assign(at)
}

const button = (label: string, to: number, main = false): HTMLButtonElement => {
  const made = el('button', '', label)
  made.type = 'button'
  made.disabled = to < 0 || to >= SCENES.length
  if (main) made.dataset.main = ''
  made.addEventListener('click', () => open(to))
  return made
}

const line = (label: string, text: string): HTMLSpanElement => {
  const made = el('span', '')
  made.append(el('b', '', label), text)
  return made
}

/** Where the person is against the scene: in it, on another of the pilot's screens, or on one the pilot has not redrawn. */
function placeOf(scene: Scene): 'here' | 'moved' | 'elsewhere' {
  const home = new URL(scene.path ?? HOME, window.location.origin).pathname
  if (window.location.pathname === home) return 'here'
  const pilot = [...document.querySelectorAll('[data-next]')].some((part) => part.getClientRects().length > 0)
  return pilot ? 'moved' : 'elsewhere'
}

/** Draws the strip for the scene and keeps its words true to the screen in view. */
/** `clean=1`: nothing of the fixture is on the page, for showing it to people; kept for the tab as the rest is. */
const CLEAN = 'fixture.next.clean'
function isClean(): boolean {
  if (new URLSearchParams(location.search).get('clean') === '1') sessionStorage.setItem(CLEAN, '1')
  if (sessionStorage.getItem(CLEAN) !== '1') return false
  const style = document.createElement('style')
  style.textContent = '.vp-places > :last-child:not([data-place]), [data-simulated] { display: none !important }'
  document.head.append(style)
  return true
}

export function startTour(): void {
  if (isClean()) return
  const index = sceneAt()
  const scene = SCENES[index]
  if (!scene) return
  sessionStorage.setItem(SCENE_KEY, String(index + 1))
  document.head.append(el('style', '', STYLE))
  const strip = el('aside', 'tour')
  strip.setAttribute('aria-label', 'Demo guide')
  const at = el('div', 'tour-at')
  at.append(
    el('span', 'tour-count', `Simulated demo · ${String(index + 1)} of ${String(SCENES.length)}`),
    el('span', 'tour-title', scene.title),
  )
  const say = el('p', 'tour-say')
  const go = el('div', 'tour-go')
  go.append(button('Back', index - 1), button('Again', index), button('Next', index + 1, true))
  strip.append(at, say, go)
  document.body.prepend(strip)
  let shown = ''
  const tell = (): void => {
    const place = placeOf(scene)
    if (place === shown) return
    shown = place
    strip.toggleAttribute('data-away', place !== 'here')
    if (place === 'here') say.replaceChildren(line('Do', scene.press), line('Watch', scene.watch))
    else
      say.replaceChildren(
        line('Left', place === 'moved' ? MOVED : ELSEWHERE),
        line('Then', 'Press “Again” to come back.'),
      )
  }
  tell()
  window.setInterval(tell, 400)
}
