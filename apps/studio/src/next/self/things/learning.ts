// Something one learns by setting it (docs/plans/real-results.md): one thing has a few steps, and what comes of each is seen large as it is set. All of them at once are seen
// once one asks for that. It is drawn from plain data, so it is as good on a phone and in the evening as anywhere; what counts is what the service says it is set to.
import type { Space } from '../types.ts'
import type { LearningControl, LearningIs, LearningLesson, LearningVisual } from './record.ts'
import { sourceOf } from './read-report.ts'
import { make, Sheet, type About } from './thing.ts'
import './learning.css'

export type LearningContent = About & {
  is: LearningIs
  /** It is set to that step, which was seen first. */
  onStep: (part: string, step: number, was: number) => void
  /** All of them are asked for. */
  onVisual: (part: string) => void
}
const WIDE = 760
const isControl = (one: LearningIs['parts'][number]): one is LearningControl => one.kind === 'control'
export const controlOf = ({ parts }: LearningIs): LearningControl | undefined => parts.find(isControl)
/** As one reads a number: no more of it than tells one step from another. */
const amount = (value: number): string => value.toLocaleString('en-GB', { maximumFractionDigits: 2 })
/** How high each stands beside the highest; one that is under nothing has no height. */
export function sharesOf({ steps }: LearningControl): readonly number[] {
  const most = Math.max(...steps.map(({ value }) => value), 0)
  return steps.map(({ value }) => (most > 0 ? Math.max(0, value) / most : 0))
}

export class Learning extends Sheet<LearningIs> {
  private is: LearningIs
  private readonly content: LearningContent
  private readonly within = make('div', { class: 'self-in' })
  private sets: ((step: number) => void)[] = []

  constructor(space: Space, content: LearningContent) {
    super(space, content, 'self-learning', WIDE)
    this.content = content
    this.is = content.is
    this.rested = content.is.state.step
    this.el.append(this.within)
    this.lays()
  }
  private lays(): void {
    const { title, parts, sources, state } = this.is
    this.sets = []
    const read = sources.map((one) => {
      const { name, url } = sourceOf(one)
      return url === undefined
        ? make('span', {}, name)
        : make('a', { href: url, target: '_blank', rel: 'noreferrer noopener' }, name)
    })
    this.within.replaceChildren(
      make('h2', {}, title),
      ...parts.map((one) => {
        if (one.kind === 'control') return this.control(one)
        return one.kind === 'visual' ? this.visual(one) : this.lesson(one)
      }),
      ...(read.length > 0 ? [make('footer', { class: 'self-sub' }, 'From ', ...read)] : []),
    )
    this.seen(state.step)
  }
  /** Everything that stands by how it is set. */
  private seen(step: number): void {
    for (const sets of this.sets) sets(step)
  }
  /** By hand it is seen at once; what the service says has the last word. */
  private sees(step: number): void {
    if (!this.isLast) return this.seen(this.is.state.step)
    this.is = { ...this.is, state: { ...this.is.state, step } }
    this.seen(step)
  }
  /** Told where it came to rest, and not at every step on the way there. */
  private comesToRest(part: string): void {
    const { step } = this.is.state
    if (step === this.rested) return
    const was = this.rested
    this.rested = step
    this.used(() => this.content.onStep(part, step, was))
  }
  /** It is being moved, and hasn't come to rest: whatever comes meanwhile, it stays in one's hand. */
  private isInHand = false
  /** The step it was last told to be at. */
  private rested: number
  /** Each use is told with how often it was used until then; the next one is one more. */
  private used(tells: () => void): void {
    tells()
    const { state } = this.is
    this.is = { ...this.is, state: { ...state, sequence: state.sequence + 1 } }
  }

