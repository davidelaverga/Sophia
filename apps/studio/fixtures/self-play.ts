// The simulated evening plays itself through (self-story.ts), from the first word to the last, with a hand that is seen: it presses, writes and
// drags what anyone would. Whoever presses anything takes over.
import { now } from '../src/next/self/store.ts'
import { letterNow } from './self-letter.ts'
import { seaNow } from './self-sea.ts'
import { TABLE_STEPS } from './table-play.ts'

class Over extends Error {}
let on: object | null = null
export const isPlaying = (): boolean => on !== null
type What = string | (() => Element | null)

const seen = (el: Element) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
const find = (what: What): HTMLElement | null => {
  const el =
    typeof what === 'function'
      ? what()
      : [...document.querySelectorAll('.places button')].find((b) => seen(b) && b.textContent.trim() === what)
  return el instanceof HTMLElement ? el : null
}
function handOf(): HTMLElement {
  const is = document.querySelector<HTMLElement>('.tale-hand')
  if (is) return is
  const hand = document.createElement('div')
  hand.className = 'tale-hand'
  hand.ariaHidden = 'true'
  document.body.append(hand)
  return hand
}
const fire = (el: Element, type: string, x: number, y: number) =>
  el.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      clientX: x,
      clientY: y,
      pointerId: 1,
      button: 0,
      isPrimary: true,
      pointerType: 'mouse',
    }),
  )

