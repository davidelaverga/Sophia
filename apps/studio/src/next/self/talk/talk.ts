// A talk by voice with Sophia in which nothing is made (docs/plans/talking-alone.md): it is told to the page here, whoever is behind the port (port.ts). What
// is asked for in writing the page goes on doing by itself, and what is asked for aloud is done by the same means.
import { goesWithAccount } from '../../../app/own-things.ts'
import { fixes, hers, note, rest, says } from '../acts.ts'
import type { Director } from '../director.ts'
import { follows, now, set, type Act, type Mode } from '../store.ts'
import { endsOf } from './line-ends.ts'
import { Lines } from './lines.ts'
import { NoTalk, type Hears, type Line, type Opens, type Over } from './port.ts'
import { CANNOT, LABEL, leftSays, OVER, type Told, type Way } from './told.ts'

/** What was asked for is done by the page: what came of it, once it is known; or null where it is hers to answer. */
export type Does = (text: string) => Promise<string | null> | null

/** So long with nothing heard, and it may be the microphone. */
const SILENT = 14_000
const HERSELF = 'Sophia'
const MUTED = 'You’re muted.'
/** Something is wrong, or waits for the person: whoever speaks meanwhile, that is what is said. */
const FIRST: ReadonlySet<Mode> = new Set<Mode>(['stuck', 'offline', 'yours'])
const toField = (): void => document.querySelector<HTMLElement>('#c-input, .ht [data-typing-sink]')?.focus()
const box = () => document.querySelector<HTMLElement>('.self-fix')
const wordsOf = (key: string): string =>
  now()
    .live.find((one) => one.key === key)
    ?.words.join(' ') ?? ''

class Talk {
  private readonly opens: Opens
  private readonly does: Does
  private readonly lines = new Lines()
  /** Which talk it is: what comes of one that is over is let go. */
  private nth = 0
  private line: Line | null = null
  private isOn = false
  private isJoined = false
  private speaks = false
  /** The person speaks while she does: if she stops at that, what she had still to say wasn't said. */
  private both = false
  /** The page is at what was asked for: it says itself how that goes. */
  private acts = false
  private minutes: number | null = null
  private silence: ReturnType<typeof setTimeout> | undefined
  private listens: AbortController | null = null

  constructor(opens: Opens, does: Does) {
    this.opens = opens
    this.does = does
    // Emptied, or with somebody else here, nothing of it goes on: nobody would see that they are heard.
    let had = false
    follows(() => {
      const { live, talks } = now()
      const isEmptied = had && live.length === 0
      had = live.length > 0
      if (isEmptied || (this.isOn && !talks)) this.vanishes()
    })
    goesWithAccount(() => this.vanishes())
  }

  /* ── Begun, and over ── */
  async begins(): Promise<void> {
    if (this.isOn) return
    const mine = (this.nth += 1)
    Object.assign(this, { isOn: true, isJoined: false, speaks: false, both: false, acts: false, minutes: null })
    set({ talks: true, muted: false, deaf: null })
    hers('check', 'is on her way')
    this.watches()
    try {
      const line = await this.opens(this.hears(mine))
      if (mine !== this.nth) return line.ends()
      this.line = line
      if (now().muted) line.mutes(true)
    } catch (e) {
      if (mine !== this.nth) return
      const is = e instanceof NoTalk ? e.is : 'unavailable'
      this.lets()
      set({ talks: false, muted: false, deaf: null })
      note('The talk did not begin', 'no')
      this.tells(CANNOT[is], 'Try again')
    }
  }
  /** Nothing more is heard of it, on either side. */
  private lets(): void {
    this.nth += 1
    this.isOn = false
    clearTimeout(this.silence)
    this.listens?.abort()
    const { line } = this
    this.line = null
    line?.ends()
  }
  private vanishes(): void {
    if (this.isOn) this.lets()
    this.lines.empties()
  }
  hangsUp(): void {
    if (!this.isOn) return
    this.lets()
    this.closes()
    note('You ended the talk. The sound was not kept')
    if (now().choices.length === 0) rest()
  }
  private isOver(why: Over): void {
    this.lets()
    this.closes()
    const told = OVER[why]
    if (!told) return rest()
    note(why === 'silence' ? 'Sophia stopped listening' : 'The talk broke off', why === 'silence' ? 'ok' : 'no')
    this.tells(told, 'Talk again')
  }
  private closes(): void {
    this.lines.ended()
    set({ talks: false, muted: false, deaf: null, fixing: null })
  }
  private tells({ is, says: does, more, ways }: Told, again: string): void {
    const WAY: Readonly<Record<Way, Act>> = {
      again: { label: again, run: () => void this.begins() },
      write: { label: LABEL.write, quiet: true, run: this.writesInstead },
    }
    hers(is, does, { ...more, acts: ways.map((way) => WAY[way]) })
  }
  private readonly writesInstead = (): void => {
    this.hangsUp()
    rest()
    toField()
  }

