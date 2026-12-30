// A page she built that works (docs/plans/real-results.md): it runs in its own frame, and what it is used by is in it. Under it stands whether everything in it was
// tried, and what can be done where it wasn't. It is used by hand and by her, who goes to the one she means (in-page.ts). What she draws herself is works.ts.
import type { Point, Space } from '../types.ts'
import { checkSays, mendsOf, type Mends } from './check.ts'
import { framed, pageIn } from './framed.ts'
import { InPage, type PageStep, type PageUsed, type Tells } from './in-page.ts'
import { Parts } from './parts.ts'
import type { CheckIs, ExplainsIs, PageIs } from './record.ts'
import { make, saveFile, Sheet, type About } from './thing.ts'
import './table.css'

export interface WorksPageIs extends PageIs {
  check: CheckIs | null
  /** Of a page that explains: all there is of the subject, which of it that is, and what it rests on. */
  subject?: Pick<ExplainsIs, 'parts' | 'part' | 'from'>
}
export interface WorksPageContent extends About {
  is: WorksPageIs
  tells: Tells
  /** Left out where nobody can do that. */
  mends?: (what: Mends) => void
  onPart?: (id: string) => void
}
const WIDE = 960

export class WorksPage extends Sheet<WorksPageIs> {
  readonly keepsShape = true
  readonly page: InPage
  private is: WorksPageIs
  private readonly content: WorksPageContent
  private readonly seen = make('img', { alt: '', referrerpolicy: 'no-referrer', hidden: true })
  private readonly figure = make('div', { class: 'self-figure' }, this.seen)
  private readonly foot = make('footer', { class: 'self-checked' })
  private runs = ''

  constructor(space: Space, content: WorksPageContent) {
    super(space, content, `self-works self-works-page${content.is.subject ? ' self-explains-page' : ''}`, WIDE)
    this.content = content
    this.is = content.is
    this.page = new InPage(content.tells)
    this.el.append(this.figure, this.foot)
    this.puts(content.is)
  }

  protected snapshot(): WorksPageIs {
    return this.is
  }
  protected puts(is: WorksPageIs): void {
    this.is = is
    if (this.runs !== is.page.url) this.shows(is)
    this.stands(is.check)
    this.has(is.subject)
  }
  /** All there is of its subject, in one line under it. */
  private has(subject: WorksPageIs['subject']): void {
    if (!subject) return
    const { parts, part, from } = subject
    const line = new Parts(parts, (id) => this.content.onPart?.(id))
    line.marks(part, new Set())
    this.foot.hidden = false
    this.foot.replaceChildren(...(parts.length > 0 ? [line.el] : []), make('p', { class: 'self-sub' }, from))
  }
  /** How it looked where it was tried is there until the page itself is. */
  private shows({ page: { url, size }, shot }: WorksPageIs): void {
    this.runs = url
    this.el.removeAttribute('data-runs')
    this.seen.hidden = shot === null
    if (shot !== null) this.seen.src = shot
    this.page.runs?.box.remove()
    const runs = framed(url, { title: this.name, size, here: () => this.isHere() })
    this.page.begins(runs)
    this.figure.append(runs.box)
  }
  private isHere(): void {
    this.page.comes()
    this.el.toggleAttribute('data-runs', true)
  }
  private stands(check: CheckIs | null): void {
    const mends = this.content.mends ? mendsOf(check) : null
    const button = mends && make('button', { type: 'button' }, mends.label)
    button?.addEventListener('click', () => mends && this.content.mends?.(mends.does))
    this.foot.replaceChildren(make('p', { role: 'status' }, checkSays(check)), ...(button ? [button] : []))
    this.foot.hidden = check === null
    this.el.dataset['check'] = check?.state ?? 'none'
  }

  /* ── It is used by her ── */
  operates(steps: readonly PageStep[]): Promise<PageUsed> {
    return this.page.operates(steps)
  }
  /** Where the page has her press something. */
  get herAt(): Point | null {
    const { light, runs } = this.page
    const r = light && pageIn(runs?.box)?.getBoundingClientRect()
    return light && r && r.width > 0 ? { x: r.left + r.width * light.x, y: r.top + r.height * light.y } : null
  }

  /* ── It is taken along ── */
  override save(): void {
    fetch(this.is.page.url, { referrerPolicy: 'no-referrer' })
      .then((answer) => (answer.ok ? answer.blob() : Promise.reject(new Error(String(answer.status)))))
      .then(
        (page) => saveFile(this.file, page),
        () => this.space.cant('It couldn’t be saved', 'Its page didn’t answer. Try it once more in a moment.'),
      )
  }
  protected override text(): string {
    return [this.name, this.versions[this.at]?.what, checkSays(this.is.check)].filter(Boolean).join('\n')
  }
}
