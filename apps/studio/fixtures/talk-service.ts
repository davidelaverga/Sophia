// Somebody made up behind the port of a talk by voice (`fx=map,self=talk`, next/self/talk/port.ts, docs/plans/talking-alone.md): she joins, greets, and answers
// what is said, with words and no sound. What is said is written down as it would be by a service, so it is served as well. `window.talkService` says it, and has
// it fail; `self=talk=blocked` and the like: there is no talk, and why. Simulated, and nothing leaves the page.
import { direct } from '../src/next/self/director.ts'
import { now, set } from '../src/next/self/store.ts'
import { NoTalk, type Cannot, type Hears, type Line, type Over } from '../src/next/self/talk/port.ts'
import { talksBy } from '../src/next/self/talk/talk.ts'
import type { Who } from '../src/next/self/types.ts'
import { doesAsked } from '../src/next/home/talk/does.ts'
import type { SelfServer } from './next-self.ts'
import { companionReply } from './personal-replies.ts'

const WORD = 190
const JOINS = 500
const HELLO = 'Hi Mara. What’s on your mind?'
const WHY: readonly Cannot[] = ['blocked', 'noMic', 'elsewhere', 'limit', 'unavailable']
/** What asks for something to be done is handed over; the rest she answers. */
const ASKS = /\b(?:mark|undo|open|show|write|make|book|put)\b/iu

class Service {
  /** All that the page told it, in its order. */
  readonly told: string[] = []
  /** Why there will be no talk; null while there is. */
  cannot: Cannot | null
  private readonly server: SelfServer
  private hears: Hears | null = null
  private began = 0
  private says = 0
  private asked = new Map<string, string>()
  private loudness = 0

  constructor(server: SelfServer, cannot: Cannot | null) {
    this.server = server
    this.cannot = cannot
  }
  readonly opens = (hears: Hears): Promise<Line> => {
    if (this.cannot) return Promise.reject(new NoTalk(this.cannot))
    this.hears = hears
    this.began = performance.now()
    setTimeout(() => {
      if (this.hears !== hears) return
      hears.joined()
      this.answers(HELLO)
    }, JOINS)
    return Promise.resolve(this.line)
  }
  private readonly line: Line = {
    mutes: (on) => this.told.push(on ? 'muted' : 'unmuted'),
    cuts: () => {
      this.told.push('cut')
      this.quiet()
    },
    did: (id, what) => {
      this.told.push(what ? `did: ${what}` : 'hers')
      this.answers(what ? `Done. ${what}` : this.replyTo(this.asked.get(id) ?? ''))
    },
    puts: ({ text }) => {
      this.told.push(`right: ${text}`)
      this.answers(this.replyTo(text))
    },
    wrote: (text, did) => {
      this.told.push(`wrote: ${text}`)
      this.hears?.kept({ id: this.server.spoken('person', text), who: 'you', said: null })
      this.answers(did ? `Done. ${did}` : this.replyTo(text))
    },
    micAgain: () => Promise.resolve(),
    loud: () => this.loudness,
    ends: () => {
      this.told.push('ended')
      this.quiet()
      this.hears = null
    },
  }
  private quiet(): void {
    clearInterval(this.says)
    this.loudness = 0
  }
  private readonly replyTo = (text: string): string => companionReply(text, [])

  /** Said a word after another, as it would be heard; written down once it is said. */
  private goes(who: Who, text: string, then: () => void): void {
    this.quiet()
    const [{ hears }, words] = [this, text.split(' ')]
    if (!hears) return
    const from = performance.now() - this.began
    let nth = 0
    this.says = window.setInterval(() => {
      const word = words[nth]
      if (word === undefined) {
        this.quiet()
        const id = this.server.spoken(who === 'you' ? 'person' : 'sophia', text)
        hears.kept({ id, who, said: { from, to: from + nth * WORD } })
        return then()
      }
      this.loudness = 0.25 + 0.2 * Math.sin(nth * 1.7)
      hears.words(who, `${word} `, from + nth * WORD, from + (nth + 1) * WORD)
      nth += 1
    }, WORD)
  }
  private answers(text: string): void {
    const { hears } = this
    if (!hears) return
    hears.sounds(true)
    this.goes('sophia', text, () => hears.sounds(false))
    // Her clock is known from the first of her words.
    setTimeout(() => hears.sounds(true), WORD + 10)
  }
  /** The person says that. */
  hearsYou(text: string): void {
    this.goes('you', text, () => {
      if (!ASKS.test(text)) return this.answers(this.replyTo(text))
      const id = crypto.randomUUID()
      this.asked.set(id, text)
      this.hears?.asked(id)
    })
  }
  weak = (on: boolean): void => this.hears?.weak(on)
  unplugged = (): void => this.hears?.unplugged()
  left = (minutes: number): void => this.hears?.left(minutes)
  over(why: Over): void {
    this.quiet()
    this.hears?.over(why)
  }
}

export function startTalk(server: SelfServer, fx: ReadonlySet<string>): void {
  const service = new Service(server, WHY.find((why) => fx.has(`self=talk=${why}`)) ?? null)
  Object.assign(window, { talkService: service })
  direct(talksBy(service.opens, doesAsked))
  // The page asks by itself who is there; told anew, it has Talk.
  set({ talks: now().talks })
}
