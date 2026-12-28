// The toy is a drawing again, in the evening at the table (table-story.ts): it lies down where it stands, and is the sheets one cuts along.
import { hers, note, opens } from '../src/next/self/acts.ts'
import { now, set } from '../src/next/self/store.ts'
import { DRAWN, ONBOARD } from './gears/figure.ts'
import { pause, points, tells, type Going } from './self-act.ts'
import { begins } from './self-fails.ts'
import { gears, makesReady, pageNow, readyNow, toy, toyNow } from './table-made.ts'
import { follows, on } from './table-talk.ts'

/* ── It is a drawing again, to be cut out ── */
const lands = (els: readonly (Element | undefined)[]) => () => {
  for (const el of els) el?.toggleAttribute('data-on', true)
  points(els.at(-1), 8)
}
/** It is a drawing where it stands, before it is one on paper; and behind the field it is the toy again. */
async function liesDown(a: Going): Promise<void> {
  const [figure, was] = [gears.toy, toy.finish]
  if (now().open !== 'toy') {
    opens('toy')
    hers('write', 'is getting it ready to build')
    await pause(900, a)
  }
  hers('write', 'is turning it back into a drawing', { at: on(figure, 'big') })
  figure.drives = null
  toyNow()?.going('turn', false)
  figure.goes({ ...DRAWN, wide: ONBOARD.wide })
  figure.isMadeOf('drawn')
  const back = () => {
    figure.goes(ONBOARD)
    figure.isMadeOf(was)
  }
  await pause(1300, a).finally(() => setTimeout(back, 900))
}
export async function readies(a: Going): Promise<void> {
  if (!readyNow() && !(await begins({ what: 'the sheets', goesOn: follows('y8', readies) }, a))) return
  const isNew = readyNow() === null
  if (isNew && toyNow()) await liesDown(a)
  const ready = makesReady()
  set({ heirs: { ready: 'toy' } })
  opens('ready')
  const [one, two, ...others] = ready.comes()
  await tells('z14', a, {
    sheets: lands([one, two]),
    buy: lands(others.slice(0, 3)),
    folder: lands(others.slice(3)),
  })
  for (const el of ready.comes()) el.toggleAttribute('data-on', true)
  if (isNew) ready.keep('sophia', 'All that is needed to make it')
  pageNow()?.went('cut')
  note('Made it ready to build. Nothing was sent')
}
