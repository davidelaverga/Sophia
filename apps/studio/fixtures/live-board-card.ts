// One piece of the board's (live-board.ts) as a sheet of the table: a page that works, painted designs, an explanation, a report. It is there from the
// first word on, as large as it will be: first what it is going to be, each part as it is known, and then the thing itself in the same place.
// What was built runs in a frame that reaches nothing of this page; how it looked where it was tried lies under it, and the page takes its colour there.
import { make, saveFile, Sheet } from '../src/next/self/things/thing.ts'
import type { News, Space } from '../src/next/self/types.ts'
import { atOf, footOf, kindOf, nameOf, newsOf } from './live-board-says.ts'
import type { Board, Control, Direction, Model, Piece, PieceVersion, Stage, Step, Used } from './live-board-types.ts'
import './live-board.css'

const SIZE = { width: 1280, height: 800 }
const WIDE = 960
const jpeg = (picture: string): string => `data:image/jpeg;base64,${picture}`
const isDocument = ({ kind }: Piece): boolean => kind === 'report' || kind === 'package'
/** What can be pressed of a piece, and by whom it is done. */
export interface Hands {
  picks: (p: Piece, n: number) => void
  repairs: (p: Piece) => void
  again: (p: Piece) => void
  stops: (p: Piece) => void
}
/** What a page in its frame tells: how it can be used and how it stands, and what came of what was asked of it. */
interface Said {
  studio?: number
  used?: number
  done?: Used
  model?: Model
}

/** One part of what it is going to be; and what of it is drawn as it will move. */
interface Row {
  is: Control['kind'] | 'screen' | null
  name: string
  more: string
}
/** What it can be used by, in a few words. */
function rangeOf({ kind, min, max, unit = '', options = [] }: Control): string {
  if (kind === 'value') return `${String(min ?? '')} to ${String(max ?? '')} ${unit}`.trim()
  return kind === 'choice' ? options.join(', ') : ''
}

async function inlined(file: string): Promise<string> {
  const blob = await fetch(file).then((r) => r.blob())
  return new Promise((done) => {
    const reader = new FileReader()
    reader.addEventListener('load', () => done(typeof reader.result === 'string' ? reader.result : ''))
    reader.readAsDataURL(blob)
  })
}

export class LiveBoard extends Sheet<number> {
  news: News | null = null
  readonly piece: Piece
  private readonly board: Board
  private readonly hands: Hands
  private readonly on = make('div', { class: 'live-made-on' })
  private readonly plan = make('div', { class: 'live-made-plan' })
  private readonly seen = make('img', { class: 'live-made-seen', alt: '', hidden: true })
  private readonly foot = make('footer', { class: 'live-made-foot' })
  private stage: Stage | null = null
  /** What each part of it was drawn from: it is only drawn anew where that is another. */
  private readonly drawn = new Map<string, string>()
  private wasSeen = false
  private uses = 0
  private readonly used = new Map<number, (all: Used) => void>()

  constructor(space: Space, board: Board, piece: Piece, hands: Hands, wasSeen = false) {
    super(space, { id: `board-${piece.id}`, name: nameOf(piece), file: 'Piece.txt' }, 'live-made', WIDE)
    this.board = board
    this.piece = piece
    this.hands = hands
    this.wasSeen = wasSeen
    this.on.append(this.seen, this.plan)
    this.el.append(this.on, this.foot)
    window.addEventListener('message', (e: MessageEvent<Said>) => {
      if (e.data.studio === 1 && this.stage?.is(e.source) === true) this.hears(e.data)
    })
  }
  readonly keepsShape = true
  private get version(): PieceVersion | null {
    return this.board.pieces.shown(this.piece)
  }
  private get broken(): string[] {
    return this.piece.kind === 'proto' ? this.board.pieces.brokenIn(this.version) : []
  }

