// What Mara can write in the simulated evening and be followed (self-story.ts): what is said of what is open, and what can be made or
// changed. Anything else she answers as she answers any words (next-self.ts).
import { hers, note, opens, rest, thingOf } from '../src/next/self/acts.ts'
import { meant } from '../src/next/self/named.ts'
import { now, set } from '../src/next/self/store.ts'
import { Checklist } from '../src/next/self/things/list.ts'
import { Spring } from '../src/next/self/spring.ts'
import type { Act } from '../src/next/self/store.ts'
import { act } from './self-act.ts'
import { changesPart, letterNow, takesOut } from './self-letter.ts'
import { paintsSea, seaNow } from './self-sea.ts'
import { checksTrain, plansWeekend, weekendNow } from './self-weekend.ts'

type Does = () => void
type Reads = (words: string, text: string) => Does | null

/** The first of the ways is yes, and the last one no; asked which, neither is an answer. */
function agrees(words: string, choices: readonly Act[]): Act | null {
  if (choices.some(({ equal }) => equal)) return null
  if (/^(?:yes|ok|sure|keep|do it|please|go on)/u.test(words)) return choices[0] ?? null
  return /^(?:no|not|don|take|put)/u.test(words) ? (choices.at(-1) ?? null) : null
}
/** An answer to what she asks, as by its button: what she is at waits for it, and isn't stopped. */
export function answered(text: string): Does | null {
  const [words, { choices }] = [text.toLowerCase(), now()]
  const said = meant(words, choices) ?? agrees(words, choices)
  if (!said) return null
  return () => {
    set({ choices: [] })
    said.run()
  }
}
const ofPart: Reads = (words) => {
  const letter = letterNow()
  if (!letter || now().open !== 'letter') return null
  const how = /short|brief|less/u.test(words) ? 'shorter' : /warm|kind|soft|love|gentl/u.test(words) ? 'warmer' : null
  if (how)
    return () => {
      set({ part: now().part ?? 'miss' })
      changesPart(how)
    }
  const { part } = now()
  if (part === null || !/take|remove|delete|out/u.test(words)) return null
  return act(async (a) => {
    await takesOut(letter, part, a)
    rest()
  })
}
const adding: Reads = (words, text) => {
  if (!words.startsWith('add ')) return null
  return () => {
    const list = thingOf('flat')
    if (!(list instanceof Checklist)) return rest()
    opens('flat')
    const what = text.replace(/^add /iu, '').replace(/ (?:to|for) (?:the )?(?:list|flat).*$/iu, '')
    list.add(what, 'sophia')
    note('Added it to the list')
    hers('rest', 'added it to the list', { short: 'It’s the last line.' })
  }
}
const DAYS = ['friday', 'saturday', 'sunday']
const ofWeekend: Reads = (words) => {
  const weekend = weekendNow()
  if (!weekend) return null
  if (/train|timetable/u.test(words)) return checksTrain
  const [what] = /dinner|walk|cook|lunch|breakfast|market/u.exec(words) ?? []
  const block = weekend.blocks.find(({ name }) => what && name.toLowerCase().includes(what))
  if (!block) return null
  const named = DAYS.findIndex((day) => words.includes(day))
  const day = named === -1 ? block.day : named
  const by = words.includes('earl') ? -1 : words.includes('lat') ? 1 : 0
  if (by === 0 && day === block.day) return null
  return () => {
    opens('weekend')
    rest()
    weekend.drop(block.id, day, block.from + by)
  }
}

const HOURS: readonly (readonly [RegExp, number])[] = [
  [/night/u, 21.6],
  [/dusk|evening/u, 19.4],
  [/noon/u, 13],
  [/dawn|morning/u, 7],
  [/sun/u, 18],
]
const ofSea: Reads = (words) => {
  const sea = seaNow()
  const hour = HOURS.find(([is]) => is.test(words))?.[1]
  if (!sea || hour === undefined) return null
  return () => {
    shows()
    const goes = new Spring(sea.hour, 30, 11).to(hour)
    const tick = setInterval(() => {
      goes.step(1 / 60)
      sea.toHour(goes.x)
      if (Math.abs(goes.x - hour) >= 0.02) return
      clearInterval(tick)
      sea.keep('sophia', 'Another hour')
      note('Changed the hour of the picture')
    }, 16)
    hers('rest', 'moved the sun', { short: 'You can move it too.' })
  }
}
/** The picture, wherever it is by now. */
function shows(): void {
  opens(thingOf('sea') ? 'sea' : 'letter')
  letterNow()?.turnTo('picture')
}
const goes =
  (id: string): Does =>
  () => {
    opens(id)
    rest()
  }
const MAKES: readonly (readonly [RegExp, () => Does | null])[] = [
  [
    /paint|picture|sea|draw/u,
    () =>
      seaNow()
        ? () => {
            shows()
            rest()
          }
        : paintsSea,
  ],
  [/weekend|plan|trip/u, () => (weekendNow() ? goes('weekend') : plansWeekend)],
  [/list|flat/u, () => (thingOf('flat') ? goes('flat') : null)],
  [/letter/u, () => (letterNow() ? goes('letter') : null)],
]
const making: Reads = (words) => MAKES.find(([is]) => is.test(words))?.[1]() ?? null

const READS: readonly Reads[] = [ofPart, adding, ofWeekend, ofSea, making]
export function understands(text: string): Does | null {
  const words = text.toLowerCase()
  for (const read of READS) {
    const does = read(words, text)
    if (does) return does
  }
  return null
}

/** What it could be told in writing now, by what is open. */
export function nextWords(): readonly string[] {
  const { open, part } = now()
  if (open === 'letter' && letterNow()?.written)
    return part === null ? ['Plan the weekend', 'Paint the sea'] : ['Make it shorter', 'Make it warmer', 'Take it out']
  if (open === 'weekend') return ['Dinner an hour earlier', 'Move cook together to Sunday', 'Check the train']
  if (open === 'sea') return ['Make it night', 'Early morning']
  if (open === 'flat') return ['Add a doormat']
  return [...(weekendNow() ? [] : ['Plan the weekend']), ...(seaNow() ? [] : ['Paint the sea'])]
}
