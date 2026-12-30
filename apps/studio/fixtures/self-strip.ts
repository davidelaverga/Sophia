// By the simulated evening (self-story.ts), what is no part of Sophia: which evening it is, what is made to fail, and the evening played through.
import { plugsBack, stops, tale } from './self-act.ts'
import { goesOffline, nextDay, startStory } from './self-story.ts'
import { isPlaying, plays, stopsPlaying } from './self-play.ts'
import { hasSound, setSound } from './self-voice.ts'
import { heard } from '../src/next/self/sounds.ts'
import { empty, now, set } from '../src/next/self/store.ts'
import type { Fault, SelfServer } from './next-self.ts'
import './self-strip.css'

interface Button {
  label: () => string
  on?: () => boolean
  run: () => void
}
const DAY = 86_400_000
type Fails = 'noStart' | 'stuck' | 'stuckAgain' | 'slow' | 'unchanged' | 'unsaved' | 'unjoined' | 'spent' | 'person'
/** What she makes, as it is made to go wrong, each once. */
const MADE: readonly (readonly [Fails, string])[] = [
  ['noStart', 'Fail to start it'],
  ['stuck', 'Break it halfway'],
  ['stuckAgain', 'Break it again'],
  ['slow', 'Take long'],
  ['unchanged', 'Fail to change it'],
  ['unsaved', 'Fail to save it'],
  ['unjoined', 'Fail to join them'],
  ['spent', 'Nothing more today'],
  ['person', 'A page wants a person'],
]
const madeOf = (): readonly Button[] =>
  MADE.map(([is, name]) => ({ label: () => name, on: () => tale[is], run: () => (tale[is] = !tale[is]) }))
/** The same page with another of the evenings, or at another hour. */
function goesTo(change: (fx: readonly string[]) => readonly string[]): void {
  const url = new URL(location.href)
  url.searchParams.set('fx', change((url.searchParams.get('fx') ?? '').split(',')).join(','))
  stops()
  empty()
  location.assign(url)
}
const isEvening = () => location.href.includes('map=at-21')
const evening = (is: string) => () => goesTo((fx) => [...fx.filter((one) => !/^self(?:=|$)/u.test(one)), `self=${is}`])

function soundOn(): void {
  setSound(!hasSound())
  heard(hasSound())
}
let another = false
function goesToNextDay(server: SelfServer): void {
  if (another) return
  another = true
  for (const { made, versions, id } of now().things) {
    if (id === 'flat') continue
    for (const at of [made, ...versions.map(({ when }) => when)]) at.setTime(at.getTime() - DAY)
  }
  set({ live: now().live.map((one) => ({ ...one, at: new Date(one.at.getTime() - DAY) })) })
  server.nextDay(nextDay())
  // It is read again, as when one comes back to the page.
  window.dispatchEvent(new Event('visibilitychange'))
}

const groupsOf = (which: string, server: SelfServer): readonly (readonly Button[])[] => [
  [
    { label: () => 'At the table', on: () => which === 'table', run: evening('table') },
    { label: () => 'The first time', on: () => which === 'first', run: evening('first') },
    { label: () => 'Tonight', on: () => which === 'tonight' && !another, run: evening('tonight') },
    { label: () => 'She learns my taste', on: () => which === 'taste', run: evening('taste') },
    { label: () => 'After some months', on: () => which === 'many', run: evening('many') },
    { label: () => 'The next day', on: () => another, run: () => goesToNextDay(server) },
  ],
  [
    { label: () => 'Block the microphone', on: () => tale.deaf, run: () => (tale.deaf = !tale.deaf) },
    { label: () => 'Unplug it as I talk', on: () => tale.unplugged, run: () => (tale.unplugged = !tale.unplugged) },
    { label: () => 'Plug it back in', run: plugsBack },
    { label: () => 'Say nothing', on: () => tale.silent, run: () => (tale.silent = !tale.silent) },
    { label: () => 'Hear me wrong', on: () => tale.mishears, run: () => (tale.mishears = !tale.mishears) },
    { label: () => 'Weaken the connection', on: () => tale.weak, run: () => (tale.weak = !tale.weak) },
    {
      label: () => (tale.offline ? 'Bring the connection back' : 'Drop the connection'),
      on: () => tale.offline,
      run: () => goesOffline(!tale.offline),
    },
  ],
  [
    {
      label: () => (isPlaying() ? 'Stop playing' : 'Play it through'),
      on: isPlaying,
      run: () => (isPlaying() ? stopsPlaying() : void plays(which)),
    },
    { label: () => 'Sound', on: hasSound, run: soundOn },
    {
      label: () => 'Evening',
      on: isEvening,
      run: () =>
        goesTo((fx) => [...fx.filter((one) => !one.startsWith('map=at-')), isEvening() ? 'map=at-11' : 'map=at-21']),
    },
  ],
]

/** The server, as it is made to fail: each until all is well again. */
const NAMES: readonly (readonly [Fault, string])[] = [
  ['refuses', 'Refuse what I send'],
  ['breaks', 'Lose its answer on the way back'],
  ['loses', 'Lose it on the way there'],
  ['hangs', 'Never answer what I send'],
  ['down', 'Server down'],
  ['ends', 'End my session'],
]
const serverOf = (server: SelfServer): readonly Button[] => [
  ...NAMES.map(([is, name]) => ({
    label: () => name,
    on: () => server.fault === is,
    run: () => (server.fault = server.fault === is ? null : is),
  })),
  {
    label: () => 'She takes long',
    on: () => server.takes > LONG,
    run: () => (server.takes = server.takes > LONG ? 2600 : 30_000),
  },
  { label: () => 'She can’t answer the next', on: () => server.fails, run: () => (server.fails = !server.fails) },
]
const LONG = 20_000

/** The evening is on, and by it, at the foot of the page, what it can be made to do. */
export function startEvening(which: string, server: SelfServer): void {
  server.followedBy(startStory(which))
  draws([...groupsOf(which, server), madeOf(), serverOf(server)])
}
/** The talk as it is served, and by it how its server can be made to fail. */
export const startServer = (server: SelfServer): void => draws([serverOf(server)])

function draws(groups: readonly (readonly Button[])[]): void {
  const box = document.createElement('details')
  box.className = 'tale'
  const name = document.createElement('summary')
  name.textContent = 'Simulation'
  box.append(name)
  const buttons: (() => void)[] = []
  const draw = () => {
    for (const one of buttons) one()
  }
  for (const group of groups) {
    const row = document.createElement('div')
    for (const { label, on, run } of group) {
      const button = document.createElement('button')
      button.type = 'button'
      button.addEventListener('click', () => {
        run()
        draw()
      })
      buttons.push(() => {
        button.textContent = label()
        button.ariaPressed = String(on?.() ?? false)
      })
      row.append(button)
    }
    box.append(row)
  }
  draw()
  setInterval(draw, 600)
  document.body.append(box)
}
