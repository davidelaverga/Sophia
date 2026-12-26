// The card as it is finished: both its sides next to each other, and, where it is to go to somebody, what the mail needs besides. It is
// looked over by the person here, and leaves only as they press Send: nothing that is said sends it.
import { adds, asks, cant, hers, note, opens, rest } from '../src/next/self/acts.ts'
import { space } from '../src/next/self/made.ts'
import { now } from '../src/next/self/store.ts'
import { clock } from '../src/next/self/things/weekend-plan.ts'
import { textOf, type Letter } from '../src/next/self/things/letter.ts'
import { make, Sheet } from '../src/next/self/things/thing.ts'
import type { Space } from '../src/next/self/types.ts'
import { ask, whyOf, type Decided, type Mail, type Sent } from './live-ask.ts'
import { isMadeOf, letterNow, paragraphsOf, saysIt, waits } from './live-letter.ts'
import { besideNow, joinsBoth, keepsApart } from './live-picture.ts'
import { lines } from './live-lines.ts'
import { after, LivePlan } from './live-plan-card.ts'
import { planNow } from './live-plan.ts'
import { doing } from './self-act.ts'

const WIDTH = 860
const ADDRESS = /^[^\s@<>",;:()[\]\\]+@[^\s@<>",;:()[\]\\]+\.[a-z]{2,}$/iu
const addressesIn = (text: string): string[] => text.split(/[\s,;]+/u).filter(Boolean)

interface Field {
  row: HTMLElement
  input: HTMLInputElement
}
function field(label: string, more: Readonly<Record<string, string>> = {}): Field {
  const input = make('input', { type: 'text', autocomplete: 'off', spellcheck: 'false', ...more })
  return { row: make('label', { class: 'live-field' }, make('span', {}, label), input), input }
}

class Finished extends Sheet<null> {
  private readonly picture = make('canvas', { role: 'img' })
  private readonly words = make('div', { class: 'live-words' })
  private readonly to = field('To', { inputmode: 'email', placeholder: 'name@example.com' })
  private readonly subject = field('Subject')
  private readonly sender = field('From')
  private readonly replies = field('Replies go to', { inputmode: 'email', placeholder: 'your own address' })
  private readonly names = make('div', { class: 'live-names' })
  private readonly send = make('button', { type: 'button', class: 'live-send' }, 'Send')
  private readonly said = make('p', { class: 'live-said', role: 'status' })
  private readonly mail = make('form', { class: 'live-mail', hidden: true, 'aria-label': 'The mail' })
  /** Names the person has looked at: they aren't asked for again. */
  private readonly known = new Set<string>()
  private readonly without = make('div', { class: 'live-name', hidden: true })
  /** Where there are both, either can stay here. */
  private readonly along = make('div', {
    class: 'live-along',
    role: 'group',
    'aria-label': 'What goes along',
    hidden: true,
  })
  private readonly days = make('div', { class: 'live-days', hidden: true })
  private plan: LivePlan | null = null
  private planSeen: unknown = null
  private chosen = { letter: true, plan: false }
  private letter: Letter | null = null
  private beside: object | null = null
  private seen: object | null = null
  private sends = true
  private isBusy = false
  /** What went out already, and what was said of it: the same isn't sent once more. */
  private gone: { mail: string; said: string } | null = null

  constructor(on: Space) {
    super(on, { id: 'finished', name: 'The finished card', file: 'The finished card.txt' }, 'live-finished', WIDTH)
    const [to, subject, name, replies] = [this.to, this.subject, this.sender, this.replies].map(({ row }) => row)
    const [puts, leaves] = ['Put it on', 'Send without it'].map((label) => make('button', { type: 'button' }, label))
    puts?.addEventListener('click', () => joinsBoth(readiesMail))
    leaves?.addEventListener('click', () => {
      keepsApart()
      note('It goes without the picture: you said so')
      this.fills()
    })
    this.without.append(make('span', {}, 'Your picture is not on the card.'), puts ?? '', leaves ?? '')
    this.mail.append(
      this.along,
      this.without,
      this.names,
      ...[to, subject, name, replies].filter((row) => row !== undefined),
      make('div', { class: 'live-goes' }, this.said, this.send),
    )
    this.send.addEventListener('click', () => void this.goes())
    this.mail.addEventListener('submit', (e) => e.preventDefault())
    this.mail.addEventListener('input', () => this.looks())
    this.el.append(
      make(
        'div',
        { class: 'self-in live-both' },
        make('div', { class: 'live-sides' }, this.picture, this.words),
        this.days,
      ),
      this.mail,
    )
    this.keep('sophia', 'As it is finished')
  }

