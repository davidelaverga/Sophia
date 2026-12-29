// A drawing with a ground of its own, such as a sky and a beach, is a picture: at night its colours stay as they are (live-board.css), where a diagram
// drawn on the page's white turns with the page.
const SHAPES = 'rect, path, polygon'
/** So much of the drawing has to be ground. */
const MOST = 0.85
const WHITE = 246
/** What it is laid with first; more than that isn't its ground. */
const FIRST = 4

const isColoured = (fill: string): boolean => {
  const [r = 255, g = 255, b = 255, a = 1] = (fill.match(/[\d.]+/gu) ?? []).map(Number)
  return fill.startsWith('rgb') && a > 0.5 && Math.min(r, g, b) < WHITE
}
function isGround(shape: SVGGraphicsElement, whole: DOMRect): boolean {
  const { width, height } = shape.getBoundingClientRect()
  if (width * height < whole.width * whole.height * MOST) return false
  const { fill } = getComputedStyle(shape)
  return fill.startsWith('url') || isColoured(fill)
}
function isScene(svg: SVGSVGElement): boolean {
  const whole = svg.getBoundingClientRect()
  if (whole.width === 0) return false
  return [...svg.querySelectorAll<SVGGraphicsElement>(SHAPES)].slice(0, FIRST).some((one) => isGround(one, whole))
}

/** Each drawing of it is known for what it is as it comes. */
export function knowsScenes(host: HTMLElement): void {
  let asked = 0
  const looks = () => {
    asked = 0
    for (const svg of host.querySelectorAll('svg')) svg.toggleAttribute('data-scene', isScene(svg))
  }
  const soon = () => {
    asked ||= requestAnimationFrame(looks)
  }
  new MutationObserver(soon).observe(host, { childList: true, subtree: true, attributeFilter: ['class', 'hidden'] })
  // Before it is on the page it has no size to be told by.
  new ResizeObserver(soon).observe(host)
}