  /* ── As it is now ── */
  /** It has gone on: what is another is drawn, and nothing else. */
  sees(isOpen: boolean): void {
    const { piece: p } = this
    this.wasSeen ||= isOpen && atOf(p) === null
    this.el.dataset['kind'] = kindOf(p)
    this.el.toggleAttribute('data-busy', this.board.pieces.busy(p))
    this.once('name', nameOf(p), () => {
      this.name = nameOf(p)
      this.el.setAttribute('aria-label', this.name)
      this.told()
    })
    this.versionsOf(p)
    this.content(p)
    this.once('foot', this.footKey(), () => this.drawsFoot())
    const news = newsOf(p, this.wasSeen || isOpen)
    this.once('news', JSON.stringify(news), () => {
      this.news = news
      this.told()
    })
  }
  private once(what: string, is: string, draws: () => void): void {
    if (this.drawn.get(what) === is) return
    this.drawn.set(what, is)
    draws()
  }
  /** Each version of the board's is one of this sheet's; what is only written is there once it is. */
  private versionsOf(p: Piece): void {
    const many =
      p.kind === 'proto' || p.kind === 'picture' ? p.versions.length : Number(p.state === 'ready' || p.state === 'pick')
    while (this.versions.length < many) {
      const nth = this.versions.length
      this.adds({ by: 'sophia', what: p.versions[nth]?.said ?? 'Made it', is: nth, when: new Date() })
    }
    if (p.versions.length > 0 && p.now >= 0 && this.at !== p.now) this.at = p.now
  }
  private content(p: Piece): void {
    if (p.kind === 'explain') return this.explained()
    if (isDocument(p) && p.state === 'ready') return this.written(p)
    if (p.kind === 'picture' && this.version?.picture64) return this.painted(this.version.picture64)
    if (p.kind === 'proto' && this.version?.body !== undefined) return this.works(this.version)
    if (this.isPainted(p)) return
    if (p.directions.length > 0) return this.once('plan', this.designsKey(p), () => this.designs(p))
    this.once('plan', this.planKey(p), () => this.planned(p))
  }

  /* ── What it is going to be ── */
  /** The painting that was chosen stays where it is, and comes to life there. */
  private isPainted({ design }: Piece): boolean {
    const from = design ? this.board.pieces.pieces.find(({ id }) => id === design.p) : null
    const picture = (design && from?.directions[design.n]?.picture64) ?? null
    this.el.toggleAttribute('data-painted', picture !== null)
    if (picture === null) return false
    this.shot({ shot: picture, said: '' })
    return true
  }
  private planKey(p: Piece): string {
    const { flow } = p
    return JSON.stringify([p.title, p.words, p.lines, flow?.goal, flow?.controls, flow?.states.map((s) => s?.name)])
  }
  private planned(p: Piece): void {
    const { flow } = p
    const controls = (flow?.controls ?? []).filter((one) => one !== undefined)
    const states = (flow?.states ?? []).filter((one) => one !== undefined)
    const all: readonly Row[] = [
      ...p.lines.map(({ text }) => ({ is: null, name: text, more: '' })),
      ...controls.map((one) => ({ is: one.kind, name: one.name, more: rangeOf(one) })),
      ...(controls.length > 0 ? [] : states.map(({ name }) => ({ is: 'screen' as const, name, more: '' }))),
    ]
    this.plan.replaceChildren(
      make('h2', {}, p.title || p.words),
      flow?.goal ? make('p', { class: 'self-sub' }, flow.goal) : '',
      this.rows(all),
    )
  }
  /** What was there already stays as it is; only what is new comes. */
  private had = 0
  private rows(all: readonly Row[]): HTMLElement {
    const list = make('ol', {})
    list.style.setProperty('--many', String(all.length))
    for (const [i, { is, name, more }] of all.entries()) {
      const drawn = is === null ? null : make('i', { 'data-is': is, 'aria-hidden': 'true' })
      drawn?.style.setProperty('--nth', String(i))
      const words = make('div', {}, make('strong', {}, name), more === '' ? null : make('span', {}, more))
      list.append(make('li', { 'data-new': i >= this.had }, drawn, words))
    }
    this.had = all.length
    return list
  }