/** A hand that does what anyone would, and stops as soon as it isn't its turn. */
/** So long after it did something the hand goes. */
const RESTS = 1300
export class Player {
  private readonly hand = handOf()
  private readonly mine: object
  constructor(mine: object) {
    this.mine = mine
  }
  wait = async (ms: number): Promise<void> => {
    const end = performance.now() + ms
    do {
      if (on !== this.mine) throw new Over()
      await new Promise((r) => setTimeout(r, 30))
    } while (performance.now() < end)
  }
  /** For so long, by the clock: as fast as it is anywhere, however slow the page is there. */
  private async along(ms: number, does: (k: number) => void): Promise<void> {
    const began = performance.now()
    for (let k = 0; k < 1;) {
      await this.wait(16)
      k = Math.min(1, (performance.now() - began) / ms)
      does(k)
    }
  }
  until = async (is: () => unknown, what = 'it', most = 60_000): Promise<void> => {
    const end = performance.now() + most
    while (!is()) {
      if (performance.now() > end) throw new Error(`Waited too long for ${what}`)
      await this.wait(50)
    }
  }
  private rests: ReturnType<typeof setTimeout> | undefined
  /** With nothing to do it isn't there. */
  private at(x: number, y: number): void {
    this.hand.style.transform = `translate(${String(x)}px,${String(y)}px)`
    clearTimeout(this.rests)
    delete this.hand.dataset['rests']
    this.rests = setTimeout(() => (this.hand.dataset['rests'] = ''), RESTS)
  }
  private async to(x: number, y: number): Promise<void> {
    this.hand.style.transition = 'transform 620ms cubic-bezier(.3,.7,.2,1)'
    this.at(x, y)
    await this.wait(680)
  }
  private async go(what: What): Promise<HTMLElement | null> {
    await this.until(() => find(what), typeof what === 'string' ? what : 'a piece')
    await this.wait(420)
    const r = find(what)?.getBoundingClientRect()
    if (r) await this.to(r.left + Math.min(r.width / 2, 120), r.top + Math.min(r.height / 2, 40))
    return find(what)
  }
  press = async (what: What): Promise<void> => {
    const el = await this.go(what)
    if (!el) return
    const r = el.getBoundingClientRect()
    this.hand.dataset['down'] = ''
    await this.wait(120)
    delete this.hand.dataset['down']
    const [x, y] = [r.left + r.width / 2, r.top + r.height / 2]
    fire(el, 'pointerdown', x, y)
    fire(document.body, 'pointerup', x, y)
    el.focus({ preventScroll: true })
    el.click()
    await this.wait(200)
  }
  /** Taken by its top, there it goes, and is let go. */
  drag = async (what: What, dx: number, dy: number, holds = 0): Promise<void> => {
    await this.until(() => find(what))
    const el = find(what)
    if (!el) return
    const r = el.getBoundingClientRect()
    const [x, y] = [r.left + r.width / 2, r.top + Math.min(20, r.height / 2)]
    await this.to(x, y)
    this.hand.dataset['down'] = ''
    this.hand.style.transition = 'none'
    el.setPointerCapture = () => undefined
    fire(el, 'pointerdown', x, y)
    await this.along(1200, (gone) => {
      const k = 1 - (1 - gone) ** 3
      this.at(x + dx * k, y + dy * k)
      fire(el, 'pointermove', x + dx * k, y + dy * k)
    })
    await this.wait(holds)
    fire(el, 'pointerup', x + dx, y + dy)
    delete this.hand.dataset['down']
    await this.wait(300)
  }
  /** Goes on to something and is on it, a little below its middle, without pressing it. */
  over = async (at: () => { x: number; y: number } | null, el: Element, down = 0): Promise<void> => {
    const mid = at()
    if (!mid) return
    await this.to(mid.x, mid.y + down)
    fire(el, 'pointermove', mid.x, mid.y + down)
    await this.wait(300)
  }
  /** Round something, so many times: by its rim, as one turns a wheel. */
  rounds = async (
    at: () => { x: number; y: number } | null,
    el: Element | null,
    r: number,
    times: number,
  ): Promise<void> => {
    const mid = at()
    if (!mid || !el) return
    const rim = (k: number) => ({ x: mid.x + r * Math.sin(k * 2 * Math.PI), y: mid.y - r * Math.cos(k * 2 * Math.PI) })
    const from = rim(0)
    await this.to(from.x, from.y)
    this.hand.dataset['down'] = ''
    this.hand.style.transition = 'none'
    if (el instanceof HTMLElement) el.setPointerCapture = () => undefined
    fire(el, 'pointerdown', from.x, from.y)
    await this.along(times * 1000, (k) => {
      const { x, y } = rim(-times * k)
      this.at(x, y)
      fire(el, 'pointermove', x, y)
    })
    fire(el, 'pointerup', from.x, from.y)
    delete this.hand.dataset['down']
    await this.wait(200)
  }
  /** A picture is brought from outside of the page, and let go there. */
  lets = async (file: File, to: { x: number; y: number }): Promise<void> => {
    const held = document.createElement('img')
    held.className = 'tale-held'
    held.alt = ''
    held.src = URL.createObjectURL(file)
    this.hand.append(held)
    await this.to(window.innerWidth + 60, window.innerHeight * 0.7)
    this.hand.dataset['down'] = ''
    await this.wait(60)
    this.hand.style.transition = 'transform 1100ms cubic-bezier(.3,.7,.2,1)'
    this.at(to.x, to.y)
    const page = document.querySelector('.self')
    const data = new DataTransfer()
    data.items.add(file)
    const does = (type: string) =>
      page?.dispatchEvent(
        new DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true, clientX: to.x, clientY: to.y }),
      )
    does('dragover')
    await this.wait(1250)
    does('drop')
    held.remove()
    delete this.hand.dataset['down']
    await this.wait(500)
  }
  /** A value is moved by its knob. */
  slides = async (input: HTMLInputElement | null, to: number, ms: number): Promise<void> => {
    if (!input) return
    const from = Number(input.value)
    const at = (value: number) => {
      const r = input.getBoundingClientRect()
      const k = (value - Number(input.min)) / (Number(input.max) - Number(input.min))
      return { x: r.left + 9 + (r.width - 18) * k, y: r.top + r.height / 2 }
    }
    await this.to(at(from).x, at(from).y)
    this.hand.dataset['down'] = ''
    this.hand.style.transition = 'none'
    await this.along(ms, (k) => {
      input.value = String(from + (to - from) * (1 - (1 - k) ** 2))
      input.dispatchEvent(new Event('input', { bubbles: true }))
      this.at(at(Number(input.value)).x, at(Number(input.value)).y)
    })
    delete this.hand.dataset['down']
  }
  write = async (text: string): Promise<void> => {
    const field = await this.go(() => document.querySelector('#c-input'))
    if (!(field instanceof HTMLTextAreaElement)) return
    field.focus()
    for (let i = 1; i <= text.length; i++) {
      writes(field, text.slice(0, i))
      await this.wait(34)
    }
    await this.wait(260)
    field.form?.requestSubmit()
    field.blur()
    await this.wait(200)
  }
}
/** As the keyboard does: React hears of it. */
function writes(field: HTMLTextAreaElement, text: string): void {
  field.select()
  document.execCommand('insertText', false, text)
}
const $ = (what: string) => () => document.querySelector(what)
const offers = (label: string) => () => now().choices[0]?.label === label
const quiet = () => !['speak', 'write', 'think', 'check'].includes(now().her?.is ?? 'rest')

