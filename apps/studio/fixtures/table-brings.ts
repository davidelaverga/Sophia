// What Mara brings to the table (table-story.ts): a picture, let go on the page; and what Sophia takes from it, the colour that stands out in it.
import { adds, cant, hers, note, opens, opensWith, rest, thingOf } from '../src/next/self/acts.ts'
import { space } from '../src/next/self/made.ts'
import { now } from '../src/next/self/store.ts'
import { Brought, coloursIn } from '../src/next/self/things/brought.ts'
import type { Colours } from '../src/next/self/things/stands-out.ts'
import type { Point, Where } from '../src/next/self/types.ts'
import kite from './images/kite.jpg'
import { isGoing } from './self-act.ts'
import { broughtNow } from './table-made.ts'

export const KITE = 'Leo’s kite'
/** The picture of it, as the file it would be; as a picture, for what this page asks of a server is answered by the fixture. */
export async function kiteFile(): Promise<File> {
  const picture = new Image()
  picture.src = kite
  await picture.decode()
  const canvas = document.createElement('canvas')
  canvas.width = picture.naturalWidth
  canvas.height = picture.naturalHeight
  canvas.getContext('2d')?.drawImage(picture, 0, 0)
  const blob = await new Promise<Blob | null>((done) => {
    canvas.toBlob(done, 'image/jpeg', 0.92)
  })
  return new File(blob ? [blob] : [], `${KITE}.jpg`, { type: 'image/jpeg' })
}
let many = 0
/** It is there, by the toy where that is open: nothing that goes on is stopped by it. */
export async function brings(file: File, at: Point | null): Promise<Brought | null> {
  const isPicture = await createImageBitmap(file).then(
    (is) => is.width > 0,
    () => false,
  )
  if (!isPicture) {
    if (file.type.startsWith('image/')) cant('That picture can’t be opened', 'It may be damaged. Try another one.')
    else cant(`I can’t take “${file.name}” yet`, 'Only pictures, for now.')
    return null
  }
  many += 1
  const name = file.name.replace(/\.\w+$/u, '') || 'A picture'
  const picture = new Brought(space, { id: `brought-${String(many)}`, name, file: file.name, blob: file, cameFrom: at })
  picture.keep('you', 'You brought it')
  adds(picture)
  if (now().open === 'toy') opensWith(picture.id)
  else opens(picture.id)
  note(`You brought a picture: ${name}`)
  if (!isGoing() && now().choices.length === 0) {
    hers('rest', 'has your picture', { short: 'It’s only on this page.' })
    const mine = now().her
    setTimeout(() => {
      if (now().her === mine) rest()
    }, 5000)
  }
  return picture
}
/** Its colours, and where on the page each of them is; the kite is brought where nothing was. */
export async function takenFrom(): Promise<(Colours & { at: Where; atBehind: Where }) | null> {
  const picture = broughtNow() ?? (await brings(await kiteFile(), null))
  if (!picture) return null
  if (thingOf('toy') && now().open === 'toy') opensWith(picture.id)
  const is = await coloursIn(picture.picture)
  if (!is) return null
  const place =
    ({ x, y }: Point) =>
    () => {
      const r = picture.picture.getBoundingClientRect()
      return { x: r.left + r.width * x, y: r.top + r.height * y }
    }
  return { ...is, at: place(is.thing), atBehind: place(is.behind ?? is.thing) }
}