  /* ── Designs, to choose from ── */
  private designsKey(p: Piece): string {
    return JSON.stringify([
      p.title,
      p.picked,
      p.directions.map((d) => [d.name, d.picture64?.length, d.error, Boolean(d.busy)]),
    ])
  }
  private designs(p: Piece): void {
    const all = p.directions.map((d, i) => this.design(p, d, i))
    this.plan.replaceChildren(make('h2', {}, p.title || p.words), make('div', { class: 'live-made-designs' }, ...all))
    this.leads(all, Math.min(this.led, all.length - 1))
    this.space.sized()
  }
  /** One of them has the room, and the others give way to whichever is looked at. */
  private led = 0
  private leads(all: readonly HTMLElement[], n: number): void {
    this.led = Math.max(0, n)
    for (const [i, one] of all.entries()) one.toggleAttribute('data-leads', i === this.led)
  }
  private design(p: Piece, { name, idea, picture64, error }: Direction, n: number): HTMLElement {
    const picture = picture64 === null ? make('i', {}) : make('img', { src: jpeg(picture64), alt: '' })
    const button = make(
      'button',
      { type: 'button', disabled: picture64 === null, 'aria-pressed': String(p.picked === n) },
      make('span', { class: 'live-made-canvas' }, picture),
      make('strong', {}, name),
      make('span', { class: 'self-sub' }, error === null ? idea : 'This one couldn’t be painted.'),
    )
    const comes = () => this.leads([...(button.parentElement?.querySelectorAll('button') ?? [])], n)
    button.addEventListener('pointerenter', comes)
    button.addEventListener('focus', comes)
    button.addEventListener('click', () => this.looksAt(n))
    return button
  }
  /** One of them is looked at large; it is only built once that is said there. */
  private looked: number | null = null
  private readonly large = make('img', { class: 'live-made-large', alt: '' })
  private looksAt(n: number | null): void {
    const picture = n === null ? null : (this.piece.directions[n]?.picture64 ?? null)
    this.looked = picture === null ? null : n
    if (picture === null) this.large.remove()
    else {
      this.large.src = jpeg(picture)
      this.on.append(this.large)
    }
    this.once('foot', this.footKey(), () => this.drawsFoot())
  }

  /* ── What is there ── */
  private works(v: PieceVersion): void {
    this.shot(v)
    this.once('page', `${String(this.piece.now)} ${String(v.body?.length)} ${String(v.at)}`, () => void this.runs(v))
  }
  /** How it looked where it was tried: under what runs, and all there is of it where nothing runs. */
  private shot({ shot }: PieceVersion): void {
    if (!shot) return
    this.once('shot', String(shot.length), () => {
      this.seen.src = jpeg(shot)
      this.seen.hidden = false
      this.told()
    })
  }
  private async runs(v: PieceVersion): Promise<void> {
    const { ui } = this.board
    this.stage ??= ui.stage('computer', SIZE)
    if (!this.stage.box.isConnected) this.on.append(this.stage.box)
    this.piece.model = null
    await this.stage.show(await this.page(v, (file) => `${window.location.origin}/board/fonts/${file}`))
    this.el.toggleAttribute('data-runs', true)
  }
  /** The page as a whole, with all it needs in it but its letters, which are where `at` says. */
  private async page(v: PieceVersion, at: (file: string) => string): Promise<string> {
    const { ui, kit, look } = this.board
    const { body = '', places, cuts } = v
    const parts3d = kit.is3d(body) ? await fetch('/kit3d.js').then((r) => r.text()) : ''
    const from = window.location.origin
    return kit.frame({ look, body, fonts: ui.fonts, at, from, title: this.name, places, cuts, parts3d })
  }
  /** What works is saved as a page of its own, letters and all: it opens on any computer, without any of this. */
  override save(): void {
    if (this.piece.kind === 'proto' && this.version?.body !== undefined) void this.saves(this.version)
    else super.save()
  }
  private async saves(v: PieceVersion): Promise<void> {
    const files = new Set<string>()
    const html = await this.page(v, (file) => {
      files.add(file)
      return `letters:${file}`
    })
    const all = await Promise.all(
      [...files].map(async (file) => [file, await inlined(`/board/fonts/${file}`)] as const),
    )
    const whole = all.reduce((is, [file, data]) => is.replaceAll(`letters:${file}`, data), html)
    saveFile(`${this.name}.html`, new Blob([whole], { type: 'text/html' }))
  }
  private painted(picture: string): void {
    this.shot({ shot: picture, said: '' })
    this.el.toggleAttribute('data-runs', true)
  }
  /** The page she explains on draws itself, part by part: it is hung in here as it is. */
  private explained(): void {
    const host = this.board.tells.hostOf(this.piece)
    if (!host || host.parentElement === this.on) return
    this.on.replaceChildren(host)
    this.el.toggleAttribute('data-runs', true)
  }
  private written(p: Piece): void {
    this.once('plan', `${p.state} ${String(p.text?.length)}`, () => {
      const { papers } = this.board
      this.on.replaceChildren(p.kind === 'report' ? papers.report(p) : papers.pack(p))
      this.el.toggleAttribute('data-runs', true)
      this.space.sized()
    })
  }

