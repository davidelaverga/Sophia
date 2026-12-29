// How the lines of a list move as she changes it (list.ts): one is taken into her light and those under it close up, one after another; or they make way,
// and one is written where she is. What is laid out goes with it, so the sheet, and whatever is under that, is never another from one picture to the next.
import { calm } from '../../../features/home/moves.ts'

const GOES = 'cubic-bezier(0.5, 0, 0.75, 0.4)'
const SETTLES = 'cubic-bezier(0.3, 0.7, 0.1, 1)'
const POPS = 'cubic-bezier(0.2, 1.6, 0.4, 1)'
/** So long a line is written, and so long it takes to be taken off. */
export const WRITES = 340
const [OFF, CLOSES, OPENS] = [300, 380, 300]
/** Those under it come to rest one after another, and go a little too far. */
const [NUDGE, APART, SOME] = [420, 26, 9]

/** From its left to its right, as one writes; `--written` says how far (things.css). */
export const writes = (words: HTMLElement, ms: number, delay = 0): Promise<unknown> =>
  words.animate([{ '--written': 0 }, { '--written': 1 }] as Keyframe[], {
    duration: ms,
    delay,
    easing: 'linear',
    fill: 'backwards',
  }).finished

/** Its words go back into her, and what one ticks it by after them. */
export async function goesOff(tick: HTMLElement): Promise<void> {
  const [dot, words] = [tick.querySelector('i'), tick.querySelector('span')]
  const timing = { duration: OFF, easing: GOES, fill: 'forwards' as const }
  words?.animate([{ '--written': 1 }, { '--written': 0 }] as Keyframe[], timing)
  await dot?.animate([{ scale: 1 }, { scale: 1, offset: 0.5 }, { scale: 0 }], timing).finished
}
/** Its room closes, and it is gone. */
export async function closesUp(line: HTMLElement, list: HTMLElement): Promise<void> {
  const all = [...list.children]
  const under = all.slice(all.indexOf(line) + 1).slice(0, SOME)
  line.style.overflow = 'clip'
  const closes = line.animate([{ height: `${String(line.offsetHeight)}px` }, { height: '0px' }], {
    duration: CLOSES,
    easing: SETTLES,
    fill: 'forwards',
  })
  for (const [i, one] of under.entries())
    one.animate([{ translate: '0 0' }, { translate: '0 -5px', offset: 0.45 }, { translate: '0 0' }], {
      duration: NUDGE,
      delay: CLOSES * 0.35 + i * APART,
      easing: 'ease-in-out',
    })
  await closes.finished
  line.remove()
}
/** The others make way for it, and it is written. */
export function comesIn(line: HTMLElement, words: HTMLElement, delay: number): void {
  if (calm()) return
  const opens = { duration: OPENS, easing: SETTLES, fill: 'backwards' as const }
  line.animate(
    [
      { height: '0px', overflow: 'clip' },
      { height: `${String(line.offsetHeight)}px`, overflow: 'clip' },
    ],
    // All of a new list has its room soon: what is under it moves once, and not with every line.
    { ...opens, delay: Math.min(delay, OPENS) },
  )
  line.querySelector('i')?.animate([{ scale: 0 }, { scale: 1 }], { ...opens, delay, easing: POPS })
  void writes(words, WRITES, delay)
}
