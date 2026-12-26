// The weekend by the sea, in the simulated evening (self-story.ts): planned a day at a time, its train looked up (the first time nobody
// answers), and put right by what that says.
import { adds, hers, herTo, note, nowSays, opens, rest, thingOf } from '../src/next/self/acts.ts'
import { space } from '../src/next/self/made.ts'
import { Weekend } from '../src/next/self/things/weekend.ts'
import { act, by, doing, nudge, pause, points, stopper, tale, tells, type Going } from './self-act.ts'
import { WEEKEND } from './self-content.ts'
import { offersTrain, saysTrain } from './self-letter.ts'
import { goesOn } from './self-next.ts'

export const weekendNow = (): Weekend | null => {
  const thing = thingOf('weekend')
  return thing instanceof Weekend ? thing : null
}
function stop(weekend: Weekend) {
  const acts = [
    { label: 'Check the trains', run: checksTrain },
    { label: 'Leave it', quiet: true, run: rest },
  ]
  return stopper('the weekend', 'The weekend is there, and the trains aren’t checked.', acts, () => {
    weekend.allArrive()
    weekend.keep('sophia', 'As far as it had come')
  })
}
export const plansWeekend = act(async (a) => {
  const weekend = new Weekend(space, WEEKEND)
  adds(weekend)
  opens('weekend')
  for (const [nth, day] of ['Friday', 'Saturday', 'Sunday'].entries()) {
    hers('write', `is planning ${day}`, { acts: [stop(weekend)] })
    for (const { id } of weekend.blocks.filter((block) => block.day === nth)) {
      hersAt(weekend, id)
      await pause(330, a)
      weekend.arrives(id)
      await pause(200, a)
    }
  }
  weekend.keep('sophia', 'The weekend')
  note('Planned the weekend, with a free afternoon on Saturday')
  await checks(a)
})
const hersAt = (weekend: Weekend, id: string) => herTo(by(weekend.blockEl(id), -16))

export const checksTrain = (): void => doing(checks)
async function checks(a: Going) {
  const weekend = weekendNow()
  if (!weekend) return rest()
  const train = weekend.blockEl('train')
  opens('weekend')
  hers('check', 'is checking the train', { at: by(train, -18) })
  await pause(1500, a)
  if (!tale.trainFails) return found(weekend, a)
  note('Asked the timetable for the train: no answer', 'no')
  nowSays('is asking a second time')
  await pause(1700, a)
  note('Asked it again: no answer', 'no')
  tale.trainFails = false
  const when = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  await tells('s6f', a, {
    train: () => {
      points(train)
      nudge(train)
    },
  })
  notFound(when, train)
}
function notFound(when: string, train: HTMLElement | null): void {
  const leaves = act(async (a) => {
    note('You left the trains unchecked')
    await tells('s6u', a)
    goesOn.sea()
  })
  hers('stuck', 'couldn’t check the train', {
    short: 'All the rest is planned.',
    why: `The timetable didn’t answer, twice, at ${when}. The trains are marked as not checked, so you don’t rely on them.`,
    acts: [
      { label: 'Ask again', run: checksTrain },
      { label: 'Leave it unchecked', quiet: true, run: leaves },
    ],
    at: by(train, -18),
  })
}
/** Each is put right as she says it. */
async function found(weekend: Weekend, a: Going) {
  note('Asked the timetable: it answered')
  const [there, home, lunch] = ['train', 'home', 'lunch'].map((id) => weekend.blockEl(id))
  const right = () => {
    weekend.sets('train', { sure: true })
    weekend.sets('home', { sure: true })
  }
  const half = () => weekend.sets('train', { from: 10.5 })
  const after = () => weekend.sets('lunch', { from: 13 })
  await tells('s6o', a, {
    checked: () => {
      right()
      points(there)
      nudge(there)
      nudge(home)
    },
    thirty: half,
    moved: () => {
      points(lunch)
      after()
    },
  })
  for (const put of [right, half, after]) put()
  weekend.keep('sophia', 'With the real train')
  note('The train leaves at 10:30, so she moved lunch to 13:00')
  if (saysTrain()) offersTrain()
  else goesOn.sea()
}