  /* ── Under it ── */
  private footKey(): string {
    const { piece: p, version: v, broken } = this
    const all = [p.state, footOf(p, v, broken), broken.length, Boolean(v?.unchecked), Boolean(p.lost), this.looked]
    return JSON.stringify(all)
  }
  private drawsFoot(): void {
    const { piece: p, version: v, broken, looked } = this
    if (looked !== null) return this.drawsLooked(p, looked)
    const acts = [
      this.mends(p, v, broken),
      this.board.pieces.busy(p) ? this.press('Stop', this.hands.stops) : null,
      p.pack ? this.download(p.pack.name) : null,
    ]
    this.foot.replaceChildren(make('p', {}, footOf(p, v, broken)), ...acts.filter((one) => one !== null))
  }
  /** Where something of it is not as it should be, what can be done about it. */
  private mends(p: Piece, v: PieceVersion | null, broken: readonly string[]): HTMLElement | null {
    if (v?.unchecked) return this.press('Check it again', this.hands.again, true)
    if (p.state === 'stopped' || p.lost) return this.press('Try again', this.hands.again, true)
    return p.state === 'ready' && broken.length > 0 ? this.press('Repair it', this.hands.repairs, true) : null
  }
  private drawsLooked(p: Piece, n: number): void {
    this.foot.replaceChildren(
      make('p', {}, p.directions[n]?.idea ?? ''),
      this.press(
        'Build this one',
        () => {
          this.looksAt(null)
          this.hands.picks(p, n)
        },
        true,
      ),
      p.directions.length > 1 ? this.press('See them all', () => this.looksAt(null)) : '',
    )
  }
  private press(label: string, does: (is: Piece) => void, isFirst = false): HTMLElement {
    const button = make('button', { type: 'button', 'data-first': isFirst }, label)
    button.addEventListener('click', () => does(this.piece))
    return button
  }
  private download(name: string): HTMLElement {
    return make(
      'a',
      { 'data-first': true, href: `/board/packages/${name}.zip`, download: `${name}.zip` },
      'Download the folder',
    )
  }

  /* ── It is used, by hand and by her ── */
  private hears(is: Said): void {
    const { piece: p } = this
    const { used, done = [], model } = is
    if (used !== undefined) {
      const last = done.at(-1)
      if (last?.controls) p.model = { ...p.model, controls: last.controls, state: last.state }
      this.used.get(used)?.(done)
      this.used.delete(used)
      return
    }
    if (!model) return
    const was = p.stage
    p.model = model
    if (model.round) {
      p.stage = model.round.stage
      if (was !== p.stage) this.board.mind.rounded(p, was, p.stage)
    }
    this.board.mind.inform()
  }
  private asks(what: 'use' | 'round', is: object, most: number): Promise<Used> {
    this.uses += 1
    const id = this.uses
    return new Promise((done, fail) => {
      const late = setTimeout(() => {
        this.used.delete(id)
        fail(new Error('it does not answer'))
      }, most)
      this.used.set(id, (all) => {
        clearTimeout(late)
        done(all)
      })
      this.stage?.post({ [what]: { id, ...is } })
    })
  }
  /** Until its page is there and has said how it can be used. */
  private async ready(): Promise<void> {
    for (let i = 0; i < 100 && !this.piece.model; i += 1) await new Promise((r) => setTimeout(r, 100))
    if (!this.piece.model) throw new Error('it did not come to the front')
  }
  async operates(steps: readonly Step[]): Promise<Used> {
    await this.ready()
    return this.asks('use', { steps }, 24_000 * steps.length)
  }
  async round(what: object): Promise<Used[number]> {
    await this.ready()
    const all = await this.asks('round', what, 24_000)
    return all.at(-1) ?? { ok: false, why: 'the lesson does not answer' }
  }
  /** As it was when it was opened first. */
  async fresh(): Promise<void> {
    if (this.version?.body !== undefined) await this.runs(this.version)
  }

  /* ── Its versions are the board's ── */
  protected snapshot(): number {
    return this.piece.now
  }
  protected puts(at: number): void {
    if (this.piece.versions.length > 1) this.board.pieces.goTo(this.piece, at)
  }
  /** The one that is seen is the one she goes on from: nothing has to be made of it anew. */
  override goBack(): void {
    this.told()
  }
  protected override text(): string {
    return this.piece.text ?? [this.name, this.board.pieces.facts(this.piece)].join('\n')
  }
}
