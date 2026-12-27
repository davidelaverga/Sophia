// From the table to the faces and back (docs/plans/call-thread.md): each goes from where they sit to their own tile, and back to their seat, so nobody is
// lost on the way. To the faces it is the tiles that go; back, a picture of each, for the tiles are gone by then. Outside React.

/** Where each is, by their identity, in the window. */
export type Places = ReadonlyMap<string, DOMRect>
const SEAT = '.gathered-seat[data-table]:not([data-away]) .gathered-body'
const TILE = '.tile[data-actor]'

const idOf = (el: Element) => el.closest<HTMLElement>('[data-actor]')?.dataset.actor
const placesOf = (stage: HTMLElement, what: string): Places =>
  new Map(
    [...stage.querySelectorAll(what)].flatMap((el) => {
      const [id, box] = [idOf(el), el.getBoundingClientRect()]
      return id && box.width > 0 ? [[id, box] as const] : []
    }),
  )

/** What takes a box to be over another: as large as that is high, about its middle. */
export function overThat(is: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>, that: typeof is): string {
  const x = that.left + that.width / 2 - is.left - is.width / 2
  const y = that.top + that.height / 2 - is.top - is.height / 2
  return `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${(that.height / Math.max(1, is.height)).toFixed(4)})`
}

const GOES = 620
const EACH = 26
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const easing = () =>
  getComputedStyle(document.documentElement).getPropertyValue('--vn-motion-easing-settle').trim() || 'ease-out'

/** A picture of someone's tile as it is now: their camera, or their figure. */
function pictureOf(tile: HTMLElement, box: DOMRect): HTMLElement | null {
  const from = tile.querySelector<HTMLVideoElement | HTMLCanvasElement>('video, canvas')
  if (!from) return null
  const [w, h] = from instanceof HTMLVideoElement ? [from.videoWidth, from.videoHeight] : [from.width, from.height]
  if (w === 0 || h === 0) return null
  const canvas = document.createElement('canvas')
  const film = from instanceof HTMLVideoElement
  Object.assign(canvas, { width: Math.min(w, 480), height: Math.round((Math.min(w, 480) * h) / w) })
  canvas.getContext('2d')?.drawImage(from, 0, 0, canvas.width, canvas.height)
  const ghost = document.createElement('div')
  ghost.className = 'faces-ghost'
  ghost.toggleAttribute('data-film', film)
  Object.assign(ghost.style, {
    left: `${String(box.left)}px`,
    top: `${String(box.top)}px`,
    width: `${String(box.width)}px`,
    height: `${String(box.height)}px`,
  })
  ghost.append(canvas)
  return ghost
}

interface Left {
  places: Places
  /** With their pictures, where it is the tiles that are left. */
  pictures: ReadonlyMap<string, HTMLElement>
}

/** As it is just before the other: where everyone is. Those still on their way are where they have come to. */
export function leaving(stage: HTMLElement): Left {
  const tiles = placesOf(stage, TILE)
  if (tiles.size === 0) return { places: placesOf(stage, SEAT), pictures: new Map() }
  const pictures = new Map<string, HTMLElement>()
  for (const tile of stage.querySelectorAll<HTMLElement>(TILE)) {
    const [id, box] = [idOf(tile), tile.getBoundingClientRect()]
    const picture = id && !calm() ? pictureOf(tile, box) : null
    if (id && picture) pictures.set(id, picture)
  }
  return { places: tiles, pictures }
}

/** The tiles come from their seats. */
function toTiles(stage: HTMLElement, from: Places): void {
  let nth = 0
  for (const tile of stage.querySelectorAll<HTMLElement>(TILE)) {
    const was = from.get(idOf(tile) ?? '')
    if (!was) continue
    const at = overThat(tile.getBoundingClientRect(), was)
    const how = { duration: GOES, delay: nth * EACH, easing: easing(), fill: 'backwards' } as const
    tile.style.animation = 'none'
    tile.animate([{ transform: at, opacity: 0.35 }, { opacity: 1, offset: 0.35 }, { transform: 'none' }], how)
    nth += 1
  }
}

/** And go back to them: once they are there, whoever sits is. */
function toSeats(stage: HTMLElement, { places, pictures }: Left): () => void {
  const seats = placesOf(stage, SEAT)
  const all = [...pictures].map(([id, ghost]) => {
    document.body.append(ghost)
    const [box, seat] = [places.get(id), seats.get(id)]
    const to = box && seat ? overThat(box, seat) : 'scale(0.6)'
    const how = { duration: GOES, easing: easing(), fill: 'forwards' } as const
    const goes = ghost.animate(
      [
        { transform: 'none', opacity: 1 },
        { opacity: 1, offset: 0.6 },
        { transform: to, opacity: 0 },
      ],
      how,
    )
    goes.onfinish = () => ghost.remove()
    return ghost
  })
  return () => {
    for (const ghost of all) ghost.remove()
  }
}

/** The page has the other now; what is told stops it. */
export function comes(stage: HTMLElement, left: Left): () => void {
  if (calm()) return () => undefined
  if (left.pictures.size > 0) return toSeats(stage, left)
  toTiles(stage, left.places)
  return () => undefined
}
