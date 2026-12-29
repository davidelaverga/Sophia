// What a piece of the board's is as a file, for whoever takes it along (live-board-card.ts): a painting is a picture, and what is read is a page that opens and
// prints anywhere, with where it is from. What works is a page of its own already.
import { saveFile } from '../src/next/self/things/thing.ts'
import { nameFor } from './live-board-says.ts'

const bytesOf = (picture64: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(picture64), (one) => one.codePointAt(0) ?? 0)
const pictureOf = (picture64: string): Blob => new Blob([bytesOf(picture64)], { type: 'image/jpeg' })
export const savesPicture = (name: string, picture64: string): void =>
  saveFile(`${nameFor(name)}.jpg`, pictureOf(picture64))
/** To the clipboard, which takes it as nothing but a PNG. */
export async function copiesPicture(picture64: string): Promise<void> {
  const png = async (): Promise<Blob> => {
    const image = await createImageBitmap(pictureOf(picture64))
    const canvas = document.createElement('canvas')
    Object.assign(canvas, { width: image.width, height: image.height })
    canvas.getContext('2d')?.drawImage(image, 0, 0)
    return new Promise((ok, no) => {
      canvas.toBlob((blob) => (blob ? ok(blob) : no(new Error('The picture could not be read'))))
    })
  }
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': png() })])
}

const PAPER = `body{margin:0 auto;max-width:44rem;padding:3rem 1.5rem 4rem;font:17px/1.6 system-ui,sans-serif;color:#1d1b22;background:#fff}
h1,h2{font-size:1.9rem;line-height:1.2;margin:0 0 1rem}h3{font-size:1.2rem;margin:2rem 0 .4rem}h4{margin:1.5rem 0 .3rem}p{margin:.7rem 0}
table{border-collapse:collapse;width:100%;margin:1rem 0}th,td{text-align:left;vertical-align:top;padding:.45rem 1rem .45rem 0;border-bottom:1px solid #e3e1ea}
a{color:#4b3fa7;overflow-wrap:anywhere}li{margin:.25rem 0}@media print{body{padding:0}}`
const escaped = (text: string): string =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')
/** `paper` is what stands on the sheet: it is built of plain elements there, and has nothing in it that runs. */
export function savesPaper(name: string, paper: HTMLElement): void {
  const is = `<!doctype html>\n<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escaped(name)}</title><style>${PAPER}</style>${paper.innerHTML}</html>\n`
  saveFile(`${nameFor(name)}.html`, new Blob([is], { type: 'text/html' }))
}