  /* ── What is heard ── */
  private hears(mine: number): Hears {
    const nth = this.lines.begins()
    /** Only while it is the one that is on. */
    const ifOn =
      <A extends readonly unknown[]>(does: (...given: A) => void) =>
      (...given: A): void => {
        if (mine === this.nth) does(...given)
      }
    return {
      joined: ifOn(() => this.joins()),
      words: ifOn((who, delta, from, to) => {
        if (who === 'you') {
          clearTimeout(this.silence)
          this.both ||= this.speaks
        }
        this.lines.hears(who, delta, from, to)
        if (who === 'you' && now().her?.is === 'think') this.seems()
      }),
      // What was said to the end is written down after it, and that is still of this page.
      kept: (turn) => this.lines.kept(turn, nth),
      asked: ifOn((id) => void this.isAsked(id, mine)),
      sounds: ifOn((on) => {
        this.speaks = on
        if (on) this.lines.sounds()
        else if (this.both) this.isCut(this.lines.cutsOff().last)
        this.seems()
      }),
      weak: ifOn((on) => this.weakens(on)),
      unplugged: ifOn(() => this.unplugs()),
      left: ifOn((minutes) => {
        this.minutes = minutes
        this.seems()
      }),
      over: ifOn((why) => this.isOver(why)),
    }
  }
  private joins(): void {
    this.isJoined = true
    note('You began to talk')
    if (now().her?.is === 'check') rest()
    this.seems()
    this.silence = setTimeout(() => {
      if (this.speaks || this.lines.hasHeard || now().muted) return
      hers('listen', 'hasn’t heard anything yet', {
        short: 'Take your time.',
        why: 'If you did speak, it may be another microphone, or this one may be too low.',
        acts: [{ label: LABEL.write, quiet: true, run: this.writesInstead }],
      })
    }, SILENT)
  }
  /** By her name: how it goes, where nothing else is said there. */
  private seems(): void {
    const { her, choices, muted, fixing } = now()
    if (!this.isOn || !this.isJoined || this.acts || fixing !== null) return
    const cutIn: Act = { label: 'Cut in', quiet: true, run: () => this.cutsIn() }
    if (her && FIRST.has(her.is)) {
      const acts = her.acts.filter(({ label }) => label !== cutIn.label)
      return set({ her: { ...her, acts: this.speaks ? [...acts, cutIn] : acts } })
    }
    if (this.speaks) return hers('speak', 'is speaking', { acts: [cutIn] })
    if (muted) return hers('rest', 'Sophia can’t hear you', { name: MUTED })
    if (choices.length > 0) return hers('wait', 'is listening for your answer')
    hers('listen', 'is listening', { short: leftSays(this.minutes) })
  }
  /** It is done here if it can be, by what the person would press themselves; and she says what came of it. */
  private async isAsked(id: string, mine: number): Promise<void> {
    const what = await this.tries(endsOf(this.lines.lastOf('you')))
    if (mine !== this.nth) return
    this.line?.did(id, what)
    // What the page did says itself how that went; else she is about to answer.
    if (what === null && !this.speaks) hers('think', 'is thinking')
    else if (now().her?.is === 'think') this.seems()
  }
  private async tries(all: readonly string[]): Promise<string | null> {
    let doing: Promise<string | null> | null = null
    for (const text of all) doing ??= this.does(text)
    if (!doing) return null
    this.acts = true
    try {
      return await doing
    } catch {
      return null
    } finally {
      this.acts = false
    }
  }

