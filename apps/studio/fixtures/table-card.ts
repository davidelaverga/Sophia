// The letter becomes a card, and goes to somebody (table-story.ts): his name is on a picture of his toy, her words are on the other side; and she makes the mail
// ready and stops there. It goes when a person presses Send, and not by anything that is said. Simulated: nothing leaves the page.
import { adds, glad, hers, herTo, note, opens, rest, thingOf } from '../src/next/self/acts.ts'
import { space } from '../src/next/self/made.ts'
import { set } from '../src/next/self/store.ts'
import { Post } from '../src/next/self/things/post.ts'
import { Gears, ONBOARD } from './gears/figure.ts'
import { by, pause, points, tells, writes, type Going } from './self-act.ts'
import { CARD, HIS_NAME, MAIL } from './table-places.ts'
import { follows } from './table-talk.ts'
import { lookLine, toy } from './table-toy.ts'

export const postNow = (): Post | null => {
  const is = thingOf('card')
  return is instanceof Post ? is : null
}
/** The toy as it is now, and it turns a little: it is his. */
function picture() {
  const figure = new Gears(lookLine(), { ...ONBOARD, wide: 8.2, fits: 0 }, { teeth: toy.teeth, says: 'His toy' })
  figure.turning.drives = 0.12
  return {
    el: figure.el,
    draw: (dt: number) => {
      figure.isMadeOf(lookLine())
      figure.turning.hasTeeth(toy.teeth)
      figure.draw(dt)
    },
  }
}
function makesPost(): Post {
  const is = postNow()
  if (is) return is
  const post = new Post(space, {
    id: 'card',
    name: 'Card for Leo',
    file: 'Card for Leo.txt',
    ...CARD,
    words: '',
    figure: picture(),
    sends: follows('y17', sends),
    stops: () => {
      postNow()?.isGoing('mail', 'Stopped. It didn’t go.')
      rest()
      note('You stopped the card: it didn’t go')
    },
    onWords: () => postNow()?.keep('you', 'The words, as you put them'),
  })
  adds(post)
  return post
}
/** `words`: what is to be on it; his name, where nothing was said. */
export async function makesCard(a: Going): Promise<void> {
  const isNew = postNow() === null
  const post = makesPost()
  set({ heirs: { card: 'letter' } })
  opens('card')
  if (!isNew) return
  hers('write', 'is making it a card', { at: by(post.piece('front'), -60) })
  await pause(900, a)
  const puts = async () => {
    for (let i = 1; i <= HIS_NAME.length; i++) {
      post.writes(HIS_NAME.slice(0, i))
      await pause(46, a)
    }
  }
  await tells('z25', a, {
    leo: () => {
      herTo(by(post.piece('words'), 16))
      puts().catch(() => undefined)
    },
    words: () => {
      post.turns()
      points(post.piece('back'), -30)
    },
  }).finally(() => {
    post.writes(HIS_NAME)
    post.turns()
  })
  post.keep('sophia', 'The letter as a card, with his name')
  note('Made the letter a card, with his name on the picture')
}

/* ── It goes to her ── */
export async function readiesMail(a: Going): Promise<void> {
  if (!postNow()) await makesCard(a)
  const post = makesPost()
  opens('card')
  if (post.goes === 'gone') return writes('It went already. Shall I make another one?', a)
  hers('write', 'is getting the mail ready', { at: by(post.piece('back'), -40) })
  await pause(600, a)
  post.readiesMail(MAIL)
  await tells('z26', a, { press: () => points(post.piece('send'), -26) })
  note('Got the mail to Inés ready. It only goes when you press Send')
}
const STOPS = 4000
async function sends(a: Going): Promise<void> {
  const post = postNow()
  if (!post) return
  post.isGoing('going', 'Going to Inés…')
  hers('write', 'is sending it, because you pressed Send', { at: by(post.piece('mail'), -30) })
  await pause(STOPS, a)
  post.isGoing('gone', 'Sent. Simulated: nothing left this page.')
  glad()
  note('You sent the card to Inés. Simulated: nothing left the page')
  await pause(900, a)
}
