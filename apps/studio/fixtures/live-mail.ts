// The card as it is finished: both its sides next to each other, and, where it is to go to somebody, what the mail needs besides. It is
// looked over by the person here, and leaves only as they press Send: nothing that is said sends it.
import { adds, cant, hers, note, opens, rest } from '../src/next/self/acts.ts'
import { space } from '../src/next/self/made.ts'
import { now } from '../src/next/self/store.ts'
import { textOf, type Letter } from '../src/next/self/things/letter.ts'
import { make, Sheet } from '../src/next/self/things/thing.ts'
import type { Space } from '../src/next/self/types.ts'
import { ask, whyOf, type Mail, type Sent } from './live-ask.ts'
import { letterNow, paragraphsOf, saysIt, waits } from './live-letter.ts'
import { lines } from './live-lines.ts'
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
  private seen: object | null = null
  private sends = true
  private isBusy = false
  /** What went out already, and what was said of it: the same isn't sent once more. */
  private gone: { mail: string; said: string } | null = null

  constructor(on: Space) {
    super(on, { id: 'finished', name: 'The finished card', file: 'The finished card.txt' }, 'live-finished', WIDTH)
    const [to, subject, name, replies] = [this.to, this.subject, this.sender, this.replies].map(({ row }) => row)
    this.mail.append(
      this.names,
      ...[to, subject, name, replies].filter((row) => row !== undefined),
      make('div', { class: 'live-goes' }, this.said, this.send),
    )
    this.send.addEventListener('click', () => void this.goes())
    this.mail.addEventListener('submit', (e) => e.preventDefault())
    this.mail.addEventListener('input', () => this.looks())
    this.el.append(
      make('div', { class: 'self-in live-both' }, make('div', { class: 'live-sides' }, this.picture, this.words)),
      this.mail,
    )
    this.fills()
    this.keep('sophia', 'Put both sides next to each other')
  }

  /** The letter is what it is made of: what is changed there is seen here. */
  private get letter(): Letter | null {
    return letterNow()
  }
  draw(): void {
    const version = this.letter?.versions[this.letter.at]
    if (version && version !== this.seen) this.fills()
  }
  private fills(): void {
    const { letter } = this
    const picture = letter?.picture?.picture ?? null
    this.seen = letter?.versions[letter.at] ?? null
    this.picture.hidden = picture === null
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
    return paragraphsOf(this.letter).map(({ parts }) => textOf(parts))
  }

  /* ── What the mail needs ── */
  get asked(): { subject: string } {
    return { subject: this.subject.input.value.trim() }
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
  get unsure(): string[] {
    return [...this.names.querySelectorAll<HTMLInputElement>('input')].map((one) => one.defaultValue)
  }
  /** What is still missing before it can go, in the person's words; null where nothing is. */
  get missing(): string | null {
    const all = addressesIn(this.to.input.value)
    if (all.length === 0) return 'Who does it go to?'
    const wrong = all.find((one) => !ADDRESS.test(one))
    if (wrong !== undefined) return `“${wrong}” isn’t a whole address.`
    const replies = this.replies.input.value.trim()
    return replies !== '' && !ADDRESS.test(replies) ? `“${replies}” isn’t a whole address.` : null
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
          ? 'Nobody sees who else gets it.'
          : 'No mail service is connected: the mail is only made as a file, and nothing is sent.'),
    )
  }
  private whole(): string {
    const fields = [this.to, this.subject, this.sender, this.replies].map(({ input }) => input.value.trim())
    return JSON.stringify([fields, this.paragraphs(), this.picture.getAttribute('aria-label')])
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
    return this.paragraphs().join('\n\n')
  }
  override get how(): string | null {
    return this.mail.hidden ? 'What you change on the card is changed here too.' : 'It goes only when you press Send.'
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
function finished(): Finished {
  const there = now().things.find((one) => one instanceof Finished)
  const is = there ?? new Finished(space)
  if (!there) adds(is)
  opens(is.id)
  return is
}
export function showsBoth(): void {
  const letter = letterNow()
  if (!letter || letter.versions.length === 0) return cant('There’s nothing to show yet', 'It takes a letter first.')
  finished()
  rest()
  const { two } = letter
  saysIt(
    two
      ? 'Both sides of the card are next to each other before them now: the picture and the letter. Say so in one short sentence.'
      : 'The letter is before them as it is finished; there is no picture on it. Say so in one short sentence.',
    two ? 'Here are both sides, next to each other.' : 'Here it is as it’s finished. There’s no picture on it.',
  )
}
/** All the mail needs is put before them; whether it goes is for their hand alone. */
export function readiesMail(): void {
  const letter = letterNow()
  if (!letter || letter.versions.length === 0) return cant('There’s nothing to send yet', 'It takes a letter first.')
  const is = finished()
  is.opensMail()
  doing(async (a) => {
    hers('think', 'is getting it ready to send', { timed: true })
    try {
      const asked = { lines: lines(), letter: paragraphsOf(letter), now: is.asked }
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
  const { missing, unsure } = is
  const names = unsure.map((one) => `“${one}”`).join(', ')
  const needs = [
    ...(missing === null ? [] : ['the address of whoever gets it, which they type beside it']),
    ...(names === '' ? [] : [`whether these names are spelled right, as you only heard them: ${names}`]),
  ].join(', and ')
  const goes = sends
    ? 'It goes only when they press Send; you can’t send it yourself.'
    : 'No mail service is connected here: it can only be made as a file, and nothing is sent.'
  saysIt(
    `The mail is before them to look over: both sides of the card, the subject and who it goes to. ${goes} ${needs === '' ? 'Nothing is missing.' : `Still open: ${needs}.`} Say this in at most two short sentences. Read out no address.`,
    `It’s ready for you to look over.${missing === null ? '' : ' Type in who it goes to.'}${names === '' ? '' : ` I only heard ${names}: is it spelled like that?`} ${sends ? 'It goes only when you press Send.' : 'No mail service is connected here, so I can only make it as a file.'}`,
  )
}
