// A page one brings by its address, in the evening at the table (table-story.ts): she reads it while one looks on, and what she learns there goes into the toy.
// Simulated: no page is opened, and what it says is written here.
import { adds, hers, herTo, note, opens, opensWith, thingOf } from '../src/next/self/acts.ts'
import { space } from '../src/next/self/made.ts'
import { said } from '../src/next/self/things/read-report.ts'
import { Report, type ReportContent } from '../src/next/self/things/report.ts'
import { nudge, pause, points, tells, writes, type Going } from './self-act.ts'
import { kept, puts } from './table-changes.ts'
import { nameOf } from './table-addresses.ts'
import { doesToy, gears, isTurning, toyNow, turnsOn } from './table-made.ts'
import { on } from './table-talk.ts'
import { toy } from './table-toy.ts'

const learned = (link: string): ReportContent => ({
  id: 'notebook',
  name: 'What you brought',
  file: 'What you brought.txt',
  is: {
    title: nameOf(link),
    answer: said('Small hands need something to hold.'),
    lead: [],
    points: [
      {
        says: said('A handle, as thick as a finger.'),
        why: said('He turns it by that, and not by its teeth.'),
        rest: [],
      },
      { says: said('Round every edge.'), why: said('Yours are round already.'), rest: [] },
      { says: said('A little room between the teeth.'), why: said('Yours have it already.'), rest: [] },
    ],
    sources: [
      { name: 'Gears for small hands', of: 'What to change for a child' },
      { name: 'What breaks first', of: 'Ten years of toys' },
      { name: 'Drawings', of: 'With their measures' },
    ],
  },
})
/** Somebody is about to bring one, and the talk waits for it: only as the evening plays itself (table-play.ts). */
export const brings = { link: false }
const PAGE = 620
export const linkNow = (): Report | null => {
  const is = thingOf('notebook')
  return is instanceof Report ? is : null
}
export async function readsLink(link: string, a: Going): Promise<void> {
  const report = linkNow() ?? new Report(space, learned(link))
  if (!linkNow()) adds(report)
  const isToy = (toyNow()?.versions.length ?? 0) > 0
  if (isToy) {
    opens('toy')
    opensWith('notebook')
  } else opens('notebook')
  hers('check', 'is reading what you brought', { at: () => report.el.getBoundingClientRect() })
  report.tells('Page 1 of 3')
  for (let nth = report.read; nth < 3; nth += 1) {
    await pause(PAGE, a)
    report.reads()
  }
  report.ready('Read')
  if (report.versions.length === 0) report.keep('sophia', 'Three pages, and what they say')
  note(`Read what you brought: ${nameOf(link)}. Simulated: no page was opened`)
  if (!isToy) return writes('It says small hands need something to hold. I’ll keep that for when we build it.', a)
  await learns(a)
}
/** Of three things two were so already: the third is done, there where it is told. */
export async function learns(a: Going): Promise<void> {
  const report = linkNow()
  if (!report) return writes('Paste me the link first, and I’ll read it.', a)
  if (toy.look.handle) return writes('It’s in it already: the handle came from there.', a)
  opens('toy')
  opensWith('notebook')
  const [first] = report.el.querySelectorAll('.self-points li')
  // It stands still while something is put on it, and one sees what.
  const turned = isTurning()
  if (turned) doesToy('turn')
  await tells('z21', a, {
    hold: () => {
      points(first, 14)
      nudge(first)
    },
    handle: () => {
      puts({ handle: true })
      herTo(on(gears.toy, 'small'))
    },
  }).finally(() => puts({ handle: true }))
  opens('toy')
  await pause(900, a).finally(() => {
    if (turned && !isTurning()) turnsOn()
  })
  kept('a handle for small hands')
}
