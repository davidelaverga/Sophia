// What is planned, told, and what it means for the letter beside it: where the letter says something else now, that is asked, never just done.
import { asks, note, rest } from '../src/next/self/acts.ts'
import { now } from '../src/next/self/store.ts'
import { ask } from './live-ask.ts'
import { later } from './live-later.ts'
import { changes, letterNow, paragraphsOf, saysIt } from './live-letter.ts'
import type { LivePlan } from './live-plan-card.ts'

/** Said, with the one question of whether the letter should follow, where it says something else now. */
export async function tellsOf(plan: LivePlan, what: string, aloud: string, written: string): Promise<void> {
  const carried = await carries(plan, what)
  // What she has to say comes first: a long plan may not fit whole.
  const stands = `How the plan stands now, only for you to know:\n${plan.inWords}`
  if (!carried) return saysIt(`${aloud}\n\n${stands}`, written)
  offers(carried.how)
  saysIt(`${aloud} Then ask them this: “${carried.ask}”\n\n${stands}`, `${written} ${carried.ask}`)
}
async function carries(plan: LivePlan, what: string): Promise<{ how: string; ask: string } | null> {
  const letter = letterNow()
  if (!letter || letter.versions.length === 0) return null
  const words = paragraphsOf(letter)
    .map(({ parts }) => parts.map(({ t }) => t).join(' '))
    .join('\n')
  const is = await ask('carry', { letter: words, plan: plan.whole, what }).catch(() => null)
  return is?.needs ? is : null
}
function offers(how: string): void {
  asks([
    { label: 'Yes, change the letter', run: () => changes(how, null) },
    {
      label: 'Leave the letter',
      quiet: true,
      run: () => {
        note('The letter stays as it is: you said so')
        rest()
      },
    },
  ])
}
/** They changed it by hand: whether the letter still goes with it is looked at, and only then is anything said. */
export function movedByHand(plan: LivePlan, what: string): void {
  void carries(plan, what).then((is) => {
    if (!is) return
    later(() => {
      if (now().choices.length > 0) return
      offers(is.how)
      saysIt(`They have changed the plan by hand: ${what}. Ask them this: “${is.ask}”`, is.ask)
    })
  })
}