  /** What it is made of: what is changed there is seen here. */
  of(letter: Letter | null, plan: LivePlan | null, goes: { letter: boolean; plan: boolean }): void {
    const isOther = letter && this.letter ? letter !== this.letter : !letter && plan !== this.plan
    if ((this.letter || this.plan) && isOther) {
      // Another letter goes to somebody else, and is called something else.
      for (const { input } of [this.to, this.subject]) input.value = ''
      this.names.replaceChildren()
      this.mail.hidden = true
    }
    this.letter = letter
    this.plan = plan
    this.chosen = goes
    if (letter) isMadeOf(this.id, letter)
    this.fills()
  }
  get going(): { letter: boolean; plan: boolean } {
    return this.chosen
  }
  private toggles(): void {
    this.along.hidden = !this.letter || !this.plan
    const one = (label: string, what: 'letter' | 'plan') => {
      const button = make('button', { type: 'button', 'aria-pressed': String(this.chosen[what]) }, label)
      button.addEventListener('click', () => {
        this.chosen = { ...this.chosen, [what]: !this.chosen[what] }
        note(`${label} ${this.chosen[what] ? 'goes along' : 'stays here'}`)
        this.fills()
      })
      return button
    }
    this.along.replaceChildren(
      make('span', {}, 'What goes along:'),
      one(this.letter?.picture ? 'The card' : 'The letter', 'letter'),
      one(this.plan?.name ?? 'The plan', 'plan'),
    )
  }
  /** The days as the mail has them. */
  private fillsDays(): void {
    const { plan } = this
    this.days.hidden = !plan || !this.chosen.plan
    if (!plan) return
    const { days, blocks } = plan.given
    this.days.replaceChildren(
      make('h3', {}, plan.name),
      ...days.map(({ name }, i) =>
        make(
          'div',
          {},
          make('h4', {}, name),
          ...blocks
            .filter((b) => b.day === i && b.kind !== 'free')
            .map((b) =>
              make(
                'p',
                {},
                make(
                  'span',
                  {},
                  b.allDay ? 'all day' : `${clock(b.from)}${b.state === 'simulated' ? ', simulated' : ''}${after(b)}`,
                ),
                b.name,
              ),
            ),
        ),
      ),
    )
  }
  get hasPicture(): boolean {
    return !this.picture.hidden
  }
  /** A picture is there, and would not go along. */
  get leavesOut(): boolean {
    return this.beside !== null
  }
  draw(): void {
    const version = this.letter?.versions[this.letter.at]
    if (this.plan?.versions[this.plan.at] !== this.planSeen) this.fills()
    if ((version && version !== this.seen) || besideNow(this.chosen.letter ? this.letter : null) !== this.beside)
      this.fills()
  }
  private fills(): void {
    const letter = this.chosen.letter ? this.letter : null
    const picture = letter?.picture?.picture ?? null
    this.seen = this.letter?.versions[this.letter.at] ?? null
    this.planSeen = this.plan?.versions[this.plan.at]
    this.toggles()
    this.fillsDays()
    this.picture.hidden = picture === null
    this.beside = besideNow(letter)
    this.without.hidden = this.beside === null
    this.el.toggleAttribute('data-one', picture === null)
    if (picture) {
      ;[this.picture.width, this.picture.height] = [picture.width, picture.height]
      this.picture.getContext('2d')?.drawImage(picture, 0, 0)
      this.picture.setAttribute('aria-label', picture.getAttribute('aria-label') ?? '')
    }
    this.words.replaceChildren(...this.paragraphs().map((text) => make('p', {}, text)))
    this.looks()
    this.space.sized()
  }
  private paragraphs(): string[] {
    return this.chosen.letter ? paragraphsOf(this.letter).map(({ parts }) => textOf(parts)) : []
  }
  private get goingPlan(): LivePlan | null {
    return this.chosen.plan ? this.plan : null
  }
  /** What goes, in the person's words. */
  get what(): string {
    const all = [
      this.hasPicture && 'the picture',
      this.paragraphs().length > 0 && 'the letter',
      this.goingPlan && 'the plan with a calendar file',
    ]
    return all.filter(Boolean).join(' and ')
  }

