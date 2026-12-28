// What is running just now, all of it: each request to the server is written down here for as long as it takes, with what it is at, and is seen in her
// light and by her name (src/next/self). So nothing goes on in silence, and what she says of it is read from here: she is at something, or she isn't.
import { now, set, type Work } from '../src/next/self/store.ts'

/** By what it asks of the server; what isn't here takes no time, or is no work of hers. */
const SAYS: Readonly<Record<string, string>> = {
  write: 'Writing it',
  change: 'Changing the text',
  answer: 'Thinking about it',
  note: 'Putting that in your notes',
  scene: 'Thinking out the picture',
  paint: 'Painting',
  seen: 'Looking at the picture once more',
  lettering: 'Writing on the picture',
  mail: 'Getting the email ready',
  send: 'Sending the email',
  trip: 'Sorting out what you told her',
  brief: 'Noting down what you want',
  found: 'Looking for places',
  plan: 'Planning the day',
  moves: 'Working out the change',
  replan: 'Changing the plan',
  retrip: 'Working out the change',
  list: 'Writing the list',
  look: 'Looking it up',
  weather: 'Asking Google for the forecast',
  week: 'Putting it into your week',
  spots: 'Looking up places and the way there',
  ways: 'Looking up the way',
  photos: 'Looking for real photos',
  route: 'Looking at the way',
  way: 'Looking up how long the way takes',
  relief: 'Drawing the map',
  stops: 'Looking for a stop on the way',
  options: 'Finding out more about each of them',
  site: 'Finding the page',
}
/** She looks something up, by what is said of it; whatever else it is, she makes something. */
const isLooking = (says: string): boolean => /^(?:Looking|Searching|Reading|Finding|Asking)\b/u.test(says)
let many = 0
const running = new Map<string, Work>()
const tells = (): void => set({ works: [...running.values()] })

/** What was just understood takes no more than a moment: only where it takes longer is it seen. */
const SHORT = 260
/** So long each is seen at least, and so long after its end: what comes next follows on it, and nothing flickers. */
const LEAST = 900
const LINGERS = 350

export interface AtWork {
  /** What of it she is at. */
  step: (what: string) => void
  ends: () => void
}
const NOTHING: AtWork = { step: () => undefined, ends: () => undefined }
export function begins(says: string, isThought = false): AtWork {
  const key = `w${String((many += 1))}`
  const since = performance.now()
  let isOver = false
  const puts = (step: string): void => {
    running.set(key, { key, says, step, since, isThought, looks: isLooking(step || says) })
    tells()
  }
  if (isThought) setTimeout(() => !isOver && puts(''), SHORT)
  else puts('')
  return {
    step: (what) => {
      if (!isOver) puts(what)
    },
    ends: () => {
      if (isOver) return
      isOver = true
      if (isThought) {
        if (running.delete(key)) tells()
        return
      }
      const was = running.get(key)
      if (was) running.set(key, { ...was, isOver: true })
      tells()
      setTimeout(
        () => {
          running.delete(key)
          tells()
        },
        Math.max(LINGERS, LEAST - (performance.now() - since)),
      )
    },
  }
}
/** One request to the server, by its name. */
export function beginsAsking(what: string): AtWork {
  if (what === 'decide' || what === 'promised') return begins('Taking in what you said', true)
  const says = SAYS[what]
  return says === undefined ? NOTHING : begins(says)
}
/** Anything else that takes a while, such as a map that comes. */
export async function atWork<Is>(says: string, run: Promise<Is>): Promise<Is> {
  const is = begins(says)
  try {
    return await run
  } finally {
    is.ends()
  }
}

/** All that runs, for her to say it from: what she is at as it stands by her name, and whatever goes on besides. */
export function worksSaid(): string {
  const all = now().works.filter(({ isThought }) => !isThought)
  if (all.length === 0) return 'Nothing is running just now: you are not looking anything up and not changing anything.'
  return `This is running just now: ${all.map(({ says, step }) => `${says}${step === '' ? '' : ` (${step})`}`).join('; ')}.`
}
export const isAtWork = (): boolean => now().works.some(({ isThought }) => !isThought)
