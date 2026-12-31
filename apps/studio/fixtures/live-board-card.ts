// One piece of the board's (live-board.ts) as a sheet of the table: a page that works, painted designs, an explanation, a report. It is there from the
// first word on, as large as it will be: first what it is going to be, each part as it is known, and then the thing itself in the same place.
// What was built runs in a frame that reaches nothing of this page; how it looked where it was tried lies under it, and the page takes its colour there.
import { make, saveFile, Sheet } from '../src/next/self/things/thing.ts'
import { fits, pageIn, toMiddle } from '../src/next/self/things/framed.ts'
import { InPage, type ByWhom, type PageModel } from '../src/next/self/things/in-page.ts'
import type { Named, News, Point, Space } from '../src/next/self/types.ts'
import { Designs } from './live-board-designs.ts'
import { drawnNow } from './live-board-loads.ts'
import { copiesPicture, savesPaper, savesPicture } from './live-board-files.ts'
import { alive, Brush, on, ONE_LIGHT, shareOf, toldOn, triesAt, uncovers, writtenOn } from './live-board-hand.ts'
import { paperOf, partsOf, partsSaid } from './live-board-papers.ts'
import { Plan } from './live-board-plan.ts'
import { atOf, footOf, goalOf, kindOf, nameFor, nameOf, newsOf, pictureIn } from './live-board-says.ts'
import { tidy, type Drawn } from './live-drawing.ts'
import { Easel } from './live-easel.ts'
import { knowsScenes } from './live-scenes.ts'
import type { Board, Explained, Piece, PieceVersion, Stage, Step, Used } from './live-board-types.ts'
import './live-board.css'

const SIZE = { width: 1280, height: 800 }
const WIDE = 960
const jpeg = (picture: string): string => `data:image/jpeg;base64,${picture}`
const isDocument = ({ kind }: Piece): boolean => kind === 'report' || kind === 'package'
/** Of what was written more than once only the last is kept (live-drawing.ts); what one had set on it stays set. */
function tidies(page: Explained): void {
  const code = tidy(page.code)
  if (code === page.code) return
  page.code = code
  if (page.start) page.start = Object.fromEntries(Object.keys(page.start).map((name) => [name, page.vars[name]]))
}
/** A part of it is there, and is looked at once more before she speaks of it. */
const isLookedOver = (page: Explained | undefined): boolean =>
  [...(page?.looks.values() ?? [])].some(({ state }) => state === 'looking')
/** What can be pressed of a piece, and by whom it is done. */
export interface Hands {
  picks: (p: Piece, n: number) => void
  repairs: (p: Piece) => void
  again: (p: Piece) => void
  stops: (p: Piece) => void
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
  override news: News | null = null
  readonly piece: Piece
  private readonly board: Board
  private readonly hands: Hands
  private readonly on = make('div', { class: 'live-made-on' })
  private readonly plan = new Plan()
  private readonly designs = new Designs((n) => this.looksAt(n))
  private readonly seen = make('img', { class: 'live-made-seen', alt: '', hidden: true })
  private readonly foot = make('footer', { class: 'live-made-foot' })
  private stage: Stage | null = null
  /** What each part of it was drawn from: it is only drawn anew where that is another. */
  private readonly drawn = new Map<string, string>()
  private wasSeen = false
  /** The page as it runs, as the finished sheet has it too (next/self/things/in-page.ts). */
  private readonly inPage = new InPage({ stands: (is, _was, by) => this.stands(is, by) })

  constructor(space: Space, board: Board, piece: Piece, hands: Hands, wasSeen = false) {
    super(space, { id: `board-${piece.id}`, name: nameOf(piece), file: 'Piece.txt' }, 'live-made', WIDE)
    this.board = board
    this.piece = piece
    this.hands = hands
    this.wasSeen = wasSeen
    this.on.append(this.seen, this.plan.el)
    this.el.append(this.on, this.foot)
  }
  readonly keepsShape = true
  private get version(): PieceVersion | null {
    return this.board.pieces.shown(this.piece)
  }
  private get broken(): string[] {
    return this.piece.kind === 'proto' ? this.board.pieces.brokenIn(this.version) : []
  }

  /** How it looks now, for wherever it is only looked at. */
  get asPicture(): { src: string | null; kind: 'page' | 'prototype'; says: readonly string[] } {
    const { piece: p, version: v } = this
    // Built, and not looked at yet: it was built to look as its design does.
    const design = this.board.pieces.pieces.find(({ id }) => id === p.design?.p)?.directions[p.design?.n ?? 0]
    const is = pictureIn(p, v) ?? design?.picture64 ?? null
    return { src: is === null ? null : jpeg(is), kind: p.kind === 'proto' ? 'prototype' : 'page', says: goalOf(p, v) }
  }