  /* ── What the mail needs ── */
  get asked(): { subject: string } {
    return { subject: this.subject.input.value.trim() }
  }
  get isMail(): boolean {
    return !this.mail.hidden
  }
  opensMail(): void {
    this.mail.hidden = false
    this.looks()
    this.space.sized()
  }
  /** What she took from the talk; an address that is there stays. */
  takes({ subject, name, to, heard, sends }: Mail): void {
    this.sends = sends
    if (subject !== '') this.subject.input.value = subject
    if (this.sender.input.value === '') this.sender.input.value = name
    this.to.input.value = [...new Set([...addressesIn(this.to.input.value), ...to])].join(', ')
    this.names.replaceChildren(...heard.filter((one) => !this.known.has(one)).map((one) => this.asksOf(one)))
    this.looks()
    this.space.sized()
  }
  /** What was said of it, if it went out as it is now. */
  get out(): string | null {
    return this.gone?.mail === this.whole() ? this.gone.said : null
  }
  get unsure(): string[] {
    return [...this.names.querySelectorAll<HTMLInputElement>('input')].map((one) => one.defaultValue)
  }
  get needsAddress(): boolean {
    const all = addressesIn(this.to.input.value)
    return all.length === 0 || !all.every((one) => ADDRESS.test(one))
  }
  /** What is still missing before it can go, in the person's words; null where nothing is. */
  get missing(): string | null {
    if (this.what === '') return 'Choose what goes along.'
    const all = addressesIn(this.to.input.value)
    if (all.length === 0) return 'Who does it go to?'
    const wrong = all.find((one) => !ADDRESS.test(one))
    if (wrong !== undefined) return `“${wrong}” isn’t a whole address.`
    const replies = this.replies.input.value.trim()
    if (replies !== '' && !ADDRESS.test(replies)) return `“${replies}” isn’t a whole address.`
    return this.leavesOut ? 'First say whether the picture goes along.' : null
  }
  /** A name that was only heard: right as it is, or written as it should be, all through the letter. */
  private asksOf(name: string): HTMLElement {
    const input = make('input', {
      type: 'text',
      value: name,
      'aria-label': `How “${name}” is spelled`,
      spellcheck: 'false',
    })
    const right = make('button', { type: 'button' }, 'That’s right')
    const row = make('div', { class: 'live-name' }, make('span', {}, 'I only heard this name:'), input, right)
    const done = () => {
      const is = input.value.trim() || name
      this.known.add(is)
      row.remove()
      if (is !== name) this.spells(name, is)
      this.looks()
      this.space.sized()
    }
    input.addEventListener(
      'input',
      () => (right.textContent = input.value.trim() === name ? 'That’s right' : 'Change it'),
    )
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') done()
    })
    right.addEventListener('click', done)
    return row
  }
  private spells(was: string, is: string): void {
    const { letter } = this
    if (!letter) return
    for (const { id, parts } of paragraphsOf(letter)) {
      const whole = textOf(parts)
      if (!whole.includes(was)) continue
      // It may stand across what they said and what they didn't.
      const some = parts.some(({ t }) => t.includes(was)) ? parts : [{ t: whole }]
      letter.replace(
        id,
        some.map((part) => ({ ...part, t: part.t.replaceAll(was, () => is) })),
      )
    }
    letter.keep('you', `“${is}”, and not “${was}”`)
    letter.show(letter.versions.length - 1)
    letter.open(false)
    note(`You put a name right: “${is}”`)
  }

  private looks(): void {
    const { missing, gone } = this
    const isGone = gone !== null && gone.mail === this.whole()
    this.send.disabled = missing !== null || this.isBusy || isGone
    this.send.textContent = this.sends ? 'Send' : 'Make the mail'
    if (isGone) return this.says(gone.said, 'ok')
    this.says(
      missing ??
        (this.sends
          ? `What goes: ${this.what}. Nobody sees who else gets it.`
          : 'No mail service is connected: the mail is only made as a file, and nothing is sent.'),
    )
  }
  private whole(): string {
    const fields = [this.to, this.subject, this.sender, this.replies].map(({ input }) => input.value.trim())
    return JSON.stringify([
      fields,
      this.paragraphs(),
      this.hasPicture && this.picture.getAttribute('aria-label'),
      this.goingPlan?.inWords,
    ])
  }
  private isOut(said: string): void {
    this.gone = { mail: this.whole(), said }
    this.looks()
  }
  private says(what: string, how = ''): void {
    this.said.textContent = what
    this.said.dataset['how'] = how
  }

  /* ── It goes ── */
  private async goes(): Promise<void> {
    if (this.missing !== null || this.isBusy) return
    this.isBusy = true
    this.send.disabled = true
    this.says(this.sends ? 'Sending…' : 'Making it…')
    try {
      const is = await ask('send', {
        to: addressesIn(this.to.input.value),
        subject: this.subject.input.value.trim(),
        name: this.sender.input.value.trim(),
        replyTo: this.replies.input.value.trim(),
        paragraphs: this.paragraphs(),
        plan: this.goingPlan?.calendar ?? null,
        picture: this.picture.hidden ? null : await jpeg(this.picture),
        says: this.picture.getAttribute('aria-label') ?? '',
      })
      this.isBusy = false
      this.went(is)
    } catch (e) {
      this.isBusy = false
      this.send.disabled = false
      const why = whyOf(e)
      this.says(`It didn’t go: ${why}`, 'no')
      note(`The mail didn’t go: ${why}`, 'no')
      saysIt(`The mail could not be sent. The reason: ${why} Say so plainly in one sentence.`, '')
    }
    this.space.sized()
  }
  private went({ sent, failed, file }: Sent): void {
    if (file !== null) {
      this.isOut(`Nothing was sent. The finished mail is a file: ${file}`)
      note('Made the mail as a file. Nothing was sent')
      return saysIt(
        'No mail service is connected here, so nothing was sent: the finished mail was made as a file, and the page says where. Say that in one sentence.',
        'Nothing was sent: no mail service is connected here. The finished mail is a file, and you see beside it where.',
      )
    }
    const many = `${String(sent)} ${sent === 1 ? 'person' : 'people'}`
    const [first] = failed
    if (first) {
      // Those who have it don't get it again.
      this.to.input.value = failed.map(({ address }) => address).join(', ')
      this.send.disabled = false
      this.says(`${sent > 0 ? `Sent to ${many}. ` : ''}Not sent to those above: ${first.why}`, 'no')
      note(`The mail didn’t go to ${String(failed.length)} of ${String(sent + failed.length)}: ${first.why}`, 'no')
      return saysIt(
        `The mail went to ${many}, and not to ${String(failed.length)}. The reason: ${first.why} Say both plainly.`,
        '',
      )
    }
    this.isOut(`Sent to ${many}.`)
    note(`You sent it to ${many}`)
    saysIt(`The mail is on its way to ${many}. Say so in a few warm words.`, `It’s on its way to ${many}.`)
  }

  /* ── As any of the things ── */
  protected snapshot(): null {
    return null
  }
  protected puts(): void {
    this.fills()
  }
  protected override text(): string {
    return [...this.paragraphs(), this.goingPlan?.inWords].filter(Boolean).join('\n\n')
  }
  override get how(): string | null {
    return this.mail.hidden ? 'What you change is changed here too.' : 'It goes only when you press Send.'
  }
  /** As one sheet, where it has two sides. */
  override save(): void {
    if (this.letter) this.letter.save()
  }
}
function jpeg(canvas: HTMLCanvasElement): Promise<string> {
  return new Promise((ok, no) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) return no(new Error('The picture could not be read'))
        const reader = new FileReader()
        reader.addEventListener('load', () =>
          ok(typeof reader.result === 'string' ? reader.result.replace(/^data:[^,]*,/u, '') : ''),
        )
        reader.addEventListener('error', () => no(new Error('The picture could not be read')))
        reader.readAsDataURL(blob)
      },
      'image/jpeg',
      0.9,
    )
  })
}

