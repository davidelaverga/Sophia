// By the simulated evening (self-story.ts), what is no part of Sophia: which evening it is, what is made to fail, and the evening played through.
import { stops, tale } from './self-act.ts'
import { goesOffline, nextDay, startStory, takes } from './self-story.ts'
import { isPlaying, plays, stopsPlaying } from './self-play.ts'
import { hasSound, setSound } from './self-voice.ts'
import { empty, now, set } from '../src/next/self/store.ts'
import './self-strip.css'

interface Serves {
  followedBy: (takes: (text: string) => (() => void) | null) => void
  nextDay: (text: string) => void
}
interface Button {
  label: () => string
  on?: () => boolean
  run: () => void
}
const DAY = 86_400_000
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

let another = false
function goesToNextDay(serves: Serves): void {
  if (another) return
  another = true
  for (const { made, versions, id } of now().things) {
    if (id === 'flat') continue
    for (const at of [made, ...versions.map(({ when }) => when)]) at.setTime(at.getTime() - DAY)
  }
  set({ live: now().live.map((one) => ({ ...one, at: new Date(one.at.getTime() - DAY) })) })
  serves.nextDay(nextDay())
  // It is read again, as when one comes back to the page.
  window.dispatchEvent(new Event('visibilitychange'))
}

const groupsOf = (first: boolean, serves: Serves): readonly (readonly Button[])[] => [
  [
    { label: () => 'The first time', on: () => first, run: evening('first') },
    { label: () => 'Tonight', on: () => !first && !another, run: evening('tonight') },
    { label: () => 'The next day', on: () => another, run: () => goesToNextDay(serves) },
  ],
  [
    { label: () => 'Block the microphone', on: () => tale.deaf, run: () => (tale.deaf = !tale.deaf) },
    {
      label: () => (tale.offline ? 'Bring the connection back' : 'Drop the connection'),
      on: () => tale.offline,
      run: () => goesOffline(!tale.offline),
    },
    { label: () => 'Break the letter', on: () => tale.stuck, run: () => (tale.stuck = !tale.stuck) },
  ],
  [
    {
      label: () => (isPlaying() ? 'Stop playing' : 'Play it through'),
      on: isPlaying,
      run: () => (isPlaying() ? stopsPlaying() : void plays()),
    },
    { label: () => 'Sound', on: hasSound, run: () => setSound(!hasSound()) },
    {
      label: () => 'Evening',
      on: isEvening,
      run: () =>
        goesTo((fx) => [...fx.filter((one) => !one.startsWith('map=at-')), isEvening() ? 'map=at-11' : 'map=at-21']),
    },
  ],
]

/** The evening is on, and by it, at the foot of the page, what it can be made to do. */
export function startEvening(first: boolean, serves: Serves): void {
  startStory(first)
  serves.followedBy(takes)
  const box = document.createElement('details')
  box.className = 'tale'
  const name = document.createElement('summary')
  name.textContent = 'Simulation'
  box.append(name)
  const buttons: (() => void)[] = []
  const draw = () => {
    for (const one of buttons) one()
  }
  for (const group of groupsOf(first, serves)) {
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
