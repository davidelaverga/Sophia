// What Sophia finds out in the evening at the table while one is at something else (table-story.ts): it goes on by itself, whoever speaks, and is
// said once it is there, between two parts of the talk.
import { glad, hers, herTo, note, opens, opensWith } from '../src/next/self/acts.ts'
import { now, set } from '../src/next/self/store.ts'
import { points, tale, tells, writes, type Going } from './self-act.ts'
import { baresTeeth, kept } from './table-changes.ts'
import { settles } from './table-knows.ts'
import { gears, makesReport, reportNow, toyNow } from './table-made.ts'
import { looks, toy } from './table-toy.ts'
import { on, untilIs } from './table-talk.ts'

/* ── What she finds out, while one is at something else ── */
const EACH = 3600
let reading: ReturnType<typeof setInterval> | undefined
const paint = { told: false }
export function looksUp(): void {
  if (reportNow()) return
  const report = makesReport()
  report.tells('Page 1 of 6')
  set({
    works: [
      ...now().works,
      { key: 'paint', says: 'Reading about paint', step: '', since: performance.now(), isThought: false },
    ],
  })
  note('Began to look up which paint is safe for him')
  reading = setInterval(() => {
    if (tale.offline) return
    report.reads(report.read < 5)
    if (report.read === 6) note('One page couldn’t be opened: the shop’s', 'no')
    if (report.read < 6) return
    clearInterval(reading)
    report.keep('sophia', 'Five pages read, and one that couldn’t be opened')
    report.ready('Ready')
    set({ works: now().works.filter(({ key }) => key !== 'paint') })
    note('Found which paint is safe for him')
    glad()
  }, EACH)
}
const isFound = () => reportNow()?.news?.isReady === true
export async function tellsPaint(a: Going): Promise<void> {
  looksUp()
  if (!isFound() && (reportNow()?.versions.length ?? 0) === 0) {
    opens('paint')
    hers('check', 'is still reading', { short: 'You can do something else meanwhile.' })
    await untilIs(isFound, a)
  }
  const report = makesReport()
  paint.told = true
  report.tells(null)
  opens('paint')
  const [toyRule, teeth] = report.el.querySelectorAll('.self-points li')
  const { small, big, bare } = toy.look
  const isOnTeeth = toyNow() !== null && (small !== null || big !== null) && !bare
  const tin = () => points(report.el.querySelector('h2'), 14)
  if (!isOnTeeth) {
    // Whatever is painted later, its teeth aren’t: she knows by now.
    looks({ bare: true })
    if (toyNow()) baresTeeth()
    hers('speak', 'is answering')
    await writes(
      'Look for EN 71-3 on the tin. It’s Europe’s rule for what may come off a toy. And no paint on the teeth: they would stick.',
      a,
    )
    return
  }
  // What she found out is about what she made: it is put right there, beside it.
  await tells('z12', a, {
    tin,
    toy: () => points(toyRule, 20),
    teeth: () => {
      points(teeth, 20)
      opensWith('toy')
    },
    stick: () => {
      herTo(on(gears.toy, 'meets'))
      baresTeeth()
    },
  })
  baresTeeth()
  kept('no paint on its teeth')
  settles()
}

/** What was found meanwhile is said between two parts, once, and not over anything. */
export async function tellsReady(a: Going): Promise<void> {
  if (!isFound() || paint.told || now().choices.length > 0) return
  paint.told = true
  await tells('z11', a, { paint: () => points(document.querySelector(".self-tab[data-of='paint']"), -20) })
}