/** The one there is, or a new one; open before them. */
function finished(goes: { letter: boolean; plan: boolean }): Finished {
  const there = now().things.find((one) => one instanceof Finished)
  const is = there ?? new Finished(space)
  const letter = letterNow()
  is.of(letter && letter.versions.length > 0 ? letter : null, planNow(), goes)
  if (!there) adds(is)
  opens(is.id)
  return is
}
/** Which of it they mean to send: what they named, or else what they have been at. */
function goingBy(about: Decided['about']): { letter: boolean; plan: boolean } {
  const [hasLetter, hasPlan] = [(letterNow()?.versions.length ?? 0) > 0, planNow() !== null]
  const open = now().things.find((one) => one.id === now().open)
  if (!hasLetter || !hasPlan) return { letter: hasLetter, plan: hasPlan }
  if (about === 'all') return { letter: true, plan: true }
  if (about === 'letter' || about === 'picture') return { letter: true, plan: false }
  if (about === 'plan') return { letter: false, plan: true }
  if (open instanceof Finished) return open.going
  return open instanceof LivePlan ? { letter: false, plan: true } : { letter: true, plan: false }
}
/** They look at the mail just now. */
export function isMailOpen(): boolean {
  const is = now().things.find((one) => one.id === now().open)
  return is instanceof Finished && is.isMail
}
export function showsBoth(): void {
  const letter = letterNow()
  if (!letter || letter.versions.length === 0) return cant('There’s nothing to show yet', 'It takes a letter first.')
  const is = finished({ letter: true, plan: false })
  const { two } = letter
  if (is.leavesOut) {
    asks([
      { label: 'Yes, put it on', run: () => joinsBoth(showsBoth) },
      { label: 'Keep them apart', quiet: true, run: leavesApart },
    ])
    return saysIt(
      'Only the letter is before them as it is finished: the picture that is there was not put on it yet. Say so in one short sentence, and ask whether it should go on.',
      'This is only the letter: the picture isn’t on it yet. Shall I put it on?',
    )
  }
  rest()
  saysIt(
    two
      ? 'Both sides of the card are next to each other before them now: the picture and the letter. Say so in one short sentence.'
      : 'The letter is before them as it is finished; there is no picture on it. Say so in one short sentence.',
    two ? 'Here are both sides, next to each other.' : 'Here it is as it’s finished. There’s no picture on it.',
  )
}
function leavesApart(): void {
  keepsApart()
  rest()
}
/** All the mail needs is put before them; whether it goes is for their hand alone. */
export function readiesMail(about: Decided['about'] = null): void {
  const goes = goingBy(about)
  if (!goes.letter && !goes.plan) return cant('There’s nothing to send yet', 'It takes a letter or a plan first.')
  const is = finished(goes)
  is.opensMail()
  doing(async (a) => {
    hers('think', 'is getting it ready to send')
    try {
      const asked = {
        lines: lines(),
        letter: goes.letter ? paragraphsOf(letterNow()) : [],
        plan: goes.plan ? (planNow()?.inWords ?? '') : '',
        now: is.asked,
      }
      const mail = await waits(a, (signal) => ask('mail', asked, signal))
      is.takes(mail)
      note('Got the mail ready. It goes only when you press Send')
      rest()
      asksFor(is, mail)
    } catch (e) {
      if (a.over) throw e
      const why = whyOf(e)
      note(`Couldn’t fill in the mail: ${why}`, 'no')
      rest()
      saysIt(
        `The card is open before them with the fields of the mail, but you could not fill them in: ${why} Say so in one sentence, and that they can type in them.`,
        `I couldn’t fill in the mail: ${why} You can type in it yourself.`,
      )
    }
  })
}
function asksFor(is: Finished, { sends }: Mail): void {
  if (is.out !== null)
    return saysIt(
      `That mail is out already, just as it stands before them: ${sends ? is.out : 'it was made as a file, and nothing was sent.'} Say so in one short sentence. It doesn’t go a second time.`,
      is.out,
    )
  const open = openIn(is)
  const goes = sends
    ? ['It goes only when they press Send; you can’t send it yourself.', 'It goes only when you press Send.']
    : [
        'No mail service is connected here: it can only be made as a file, and nothing is sent.',
        'No mail service is connected here, so I can only make it as a file.',
      ]
  const what = `What goes is ${is.what}, and nothing else.${is.hasPicture ? '' : ' There is NO picture in it: never say that there is one.'}`
  const still = open.map(([aloud]) => aloud).join(', and ')
  saysIt(
    `The mail is before them to look over, with the subject and who it goes to. ${what} ${goes[0] ?? ''} ${still === '' ? 'Nothing is missing.' : `Still open: ${still}.`} Say this in at most two short sentences. Read out no address.`,
    ['It’s before you to look over.', ...open.map(([, written]) => written), goes[1]].join(' '),
  )
}
/** What has to be settled first: as she says it aloud, and as she writes it. */
function openIn(is: Finished): (readonly [string, string])[] {
  const names = is.unsure.map((one) => `“${one}”`).join(', ')
  const all: (readonly [string, string])[] = []
  if (is.leavesOut)
    all.push([
      'whether the picture that is there goes on the card as well; they press “Put it on” or “Send without it”, or tell you',
      'The picture isn’t on the card: shall I put it on?',
    ])
  if (is.needsAddress)
    all.push(['the address of whoever gets it, which they type beside it', 'Type in who it goes to.'])
  if (names !== '')
    all.push([
      `whether these names are spelled right, as you only heard them: ${names}`,
      `I only heard ${names}: is it spelled like that?`,
    ])
  return all
}