  /* ── As it is now ── */
  /** It has gone on: what is another is drawn, and nothing else. */
  sees(isOpen: boolean): void {
    const { piece: p } = this
    this.isOpen = isOpen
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
    if (!this.isPainted(p)) this.planned(p)
  }
  /** What it is going to be; and where it is painted first, the designs to choose from. */
  private planned(p: Piece): void {
    this.plan.sees(p)
    if (p.directions.length === 0) return
    this.designs.sees(p, this.isOpen)
    if (this.designs.el.isConnected) return
    this.plan.el.append(this.designs.el)
    this.space.sized()
  }

  /* ── What it is going to be ── */
  /** The painting that was chosen stays where it is, and comes to life there: a drawing of it, painted as the page is written. */
  private brush: Brush | null = null
  private isPainted({ design }: Piece): boolean {
    const from = design ? this.board.pieces.pieces.find(({ id }) => id === design.p) : null
    const picture = (design && from?.directions[design.n]?.picture64) ?? null
    this.el.toggleAttribute('data-painted', picture !== null)
    if (picture === null) return false
    this.shot({ shot: picture, said: '' })
    if (!this.brush && this.board.pieces.busy(this.piece)) {
      this.brush = new Brush(jpeg(picture))
      this.on.append(this.brush.el)
    }
    return true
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
  /** It is seen as large as the finished sheet has it: on a phone by its height, and moved sideways. */
  private stageOf(stage: Stage): Stage {
    fits(stage.box, SIZE, (k) => stage.box.style.setProperty('--seen', String(k)))
    return stage
  }
  private async runs(v: PieceVersion): Promise<void> {
    const { ui } = this.board
    this.stage ??= this.stageOf(ui.stage('computer', SIZE))
    if (!this.stage.box.isConnected) this.on.append(this.stage.box)
    this.piece.model = null
    this.inPage.begins(this.stage)
    const html = await this.page(v, (file) => `${window.location.origin}/board/fonts/${file}`)
    await this.stage.show(`${html}${ONE_LIGHT}`)
    toMiddle(this.stage.box)
    // It has just come, and is seen: she uncovers it, or it was painted until now.
    if (v.fresh && this.isOpen && !this.brush) await uncovers(this.stage.box, (at) => (this.bare = at))
    await this.brush?.finishes()
    this.el.toggleAttribute('data-runs', true)
    const { brush } = this
    this.brush = null
    if (brush) setTimeout(() => brush.el.remove(), 900)
  }

  /* ── Where she is on it, and what she does there ── */
  private isOpen = false
  /** Where she is on what she uncovers. */
  private bare: Point | null = null
  draw(dt: number): void {
    const { piece: p } = this
    this.draws()
    const isWriting = p.state === 'building'
    this.plan.goes(isWriting ? shareOf(p.grown) : null)
    this.plan.draw(dt)
    if (this.brush) {
      if (isWriting) this.brush.to = Math.max(this.brush.to, shareOf(p.grown))
      this.brush.draw(dt)
    }
    if (p.directions.length > 0 && p.versions.length === 0) this.designs.sees(p, this.isOpen)
  }
  /** On the page; nothing where she isn't at it, or it is put away. */
  get herAt(): Point | null {
    if (this.bare) return on(this.on, this.bare)
    if (this.inPage.light) return on(pageIn(this.stage?.box), this.inPage.light)
    if (this.piece.kind === 'explain') return this.placeOnPages()
    return this.board.pieces.busy(this.piece) ? alive(this.placeAtWork()) : null
  }
  private easel: Easel | null = null
  private get explains(): Explained | undefined {
    return this.board.tells.inside.topics.get(this.piece.id)?.pages.at(-1)
  }
  /** What is drawn on it just now; null while nothing is. */
  get drawing(): Drawn | null {
    return this.explains?.writing === true ? drawnNow() : null
  }
  /** As it stands: how far what she draws is, and what is on it by what name. */
  private draws(): void {
    const { easel, explains: page } = this
    if (!easel || !page) return
    easel.goes(this.drawing)
    if (easel.code !== page.code) easel.code = page.code
    easel.settles(this.board.tells.inside.leading)
    if (!page.writing) tidies(page)
  }
  /** At what she draws, or uses; at what she tells of; and while she only writes, where she writes. */
  private placeOnPages(): Point | null {
    const [host, { explains: page, easel }] = [this.board.tells.hostOf(this.piece), this]
    if (!host || !this.isOpen) return null
    if (easel?.herAt) return easel.herAt
    return alive(
      toldOn(host) ?? (isLookedOver(page) ? easel?.looksOver() : null) ?? (page?.writing ? writtenOn(host) : null),
      3,
    )
  }
  canName(): readonly Named[] {
    return this.easel?.canName() ?? []
  }
  private placeAtWork(): Point | null {
    const { piece: p, brush } = this
    if (brush && p.state === 'building') return on(this.on, brush.at)
    // Before she paints, and once it can be tried, she looks at one place of it after another.
    if (brush || p.versions.length > 0) return on(this.on, triesAt())
    return p.directions.length > 0 ? this.designs.place : this.plan.place
  }
  /** The page as a whole, with all it needs in it but its letters, which are where `at` says. */
  private async page(v: PieceVersion, at: (file: string) => string): Promise<string> {
    const { ui, kit, look } = this.board
    const { body = '', places, cuts } = v
    const parts3d = kit.is3d(body) ? await fetch('/kit3d.js').then((r) => r.text()) : ''
    const from = window.location.origin
    return kit.frame({ look, body, fonts: ui.fonts, at, from, title: this.name, places, cuts, parts3d })
  }
  /** The painting one looks at: the one that was taken, or that has the room. */
  private get painting(): { name: string; picture64: string } | null {
    const { directions, picked, versions } = this.piece
    const is = versions.length > 0 ? null : directions[picked ?? this.designs.at]
    return is?.picture64 ? { name: `${this.name}, ${is.name}`, picture64: is.picture64 } : null
  }
  /** What works is saved as a page of its own, letters and all: it opens on any computer, without any of this. */
  override save(): void {
    this.file = `${nameFor(this.name)}.txt`
    const { painting } = this
    const paper = isDocument(this.piece) ? this.on.querySelector<HTMLElement>('.paper') : null
    if (this.piece.kind === 'proto' && this.version?.body !== undefined) void this.saves(this.version)
    else if (painting) savesPicture(painting.name, painting.picture64)
    else if (this.piece.pack) paper?.querySelector<HTMLElement>('.self-folder a')?.click()
    else if (paper) savesPaper(this.name, paper)
    else super.save()
  }
  override async copy(): Promise<void> {
    const { painting } = this
    await (painting ? copiesPicture(painting.picture64) : super.copy())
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
    saveFile(`${nameFor(this.name)}.html`, new Blob([whole], { type: 'text/html' }))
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
    this.easel = new Easel(host)
    knowsScenes(host)
    // What else there is of it comes, and is explained, on the page itself.
    new MutationObserver(() => this.once('foot', this.footKey(), () => this.drawsFoot())).observe(host, {
      attributeFilter: ['data-is'],
      childList: true,
      subtree: true,
    })
    this.el.toggleAttribute('data-runs', true)
  }
  /** What it says, as it is copied. */
  private says = ''
  private written(p: Piece): void {
    this.once('plan', `${p.state} ${String(p.text?.length)}`, () => {
      const { el, says } = paperOf(p, this.board.pieces.pieces)
      this.says = says
      this.on.replaceChildren(el)
      this.el.toggleAttribute('data-runs', true)
      this.space.sized()
    })
  }

  /* ── Under it ── */
  private footKey(): string {
    const { piece: p, version: v, broken } = this
    const all = [
      p.state,
      footOf(p, v, broken),
      broken.length,
      Boolean(v?.unchecked),
      Boolean(p.lost),
      this.looked,
      partsSaid(this.on),
    ]
    return JSON.stringify(all)
  }
  private drawsFoot(): void {
    const { piece: p, version: v, broken, looked } = this
    if (looked !== null) return this.drawsLooked(p, looked)
    const acts = [this.mends(p, v, broken), this.board.pieces.busy(p) ? this.press('Stop', this.hands.stops) : null]
    const parts = p.kind === 'explain' ? partsOf(this.on) : null
    this.foot.replaceChildren(
      ...(parts ? [parts] : []),
      make('p', {}, footOf(p, v, broken)),
      ...acts.filter((one) => one !== null),
    )
  }
  /** Where something of it is not as it should be, what can be done about it. */
  private mends(p: Piece, v: PieceVersion | null, broken: readonly string[]): HTMLElement | null {
    if (p.state === 'testing') return null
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

  /* ── It is used, by hand and by her ── */
  /** What the page says of itself: how it stands is the piece's as well, and the board is told of it but where it is by what she did there. */
  private stands(is: PageModel, by: ByWhom): void {
    const { piece: p } = this
    p.model = is
    if (by === 'came') return
    const was = p.stage
    if (is.round) {
      p.stage = is.round.stage
      if (was !== p.stage) this.board.mind.rounded(p, was, p.stage)
    }
    this.board.mind.inform()
  }
  operates(steps: readonly Step[]): Promise<Used> {
    return this.inPage.operates(steps)
  }
  round(what: object): Promise<Used[number]> {
    return this.inPage.round(what)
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
    const { piece: p, board } = this
    // What was explained, as it was said; what is known of it inside is written for her, and for nobody else.
    const known = this.says || board.tells.know(p)?.words
    return known || [this.name, ...goalOf(p, this.version)].join('\n')
  }
}
