// The toy goes to the project's room, and nothing else does (table-story.ts): she says who would see what before it leaves the person's own space, and only a
// press takes it there. What she says last is said there. Simulated: the room, who is in it, and that anything is kept.
import { openMaking } from '../src/features/map/make/open.ts'
import { goesAlong } from '../src/features/map/make/goes-along.ts'
import { asksRoom } from '../src/app/passage.ts'
import { asks, herTo, note, opens, rest } from '../src/next/self/acts.ts'
import { directorNow } from '../src/next/self/director.ts'
import { now } from '../src/next/self/store.ts'
import { PROJECT } from './data.ts'
import { Gears, ONBOARD } from './gears/figure.ts'
import { lookFrom, written } from './gears/finish.ts'
import { brought, TOY, TOY_SIZE } from './next-make-toy.ts'
import { act, pause, tells, writes, type Going } from './self-act.ts'
import { gears, toyNow } from './table-made.ts'
import { follows, on, untilIs } from './table-talk.ts'
import { lookLine, toy } from './table-toy.ts'

const OTHERWISE = { small: '#d99a2b', big: '#2f8f83' }
/** As it is now, on its board, as a picture of its own: with that part in another colour where that was asked for in the room. */
function drawsIt(line: string, teeth: number) {
  const known = new Map<string, Promise<string>>()
  return (others: { small: boolean; big: boolean }): Promise<string> => {
    const look = lookFrom(line)
    const is = written({
      ...look,
      small: others.small ? OTHERWISE.small : look.small,
      big: others.big ? OTHERWISE.big : look.big,
    })
    const made = known.get(is) ?? pictureOf(is, teeth)
    known.set(is, made)
    return made
  }
}
async function pictureOf(line: string, teeth: number): Promise<string> {
  const { el, ...toyIn } = { el: document.createElement('div'), figure: new Gears(line, ONBOARD, { teeth, says: '' }) }
  Object.assign(el.style, { position: 'fixed', left: '-9999px', top: '0' })
  Object.assign(toyIn.figure.el.style, { width: `${String(TOY_SIZE.w)}px`, height: `${String(TOY_SIZE.h)}px` })
  el.append(toyIn.figure.el)
  document.body.append(el)
  // Its teeth stand as they did when it left: it is the same one.
  toyIn.figure.turning.like(gears.toy.turning)
  toyIn.figure.draw(0)
  const blob = await new Promise<Blob | null>((done) => toyIn.figure.el.toBlob(done))
  el.remove()
  return blob ? URL.createObjectURL(blob) : ''
}

export async function showsInRoom(a: Going): Promise<void> {
  if (!toyNow()) return writes('There’s no toy yet. Ask me to build it, and then we can show it.', a)
  opens('toy')
  await pause(500, a)
  await tells('z29', a, { see: () => herTo(on(gears.toy, 'big')) })
  asks([
    { label: 'Show it there', run: act(goes) },
    {
      label: 'Keep it here',
      run: follows('y18', async (b) => {
        note('Kept the toy here')
        await writes('It stays with you.', b)
      }),
    },
  ])
  // Nothing leaves here by itself: in a talk too it waits for the press, for as long as that takes.
  if (now().talks) await untilIs(() => now().choices.length === 0, a)
}
const isRoom = () => document.querySelector('.room-stage') !== null
async function goes(a: Going): Promise<void> {
  Object.assign(brought, { draws: drawsIt(lookLine(), toy.teeth), when: Date.now() })
  note('Put the toy on the board of the project’s room. Nothing else went with it')
  openMaking(TOY.id)
  goesAlong(TOY.id, gears.toy.el)
  asksRoom()
  window.history.pushState(null, '', `/p/${PROJECT}/studio${window.location.search}`)
  window.dispatchEvent(new PopStateEvent('popstate'))
  const isThere = await untilIs(isRoom, a, 15_000)
  await pause(2400, a)
  // One went back meanwhile: it is said there, or not at all.
  if (!isThere || !isRoom()) {
    rest()
    return
  }
  await tells('z27', a)
  await pause(600, a)
  directorNow()?.ends()
}