  /* ── The connection, and the microphone ── */
  private weakens(on: boolean): void {
    if (on) {
      note('The connection was weak for a moment', 'no')
      return hers('offline', 'Sophia may not hear you just now', { name: 'The connection is weak.', near: 'weak' })
    }
    this.isBack()
  }
  private isBack(): void {
    if (now().her?.is !== 'offline') return
    rest()
    this.seems()
  }
  private unplugs(): void {
    note('Your microphone was disconnected', 'no')
    set({ deaf: 'gone' })
    hers('yours', '', {
      name: 'Your microphone is disconnected',
      short: 'She has what you said so far.',
      acts: [
        { label: LABEL.again, run: () => void this.hearsAgain(true) },
        { label: LABEL.write, quiet: true, run: this.writesInstead },
      ],
    })
  }
  private async hearsAgain(isPressed: boolean): Promise<void> {
    const [mine, { line }] = [this.nth, this]
    if (!line || now().deaf !== 'gone') return
    try {
      await line.micAgain()
      if (mine !== this.nth) return
      line.mutes(now().muted)
      set({ deaf: null })
      note('The microphone works again')
      rest()
      this.seems()
    } catch (e) {
      // It is still gone, and that is said already.
      if (mine === this.nth && isPressed && e instanceof NoTalk && e.is === 'blocked') {
        this.lets()
        this.closes()
        this.tells(CANNOT.blocked, 'Try again')
      }
    }
  }
  /** What the page itself knows of, while a talk is on. */
  private watches(): void {
    this.listens = new AbortController()
    const { signal } = this.listens
    window.addEventListener('pagehide', () => this.lets(), { signal })
    window.addEventListener(
      'offline',
      () => {
        note('The connection dropped', 'no')
        hers('offline', 'Sophia goes on when you’re back', { name: 'You’re offline.' })
      },
      { signal },
    )
    window.addEventListener('online', () => this.isBack(), { signal })
    // Plugged in again nothing has to be pressed.
    navigator.mediaDevices.addEventListener('devicechange', () => void this.hearsAgain(false), { signal })
  }

  /* ── What the person does ── */
  mutes(on: boolean): void {
    this.line?.mutes(on)
    set({ muted: on })
    note(on ? 'You muted your microphone' : 'You unmuted your microphone')
    const { her } = now()
    if (her?.name === MUTED || her?.name === HERSELF) this.seems()
  }
  cutsIn(): void {
    if (!this.line || !this.speaks) return
    const { last, at } = this.lines.cutsOff()
    this.line.cuts(at)
    this.speaks = false
    this.isCut(last)
    this.seems()
  }
  private isCut(last: string): void {
    this.both = false
    note(last ? `You cut in after “${last}”` : 'You cut in', 'stop')
  }
  /** It isn't what one said: it is put right where it is, and she hears nothing meanwhile. */
  wrong(key: string, word: number | null): void {
    if (!this.line || now().fixing !== null || wordsOf(key) === '') return
    this.cutsIn()
    this.lines.closes(key)
    set({ deaf: 'waits' })
    this.line.mutes(true)
    const was = wordsOf(key)
    const cancel = () => {
      const el = box()
      if (el) el.textContent = was
      el?.blur()
    }
    hers('wait', 'is waiting', {
      acts: [
        { label: 'Done', run: () => box()?.blur() },
        { label: 'Cancel', quiet: true, run: cancel },
      ],
    })
    fixes(key, word)
  }
  corrected(key: string): void {
    const { line } = this
    set({ deaf: null })
    if (!line) return
    line.mutes(now().muted)
    const said = this.lines.said.find((one) => one.key === key)
    const text = wordsOf(key)
    if (said && text !== said.text) {
      line.puts({ from: this.lines.whenOf(said), text, isLast: key === this.lines.lastHeard() })
      said.text = text
    }
    rest()
    this.seems()
  }
  /** Said to her in writing in the middle of a talk: she has it there, and it isn't sent as a message besides. */
  writes(text: string): boolean {
    const [mine, { line }] = [this.nth, this]
    if (!line) return false
    this.lines.adds('you', says('you', text, null, true), text)
    void this.tries([text]).then((what) => {
      if (mine !== this.nth) return
      line.wrote(text, what)
      if (what === null && !this.speaks) hers('think', 'is thinking')
      else if (now().her?.is === 'think') this.seems()
    })
    return true
  }
  readonly loud = (): number => this.line?.loud() ?? 0
}

const nothing = () => undefined
/** The talk, for the page (director.ts), over whoever answers behind the port. Nothing is made in it, so of that there is nothing to do. */
export function talksBy(opens: Opens, does: Does = () => null): Director {
  const talk = new Talk(opens, does)
  return {
    onlyTalks: true,
    begins: nothing,
    talks: () => void talk.begins(),
    ends: () => talk.hangsUp(),
    mutes: (on) => talk.mutes(on),
    cutsIn: () => talk.cutsIn(),
    wrong: (key, word) => talk.wrong(key, word),
    corrected: (key) => talk.corrected(key),
    writes: (text) => talk.writes(text),
    loud: talk.loud,
    hints: () => [],
    changes: nothing,
    dressed: nothing,
    goesOn: nothing,
    throws: nothing,
    joins: nothing,
    from: () => null,
  }
}