const STEPS: readonly ((p: Player) => Promise<void>)[] = [
  async ({ press, until }) => {
    await press('Talk')
    await until(offers('Yes, write it'))
  },
  async ({ press, until }) => {
    await press('Yes, write it')
    await until(offers('Keep it'))
    await press('Keep it')
    await until(offers('Yes, plan it'))
  },
  async ({ press, until, wait }) => {
    await press($('.self-letter p[data-p="miss"]'))
    await wait(900)
    await press('Make it warmer')
    await until(offers('Yes'))
    await wait(500)
    await press('Yes')
    await wait(500)
    await press('See what changed')
    await wait(2400)
    await press('Hide what changed')
  },
  async ({ write, press, until, wait }) => {
    await write('Plan the weekend')
    await until(() => now().her?.is === 'stuck')
    await wait(2600)
    await press('Ask again')
    await until(offers('Yes, the 10:30'))
    await press('Yes, the 10:30')
    await until(offers('Yes, paint it'))
  },
  async ({ drag, press, wait }) => {
    await press($('.self-tab[data-of="weekend"]'))
    await wait(900)
    const day = (document.querySelector<HTMLElement>('.self-blocks')?.offsetWidth ?? 0) / 3
    await drag($('.self-blocks [data-b="dinner"]'), 0, -76)
    await wait(3400)
    await drag($('.self-blocks [data-b="market"]'), day, 60, 620)
    await wait(3400)
  },
  async ({ write, until, wait, drag }) => {
    await write('Paint the sea')
    await until(() => (seaNow()?.laid ?? 0) >= 1)
    await until(quiet)
    await wait(300)
    await drag($('.self-sea canvas'), 180, 0)
    await wait(1500)
  },
  async ({ press, until, wait }) => {
    await until(offers('Yes, put it on'))
    await press('Yes, put it on')
    await until(() => letterNow()?.two && quiet())
    await wait(300)
    await press('Turn to the letter')
    await wait(2300)
    await press('Turn to the picture')
    await wait(600)
  },
  async ({ press, until, wait }) => {
    await until(offers('Remember it'))
    await press('Remember it')
    await wait(4400)
  },
  async ({ press, wait }) => {
    await press('Close')
    await wait(900)
    await press('Everything we’ve said')
    await wait(1400)
    for (let i = 0; i < 34; i++) {
      document.querySelector('.self')?.dispatchEvent(new WheelEvent('wheel', { deltaY: -46, bubbles: true }))
      await wait(34)
    }
    await wait(1700)
    await press('Back to now')
    await wait(1300)
  },
]
export function stopsPlaying(): void {
  on = null
  document.querySelector('.tale-hand')?.remove()
}
/** Whether it came to its end. */
export async function plays(which = 'tonight'): Promise<boolean> {
  const mine = {}
  on = mine
  try {
    for (const step of which === 'table' ? TABLE_STEPS : STEPS) await step(new Player(mine))
    return true
  } catch (e) {
    if (e instanceof Over) return false
    throw e
  } finally {
    if (on === mine) stopsPlaying()
  }
}
