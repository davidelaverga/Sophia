// Where one is writing on the piece, for her to attend to (docs/plans/one-moment.md): the end of the words in the field that has
// the focus, told as it changes; null once none has.
interface Point {
  x: number
  y: number
}

let ruler: CanvasRenderingContext2D | null = null

function endOf(field: HTMLInputElement): Point {
  const { left, top, width, height } = field.getBoundingClientRect()
  const { font, paddingLeft } = getComputedStyle(field)
  ruler ??= document.createElement('canvas').getContext('2d')
  if (ruler) ruler.font = font
  const written = parseFloat(paddingLeft) + (ruler?.measureText(field.value).width ?? 0)
  return { x: left + Math.min(written, width), y: top + height / 2 }
}

const isField = (el: Element | null): el is HTMLInputElement =>
  el instanceof HTMLInputElement && el.type !== 'checkbox' && el.closest('.wi') !== null

export function writes(tell: (at: Point | null) => void): () => void {
  const said = () => tell(isField(document.activeElement) ? endOf(document.activeElement) : null)
  const gone = () => requestAnimationFrame(said)
  document.addEventListener('focusin', said)
  document.addEventListener('input', said)
  document.addEventListener('focusout', gone)
  said()
  return () => {
    document.removeEventListener('focusin', said)
    document.removeEventListener('input', said)
    document.removeEventListener('focusout', gone)
  }
}
