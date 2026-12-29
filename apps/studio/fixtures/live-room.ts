// What was made here goes to the board of the project's room, and nothing else does: she says who would see it before it leaves the person's own space, and only
// a press takes it there. It goes as it looks now, as a picture: what runs in it stays here, for the board has no place where a built page may run. The thing is
// the real one; the room, and who is in it, are the fixture's (next-make-brought.ts): there is no request yet by which something goes there for good.
import { asksRoom } from '../src/app/passage.ts'
import { goesAlong } from '../src/features/map/make/goes-along.ts'
import { openMaking } from '../src/features/map/make/open.ts'
import { asks, note, rest, thingOf } from '../src/next/self/acts.ts'
import { directorNow } from '../src/next/self/director.ts'
import { now } from '../src/next/self/store.ts'
import type { Thing } from '../src/next/self/types.ts'
import { PROJECT } from './data.ts'
import { LiveBoard } from './live-board-card.ts'
import { saysIt } from './live-letter.ts'
import { isRoomSaid } from './live-room-said.ts'
import { Still } from './live-still.ts'
import { bringsHere } from './next-make-brought.ts'

interface Seen {
  /** Its picture, by an address of this page. */
  src: string
  /** Where it is seen now. */
  el: Element
  kind: 'page' | 'prototype'
  says: readonly string[]
}
/** How it looks; null where it is nothing one looks at. */
function seenOf(thing: Thing): Seen | null {
  if (thing instanceof LiveBoard) {
    const { src, says, kind } = thing.asPicture
    return src === null ? null : { src, says, kind, el: thing.el.querySelector('.live-made-on') ?? thing.el }
  }
  if (!(thing instanceof Still) || thing.versions.length === 0) return null
  return { src: thing.picture.toDataURL('image/jpeg', 0.92), says: [thing.painted], kind: 'page', el: thing.picture }
}
/** By its own id, so that it is the same one if it is brought again. */
async function idOf(thing: Thing): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(`${thing.id} ${thing.made.toISOString()}`))
  const is = [...new Uint8Array(bytes)].map((one) => one.toString(16).padStart(2, '0')).join('')
  return `${is.slice(0, 8)}-${is.slice(8, 12)}-4${is.slice(13, 16)}-8${is.slice(17, 20)}-${is.slice(20, 32)}`
}
export const isForRoom = (thing: Thing): boolean => seenOf(thing) !== null

/** They said it of what is open: she tells who would see it, and it waits for the press. */
export function showsInRoom(latest: string): boolean {
  const thing = isRoomSaid(latest) ? thingOf(now().open) : undefined
  if (!thing) return false
  if (!isForRoom(thing)) return tellsWhyNot(thing)
  asks([
    { label: 'Show it there', run: () => void goes(thing) },
    {
      label: 'Keep it here',
      run: () => {
        note(`Kept “${thing.name}” here`)
        rest()
        saysIt('It stays here, with them alone. Say so in a few words.', 'It stays with you.')
      },
    },
  ])
  saysIt(
    `They want “${thing.name}” in the room of the project. Everyone in the project would see it there; only that goes, and nothing else of this talk or this space. Nothing has gone yet: it takes a press on “Show it there”. Say who would see it and that only this goes, and ask whether you shall, in two short sentences.`,
    `Everyone in the project will see it. Only “${thing.name}” goes, and nothing else. Shall I?`,
  )
  return true
}

/** What was built and never looked at has no picture yet; whatever else lies here is understood as it always was. */
function tellsWhyNot(thing: Thing): boolean {
  if (!(thing instanceof LiveBoard) || thing.asPicture.kind !== 'prototype') return false
  saysIt(
    'It can stand on the board of the room once it was checked, for only then is there a picture of it. “Check it again” under it does that. Say so in one short sentence.',
    'I can show it there once it’s checked. Press “Check it again” under it.',
  )
  return true
}
const isRoom = (): boolean => document.querySelector('.room-stage') !== null
const [LOOKS, WAITS, ARRIVES] = [100, 15_000, 2400]
const waits = (ms: number) => new Promise((done) => setTimeout(done, ms))
async function drawn({ src, el }: Seen): Promise<{ picture: HTMLCanvasElement; size: { w: number; h: number } }> {
  const image = new Image()
  image.src = src
  await image.decode()
  const { left, top, width } = el.getBoundingClientRect()
  const [w, h] = [image.naturalWidth, image.naturalHeight]
  const picture = document.createElement('canvas')
  Object.assign(picture, { width: w, height: h })
  picture.getContext('2d')?.drawImage(image, 0, 0)
  // Over itself, as large as it is seen: from there it sets out.
  picture.style.cssText = `position:fixed;left:${String(left)}px;top:${String(top)}px;width:${String(width)}px;height:${String((width * h) / w)}px`
  return { picture, size: { w, h } }
}
async function goes(thing: Thing): Promise<void> {
  const seen = seenOf(thing)
  if (!seen) return
  const [id, { picture, size }] = await Promise.all([idOf(thing), drawn(seen)])
  const { kind, says, src } = seen
  bringsHere({ id, kind, title: thing.name, size, picture: src, says })
  note(`Put “${thing.name}” on the board of the project’s room. Nothing else went with it`)
  openMaking(id)
  document.body.append(picture)
  goesAlong(id, picture)
  picture.remove()
  asksRoom()
  window.history.pushState(null, '', `/p/${PROJECT}/studio${window.location.search}`)
  window.dispatchEvent(new PopStateEvent('popstate'))
  for (let is = 0; is < WAITS && !isRoom(); is += LOOKS) await waits(LOOKS)
  await waits(ARRIVES)
  rest()
  // One went back meanwhile: it is said there, or not at all.
  if (!isRoom()) return
  saysIt(
    `“${thing.name}” stands on the board of the room now, and they are there with it. Only that came along. Say so in one or two short sentences, and then your own talk with them is over.`,
    `Here it is. Only “${thing.name}” came with us. The rest stayed with you.`,
  )
  if (now().talks) {
    await waits(6000)
    directorNow()?.ends()
  }
}
