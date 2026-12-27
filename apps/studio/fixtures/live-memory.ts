// What is beside the two of them, in words: one account of it for whoever writes, decides, plans or speaks, so that none of them knows
// less than another. What the person changes by hand is told to her voice as well, as soon as they have let go of it.
import { now } from '../src/next/self/store.ts'
import { textOf as wordsOf } from '../src/next/self/things/letter.ts'
import { Checklist } from '../src/next/self/things/list.ts'
import type { Thing } from '../src/next/self/types.ts'
import { googleSaid } from './live-connected.ts'
import { factsBy, letterNow, paragraphsOf } from './live-letter.ts'
import { listNow } from './live-list.ts'
import { pictureNow } from './live-picture.ts'
import { LivePages } from './live-pages.ts'
import { LiveOptions } from './live-options.ts'
import { LivePhotos } from './live-photos.ts'
import { LivePlan } from './live-plan-card.ts'
import { planNow } from './live-plan.ts'
import { LiveRoute } from './live-route-card.ts'
import { LiveWeather } from './live-weather-card.ts'
import { worksSaid } from './live-work.ts'

export const listWords = (list: Checklist | null): string =>
  (list?.items ?? []).map(({ t, done }) => `${done ? '[done] ' : ''}${t}`).join(', ')
const planWords = (plan: LivePlan): string => {
  const { found, why } = plan.whole
  const more = [found.weather.says && `Weather: ${found.weather.says}`, why && `Thought: ${why}`].filter(Boolean)
  return `The plan, “${plan.name}”${found.place === '' ? '' : `, in ${found.place}`}:\n${plan.inWords}${more.length > 0 ? `\n${more.join('\n')}` : ''}`
}
const letterWords = (): string => {
  const letter = letterNow()
  const says = paragraphsOf(letter)
    .map(({ parts }) => wordsOf(parts))
    .join('\n')
  return says === '' ? '' : `The text, “${letter?.name ?? ''}”:\n${says}`
}
/** What has been settled besides the letter, and may be told in it. */
const factsOf = (): string => {
  const plan = planNow()
  return plan ? `${plan.whole.found.place}, ${plan.trip.party}\n${plan.inWords}` : ''
}
const LAST = 5
/** «Saturday, 26 December 2026 at 22:12». */
const clockNow = (): string => new Date().toLocaleString('en-GB', { dateStyle: 'full', timeStyle: 'short' })
/** All of it, and what happened to it last. */
export function memory(): string {
  const { things, open } = now()
  const [plan, picture, list] = [planNow(), pictureNow(), listNow()]
  // The one they are at first, and then the others: the week behind a trip counts as well.
  const plans = things.filter((one) => one instanceof LivePlan).filter((one) => one !== plan && one.versions.length > 0)
  const others = things.filter(
    (one) =>
      one instanceof LiveRoute ||
      one instanceof LivePhotos ||
      one instanceof LivePages ||
      one instanceof LiveWeather ||
      one instanceof LiveOptions,
  )
  const did = now()
    .did.filter(({ how }) => how === 'ok')
    .slice(-LAST)
    .map(({ what }) => what)
  return [
    `It is ${clockNow()}.`,
    letterWords(),
    picture && picture.versions.length > 0 && `The picture: ${picture.painted}`,
    plan && planWords(plan),
    ...plans.slice(-3).map(planWords),
    ...others.slice(-5).map(({ inWords }) => inWords),
    list && `The list, “${list.name}”: ${listWords(list)}`,
    did.length > 0 && `What happened last: ${did.join('. ')}.`,
    worksSaid(),
    googleSaid(),
    `Open before them now: ${things.find(({ id }) => id === open)?.name ?? 'nothing'}.`,
  ]
    .filter(Boolean)
    .join('\n\n')
}
const oneOf = (thing: Thing): string => {
  if (thing instanceof LivePlan) return planWords(thing)
  if (thing instanceof Checklist) return `The list, “${thing.name}”: ${listWords(thing)}`
  if (thing instanceof LiveRoute) return thing.inWords
  return letterWords()
}

const SOON = 700
/** Each version the person made by hand, a moment after: told once, and only the newest. */
export function watches(told: (thing: Thing, what: string, all: string) => void): void {
  factsBy(factsOf)
  const seen = new WeakMap<Thing, number>()
  let waiting = 0
  let turn = -1
  window.setInterval(() => {
    if (now().turn === turn) return
    turn = now().turn
    window.clearTimeout(waiting)
    waiting = window.setTimeout(() => {
      for (const thing of now().things) {
        const [many, last] = [thing.versions.length, thing.versions.at(-1)]
        // Fewer than before is one taken back: that was asked for, and is known.
        const isNew = many > (seen.get(thing) ?? 0)
        seen.set(thing, many)
        if (isNew && last?.by === 'you' && thing.id !== 'finished') told(thing, last.what, oneOf(thing))
      }
    }, SOON)
  }, 250)
}
