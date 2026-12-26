// From Home to the person's own space without a cut (docs/plans/personal-face-to-face.md): what the two have in common is told by the one
// to the other, so that it goes on from where it is seen; and the rest of Home makes way for it. It is of this page and this moment.
import { isAskedHome, whereLeft } from '../../../app/passage.ts'
import { calm, SPRING } from '../../home/moves.ts'

/** Longer than that, it wasn't from there that one came. */
const FRESH = 1500
const TAKES = 520
let left: { words: DOMRect | null; at: number } | null = null
/** The rest of Home while it goes: behind what comes, once there is something to be behind of. */
let leaving: HTMLElement | null = null

const px = (n: number) => `${n.toFixed(1)}px`

/** The rest of Home, in a copy that nobody reads: each goes to the side it is at, and is gone from under what comes before it is out. */
function makesWay(home: HTMLElement): void {
  const at = home.getBoundingClientRect()
  const copy = home.cloneNode(true)
  if (!(copy instanceof HTMLElement)) return
  copy.inert = true
  copy.ariaHidden = 'true'
  copy.classList.add('self-leaves')
  for (const el of [copy, ...copy.querySelectorAll('[id]')]) el.removeAttribute('id')
  Object.assign(copy.style, { left: px(at.x), top: px(at.y), width: px(at.width), height: px(at.height) })
  document.body.append(copy)
  leaving = copy
  const middle = at.x + at.width / 2
  for (const one of copy.querySelectorAll<HTMLElement>('[data-moves]')) {
    const { x, width } = one.getBoundingClientRect()
    const by = (x + width / 2 < middle ? -1 : 1) * at.width * 0.34
    // The one that was pressed opens until it is the whole place; the rest go aside.
    const out = one.matches('.hb-space') ? 'scale(3.2)' : `translateX(${px(by)}) scale(0.9)`
    one.animate(
      [
        { transform: 'none', opacity: 1 },
        { opacity: 0, offset: 0.75 },
        { transform: out, opacity: 0 },
      ],
      { duration: TAKES, easing: 'cubic-bezier(0.3, 0, 0.5, 1)', fill: 'both' },
    )
  }
  setTimeout(() => {
    copy.remove()
    leaving = null
  }, TAKES)
}

/** Home is being left for it. */
export function leavesHome(): void {
  const home = document.querySelector<HTMLElement>('main.vh-home[data-boards]')
  if (!home) return
  left = { words: home.querySelector('.hb-space .hb-said')?.getBoundingClientRect() ?? null, at: performance.now() }
  if (!calm()) makesWay(home)
}

/** What of it can come from somewhere (next/self/stage.ts). */
interface Comes {
  herFrom: (at: { x: number; y: number; r: number }) => void
}
/** She comes from where she was on Home, where one was just there. */
export function fromHome(stage: Comes): void {
  const [is, her] = [left, whereLeft()]
  left = null
  if (leaving) document.querySelector('.places')?.prepend(leaving)
  if (!is || performance.now() - is.at > FRESH || !her || calm()) return
  stage.herFrom({ x: her.x, y: her.y, r: her.size / 2 })
}

let her: { rect: DOMRect; at: number } | null = null
/** The person's own space as Home is on its way: she stays where she is, on its ground, and what was said goes out. */
let stays: { copy: HTMLElement; watch: ReturnType<typeof setInterval> } | null = null
const OUT = 240
const LOOKS = 60
function endsStay(): void {
  if (!stays) return
  clearInterval(stays.watch)
  stays.copy.remove()
  stays = null
}
function staysOn(draws: () => void): void {
  const place = document.querySelector<HTMLElement>('.places[data-face]')
  const copy = place?.cloneNode(true)
  if (!place || !(copy instanceof HTMLElement)) return
  endsStay()
  copy.inert = true
  copy.ariaHidden = 'true'
  copy.classList.add('self-stays')
  for (const el of [copy, ...copy.querySelectorAll('[id]')]) el.removeAttribute('id')
  // What a copy doesn't have of itself: her as she is drawn, and what is in the field.
  const [orb, seen] = [place, copy].map((one) => one.querySelector<HTMLCanvasElement>('canvas.self-orb'))
  draws()
  if (orb && seen) seen.getContext('2d')?.drawImage(orb, 0, 0)
  const [field, written] = [place, copy].map((one) => one.querySelector('textarea'))
  if (field && written) written.value = field.value
  document.body.append(copy)
  for (const one of copy.querySelectorAll('.self > :not(.self-orb, .self-glow, .self-tint)'))
    one.animate([{ opacity: 0 }], { duration: OUT, easing: 'ease-out', fill: 'forwards' })
  // No longer than Home may take, nor over any other place one went to meanwhile.
  const began = performance.now()
  const watch = setInterval(() => {
    if (window.location.pathname !== '/' || performance.now() - began > FRESH) endsStay()
  }, LOOKS)
  stays = { copy, watch }
}

/** The person's own space is being left: her light goes on from there, where there is one to go on. */
export const leavesFace = (rect: DOMRect, draws: () => void): void => {
  her = rect.width > 0 ? { rect, at: performance.now() } : null
  if (her && isAskedHome() && !calm()) staysOn(draws)
}
export function herFromFace(light: HTMLElement): void {
  const was = her
  her = null
  // From here on she is there.
  endsStay()
  if (!was || performance.now() - was.at > FRESH || calm()) return
  const to = light.getBoundingClientRect()
  const by = `translate(${px(was.rect.x - to.x)}, ${px(was.rect.y - to.y)}) scale(${String(was.rect.width / to.width)})`
  light.style.transformOrigin = '0 0'
  light.animate([{ transform: by }, { transform: 'none' }], { duration: 760, easing: SPRING })
}
