// The toy is a drawing again, in the evening at the table (table-story.ts): it lies down where it stands, and its lines go to the sheets one cuts along.
import { herTo, hers, note, opens } from '../src/next/self/acts.ts'
import { now, set } from '../src/next/self/store.ts'
import type { Ready } from '../src/next/self/things/ready.ts'
import { DRAWN, ONBOARD } from './gears/figure.ts'
import { by, pause, points, tells, type Going } from './self-act.ts'
import { begins } from './self-fails.ts'
import { flies } from './table-flies.ts'
import { gears, makesReady, pageNow, readyNow, toyNow } from './table-made.ts'
import { follows, on } from './table-talk.ts'
import { lookLine } from './table-toy.ts'

const lands = (els: readonly (Element | undefined)[]) => () => {
  for (const el of els) el?.toggleAttribute('data-on', true)
  points(els.at(-1), 8)
}
/** Nothing is under it but the page, and its controls are gone; or it is as it was. */
function isPlan(on_: boolean): void {
  const works = toyNow()
  works?.el.toggleAttribute('data-plan', on_)
  if (on_) works?.going('turn', false)
}
/** It is a drawing where it stands, before it is one on paper. */
async function liesDown(a: Going): Promise<void> {
  const figure = gears.toy
  if (now().open !== 'toy') {
    opens('toy')
    hers('write', 'is getting it ready to build')
    await pause(900, a)
  }
  hers('write', 'is turning it back into a drawing', { at: on(figure, 'big') })
  figure.turning.drives = null
  isPlan(true)
  figure.goes({ ...DRAWN, wide: ONBOARD.wide })
  figure.isMadeOf('drawn')
  await pause(1150, a)
}
/** Its lines leave it, and go to their sheets as those come; behind the field it is the toy again. */
async function goesToSheets(ready: Ready, a: Going): Promise<void> {
  const figure = gears.toy
  const [small, big] = [ready.sheet('small'), ready.sheet('big')]
  const pictures = { small: ready.picture('small'), big: ready.picture('big') }
  if (!small || !big || !pictures.small || !pictures.big) return
  for (const el of [small, big]) el.toggleAttribute('data-waits', true)
  for (const el of [pictures.small, pictures.big]) el.style.setProperty('--ink', '0')
  const back = () => {
    figure.goes(ONBOARD, true)
    figure.isMadeOf(lookLine(), true)
    figure.el.style.opacity = ''
    isPlan(false)
  }
  const way = flies(figure, { small: pictures.small, big: pictures.big }, () => {
    for (const el of [small, big]) {
      el.removeAttribute('data-waits')
      el.toggleAttribute('data-on', true)
    }
  })
  figure.el.style.opacity = '0'
  set({ heirs: {} })
  opens('ready')
  try {
    await pause(420, a)
    way.goes()
    herTo(by(big, -20))
    await pause(700, a)
  } catch (stopped) {
    way.ends()
    for (const el of [small, big]) {
      el.removeAttribute('data-waits')
      el.toggleAttribute('data-on', true)
    }
    throw stopped
  } finally {
    back()
  }
}
export async function readies(a: Going): Promise<void> {
  if (!readyNow() && !(await begins({ what: 'the sheets', goesOn: follows('y8', readies) }, a))) return
  const isNew = readyNow() === null
  const isDrawn = isNew && Boolean(toyNow()?.versions.length)
  if (isDrawn) await liesDown(a)
  const ready = makesReady()
  if (isDrawn) await goesToSheets(ready, a)
  opens('ready')
  await tells('z14', a, {
    sheets: lands(ready.pieces('sheets')),
    buy: lands(ready.pieces('list')),
    folder: lands(ready.pieces('folder')),
  })
  ready.allThere()
  if (isNew) ready.keep('sophia', 'All that is needed to make it')
  pageNow()?.went('cut')
  note('Made it ready to build. Nothing was sent')
}
