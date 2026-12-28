// Something one brought (docs/plans/one-table.md): a picture let go on the page, or chosen. It is there as it is, by its name, and what she makes may be made
// like it. What of it stands out is worked out here: nothing of it is sent anywhere by this.
import type { Point, Space } from '../types.ts'
import { make, saveFile, Sheet, type About } from './thing.ts'
import { coloursOf, type Colours } from './stands-out.ts'
import './table.css'

export class Brought extends Sheet<null> {
  readonly own = true
  readonly keepsShape = true
  readonly picture: HTMLImageElement
  readonly cameFrom: Point | null
  private readonly blob: Blob

  constructor(space: Space, { blob, cameFrom, ...about }: About & { blob: Blob; cameFrom: Point | null }) {
    super(space, about, 'self-brought', 460)
    this.blob = blob
    this.cameFrom = cameFrom
    this.picture = make('img', { src: URL.createObjectURL(blob), alt: about.name })
    this.el.append(this.picture)
  }
  protected snapshot(): null {
    return null
  }
  protected puts(): void {
    // It is as it was brought.
  }
  override async copy(): Promise<void> {
    await navigator.clipboard.write([new ClipboardItem({ [this.blob.type]: this.blob })])
  }
  override save(): void {
    saveFile(this.file, this.blob)
  }
}

/** So many each way are enough to tell a colour. */
const MANY = 72
/** What stands out in a picture that is on the page. */
export async function coloursIn(picture: HTMLImageElement): Promise<Colours | null> {
  await picture.decode()
  const canvas = make('canvas', { width: MANY, height: MANY })
  const pen = canvas.getContext('2d', { willReadFrequently: true })
  if (!pen) return null
  pen.drawImage(picture, 0, 0, MANY, MANY)
  return coloursOf(pen.getImageData(0, 0, MANY, MANY).data, MANY)
}