  /* ── What it is made of ── */
  private control({ id, title, measure, unit, steps }: LearningControl): HTMLElement {
    const [now, note, label] = [make('strong'), make('p', { class: 'self-note' }), make('output')]
    const input = make('input', { type: 'range', min: 0, max: steps.length - 1, step: 1, 'aria-label': title })
    input.addEventListener('input', () => {
      this.isInHand = true
      this.sees(Number(input.value))
    })
    input.addEventListener('change', () => {
      this.isInHand = false
      this.comesToRest(id)
    })
    this.sets.push((step) => {
      const is = steps[step]
      if (!is) return
      input.value = String(step)
      input.style.setProperty('--v', String(step / (steps.length - 1)))
      input.setAttribute('aria-valuetext', `${is.label}: ${amount(is.value)} ${unit}`)
      now.replaceChildren(amount(is.value), make('small', {}, ` ${unit}`))
      note.textContent = is.note
      label.textContent = is.label
    })
    return make(
      'section',
      { 'data-part': id },
      make('div', { class: 'self-observed', 'aria-live': 'polite' }, make('span', {}, measure), now, note),
      make('div', { class: 'self-value' }, make('div', {}, make('span', {}, title), label), input),
    )
  }
  private visual(one: LearningVisual): HTMLElement {
    const control = controlOf(this.is)
    if (this.is.state.visual !== one.id || !control) return this.offered(one)
    const all = one.mode === 'bars' ? this.bars(control) : this.table(control)
    return make('section', { 'data-part': one.id }, make('h3', {}, one.title), all)
  }
  private offered({ id, title, reason }: LearningVisual): HTMLElement {
    const button = make(
      'button',
      { type: 'button', class: 'self-offers' },
      make('strong', {}, title),
      make('span', {}, reason),
    )
    button.addEventListener('click', () => {
      if (!this.isLast) return
      this.is = { ...this.is, state: { ...this.is.state, visual: id } }
      this.lays()
      this.space.sized()
      this.used(() => this.content.onVisual(id))
    })
    return make('section', { 'data-part': id }, button)
  }
  /** Each is pressed as well: it is set to that. */
  private bars(control: LearningControl): HTMLElement {
    const shares = sharesOf(control)
    const all = control.steps.map(({ label, value }, i) => {
      const name = `${label}: ${amount(value)} ${control.unit}`
      const bar = make(
        'button',
        { type: 'button', 'aria-label': name },
        make('b', {}, amount(value)),
        make('i'),
        make('span', {}, label),
      )
      bar.style.setProperty('--share', String(shares[i] ?? 0))
      bar.addEventListener('click', () => {
        this.sees(i)
        this.comesToRest(control.id)
      })
      return bar
    })
    this.sets.push((step) => {
      for (const [i, bar] of all.entries()) bar.ariaPressed = String(i === step)
    })
    return make('div', { class: 'self-bars' }, ...all)
  }
  private table({ measure, unit, steps }: LearningControl): HTMLElement {
    const rows = steps.map(({ label, value, note }) =>
      make(
        'tr',
        {},
        make('th', { scope: 'row' }, label),
        make('td', {}, `${amount(value)} ${unit}`),
        make('td', {}, note),
      ),
    )
    this.sets.push((step) => {
      for (const [i, row] of rows.entries()) row.toggleAttribute('data-now', i === step)
    })
    return make('div', { class: 'self-table' }, make('table', { 'aria-label': measure }, make('tbody', {}, ...rows)))
  }
  private lesson({ id, title, text }: LearningLesson): HTMLElement {
    return make('section', { 'data-part': id }, make('h3', {}, title), make('p', {}, text))
  }

  /** How it is set now, and on which use of it that was. */
  get state(): LearningIs['state'] {
    return this.is.state
  }
  protected snapshot(): LearningIs {
    return this.is
  }
  protected puts(is: LearningIs): void {
    const { state, ...rest } = this.is
    const { state: next, ...others } = is
    this.rested = next.step
    // Only set otherwise: what one has in hand stays there.
    if (state.visual === next.visual && JSON.stringify(rest) === JSON.stringify(others)) {
      const step = this.isInHand ? state.step : next.step
      this.is = { ...is, state: { ...next, step } }
      return this.seen(step)
    }
    this.is = is
    this.isInHand = false
    this.lays()
    this.space.sized()
  }
  protected override text(): string {
    const { title, parts, state } = this.is
    const each = parts.map((one) => {
      if (one.kind === 'lesson') return `${one.title}\n${one.text}`
      if (one.kind === 'visual') return ''
      const steps = one.steps.map(
        ({ label, value, note }, i) =>
          `${label}: ${amount(value)} ${one.unit}${i === state.step ? ' (now)' : ''}. ${note}`,
      )
      return [one.title, ...steps].join('\n')
    })
    return [title, ...each].filter(Boolean).join('\n\n')
  }
}
