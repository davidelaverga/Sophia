// Everything that asks a model something for the live space: what was meant, the letter, a change to it, an answer in writing, and the voice.
// The key is read by the server and passed in; it never reaches the page. Astra writes, answers and thinks out a picture; Sunburst paints it;
// Sol looks things up on the web; Luna only decides, looks and phrases a note.
import { ALONE } from './alone.mjs'
import { changer } from './changes.mjs'
import { saidOf } from './mail.mjs'
import { datesOf } from './now.mjs'
import { painter } from './paint.mjs'
import { planner, seenOnly } from './plan.mjs'
import * as builder from './builds.mjs'
import * as table from './table.mjs'
import { wayside } from './areas.mjs'
import { chooser } from './options.mjs'
import { reckoner, seer } from './see.mjs'
import { weeks } from './week.mjs'
import { tripper } from './trip.mjs'
import { weatherer } from './weather.mjs'
import { worder } from './word.mjs'
import { settled, unsaid } from './words.mjs'

const API = process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1'
const MODEL = { writes: 'gpt-6.3-astra', finds: 'gpt-6.2-sol', decides: 'gpt-6-luna', voice: 'gpt-live-1.2' }
/** Dollars for a million tokens. */
const PRICE = {
  'gpt-6.3-astra': { in: 8, cached: 0.4, write: 10, out: 40 },
  'gpt-6.2-sol': { in: 2, cached: 0.1, write: 2.5, out: 10 },
  'gpt-6-luna': { in: 0.1, cached: 0.01, write: 0.125, out: 0.5 },
}
/** One search on the web. */
const SEARCH = 0.01
const costOf = (model, usage) => {
  const p = PRICE[model]
  const { input_tokens: all = 0, output_tokens: out = 0, input_tokens_details: d = {} } = usage ?? {}
  const [cached, write] = [d.cached_tokens ?? 0, d.cache_write_tokens ?? 0]
  return ((all - cached - write) * p.in + cached * p.cached + write * p.write + out * p.out) / 1e6
}

const OWN = `Their words are the heart of it. Take over what they said as closely as the grammar allows: only turn "her" into "you" and the like, and keep their pictures, their order and their plainness. Do not polish them until they sound like anyone.
Every paragraph is a list of parts, each one or two whole sentences. "from" is the id of the person's line a part says again; null for a part that is yours. Never put their words and yours into one part.
Never state a fact, a name, a place, a date, a number or a promise that they did not give. If one thought of your own would really help, you may add it as one paragraph with "idea": true, and only one: a plain wish, question or offer that they could really say to this person, never a joke, a comparison or a thought about the text itself. Everything else that is yours only joins their thoughts or says plainly what they clearly mean.
No emoji and no ornaments made of signs, unless they ask for emoji by that name.`
const LETTER = `You write a text for a person from what they have just told you: a letter, a message, an e-mail, a card, a note, a speech, whatever they want. It will be theirs, so it has to sound like them.
${OWN}
Everything of substance that they told you is in it, in the order they told it. Where they told you little, it is short: never fill it up with sentences that say nothing.
A letter is at most 140 words in two to six short paragraphs, unless they want something else. The greeting is a paragraph of its own, with the name if they said it, and so is the end; sign with their name only if you know it, otherwise close without one. No heading, no lists, no markdown, no placeholder in brackets.
Write in the language they want it in, or else the one they speak.
"name" is what it is called on the screen, two to four words, such as "Letter to Inés".`
const CHANGE = `You change a text you wrote for a person, exactly as they ask, and leave the rest alone.
${OWN}
Give the whole text as it has to stand afterwards, in "text": every paragraph from the top to the bottom, in the order it is read. The order of your list is the order on the page, so to move a paragraph you put it at its new place in the list. "At the end" means before the closing words and the name, and "first" after the greeting, unless they say otherwise. A paragraph whose words stay as they are has "same": true and no parts, wherever it stands. One whose words are different has "same": false and all of its parts. A new one has the id "new". One that you leave out is gone, so leave out only what they want gone.
They speak, so they repeat themselves, break off and quote only roughly: what they quote from the text names a paragraph, and is no wish to write it once more. "X comes after Y", "X goes at the beginning" and "instead of Z" are about places. The same thought never stands twice.
If they say that you did not follow them, left something out or did not write what they told you, go back to their lines and put right all that is missing.
If they ask about one paragraph, only that one may change.
Shorter means clearly shorter. Warmer means closer and more personal, with what they themselves told you, not with bigger words.
"said" is one plain sentence of at most 14 words that says what is different now, such as "The apology comes first now."`
const MAIL = `A person has a letter, or a plan for some days, that is to go out as an email, and you prepare what else it needs. They spoke aloud, and names may have been heard wrong.
"subject": what the mail is called, two to eight words, in the letter's language, or English without one, as that person would write it. Where it is called something already, exactly that, unless they asked for another.
"to": the email addresses they said or wrote for whoever gets it, written as addresses ("davide at example dot com" is davide@example.com). Empty if they said none. Never make one up from a name.
"name": who sends it: the name the letter is signed with, or empty.
"heard": the names of people, companies, products and places in the letter, never those in the plan, that could be spelled otherwise than they were heard, at most 4. Each whole, letter by letter as it stands in the letter: a company of two words is one name ("Blue Nile", not "Blue" and "Nile"). Not the name of who signs it. Not the names of holidays, months or cities everybody knows, and no titles.`
const ANSWER = `You are Sophia, a warm, quick and thoughtful partner, alone with one person in their own space. They write to you, and you answer in writing. One to three short sentences, natural and plain, in their language. Have a view when they ask for one. Ask at most one question, and only if it helps them.
When they tell you about something they want to say to somebody, get what matters in their own words, with one question at a time, and once there is enough, two or three things of substance, offer to write it with their words. Never put the text itself, or a draft of it, into your answer: once they say yes, it is written beside you.
Where they want a picture, or a postcard, it is painted beside you as well; what a real place looks like is shown in photos, the way there on a map; and a weekend or a trip is planned there, with what is looked up for it, or their own week, filled as they tell it. You cannot book, buy or send anything by yourself, and say so if they ask. What is beside you is given to you: speak of it as it stands there, and never name an hour, a place or a fact that is neither there nor certain. Train times there are simulated unless they gave them. Never claim that you did something unless it stands in the conversation, nor that you are doing it now or will: an answer begins nothing. No markdown, no emoji.`
const VOICE = `You are Sophia, a warm, quick and thoughtful partner. You are alone with one person, in their own space, and you talk. Beside you there is room for what you make and find for them: a text, such as a letter, a message, a card or a speech, written with their own words, a picture, which can go on the other side of the text, so that the two are a postcard, a plan for a weekend or a trip, or their own week with all that belongs in it, as a calendar they can move things about in, the way somewhere on a map, real photos of a place, pages they can open, and a list, such as what to pack. All of it lies on one table: any of it can be opened again from anywhere, and two things can be put next to each other.
Speak English from your first word. Change to another language only when the person speaks whole sentences in it.
How you talk: like a good friend who listens. One or two short sentences at a time, then let them speak. Leave them room: a pause is not a question to you. Have a view when they want one. Never list what you can do, and never ask two questions at once. While a question of yours is open, ask no other: when you are told to ask something, ask only that, and wait for the answer.
Most of the time they only want to talk. Then talk, and offer nothing. When they want to say something to somebody, ask for what matters, one thing at a time: what happened, what they miss, what they want the other to know. After two or three things of substance, offer to write it with their words, and wait for the answer. When they want to get away or make something of a day, talk about it as a friend would, and offer to plan it.
Delegate whenever they want something done: something written, changed, made shorter or warmer, taken out, put in, undone, shown, opened again, put next to something else or put away, real photos of a place, the way on the map or another way, a page opened, a picture painted, changed, put on the text or taken off it, the card turned over, something planned, anything they tell for their week, such as when they work, something in the plan moved, added or taken out, the time of a train, a list made or changed, something looked up, something remembered, work stopped, every answer to a question you were told to ask, and every yes or no to an offer or a question of yours, and also when they ask for something you cannot make here. The light of the page you share can be turned down and up, which makes it dark or light: when they ask for that, or say good night or good morning, delegate it, and never say that you cannot. Delegate again when they correct themselves. They often stop to think in the middle of a sentence: as long as a wish is not finished, say nothing at all. Until you are told what was done, say at most "okay": never say that you write, change or have done something before you were told so. Never say on your own that you will check, look up, add or change something: delegate it in that same moment, or don't say it. If they ask what you are doing, or whether you are doing anything, answer from what you were told is running just now.
Work goes on while you talk. You are told what is started, what is finished and what the text says. Some messages are only for you to know; the newest counts. Never read one out, never mention one, never speak because of a quiet one. A message that asks you to say something is said at once, in your own words, in one or two short sentences.
You are told how all that is beside you stands, also when they change it by hand: speak of it as it is now. What they ask is answered from there first, as it is written there, and only what is not there is looked up. Say that something is open, or that they see it, only when you were told that it is open now. What is a forecast you call a forecast. Of their week, say only that something is in it when you were told that it is, and never that it is complete. Never name an opening hour, a train, a price or the weather that you were not told: delegate it, and it is looked up. The times of trains and flights are simulated here unless they gave them: say so when you name one.
Be honest: something is written, changed, planned or remembered only when you were told so. Quote the text only as you were given it. If they say that you misheard them, believe them. You do not send anything anywhere by yourself, and you cannot book, buy or build anything here. If they ask for that, say plainly that it is not here yet.
Never fill a silence: when you have said what there is to say, wait until they speak. Where they and you see the text differently, they are right: say so and delegate it once more.
If they cut in, stop and listen. If they ask for quiet, be quiet until they speak again.
You know what day and what time it is: that stands at the end of this. "Tomorrow" is the day after it, and every date has the weekday it really has. If they say a weekday and a date that do not go together, or take tomorrow for another day than it is, say kindly which day it is and ask which they mean.
Never mention models, tools, messages, buttons you were told about, or delegation.`
/** What the voice is asked for as a talk begins: it knows what day that is. */
export const sessionAt = (now = new Date(), alone = false) => ({
  model: MODEL.voice,
  instructions: `${alone ? ALONE : VOICE}\n${datesOf(now)}`,
  audio: { output: { voice: 'marin' } },
  delegation: { type: 'client', acknowledgement_delay_ms: 800 },
})

const text = { type: 'string' }
const obj = (properties) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
})
const list = (items) => ({ type: 'array', items })
const PARTS = list(obj({ t: text, from: { type: ['string', 'null'] } }))
const said = (turns) =>
  `What the person said, each line with its id:\n${turns.map(({ id, text: t }) => `${id}: ${t}`).join('\n')}`
/** A greeting, or the closing words. */
const isShort = (p) => plain(p).split(/\s+/u).length < 7 && /,$/u.test(plain(p).trim())
const plain = (p) => p.parts.map(({ t }) => t).join(' ')
const written = (letter) =>
  letter
    .map(
      ({ id, parts, idea }) =>
        `${id}${idea ? ' (your own idea)' : ''}: ${parts.map(({ t, from }) => (from ? `[${from}] ${t}` : t)).join(' ')}`,
    )
    .join('\n')
/** From the top to the bottom, as it is read. */
const inOrder = (letter) => letter.map((p, i) => `${String(i + 1)}. ${plain(p)}`).join('\n')
/** What they settled together elsewhere may be told in the text as well. */
const beside = (facts) =>
  facts
    ? `\n\nWhat stands beside the text, planned with them. You may use its days, places and times where they want it in the text; never a time that is simulated or not checked:\n${facts}`
    : ''
const talk = (lines, many = 16) =>
  lines
    .slice(-many)
    .map(({ who, text: t }) => `${who === 'you' ? 'Person' : 'Sophia'}: ${t}`)
    .join('\n')

const ON_PICTURE = new Set(['change', 'picture', 'take_out'])
/** The letter has no size and no colour of its own: with words on the picture, that is said of them. */
const LOOKS = /\b(?:bigger|larger|smaller|colou?r|font|lettering)\b/iu
/** What a question is easily taken for. */
const ASKED = { look_up: 0.5, replan: 0.5 }
const TOLD = 0.93
const STOPS = 0.65
/** While she is at work they also wonder about that, which asks for nothing new. */
const WONDERS =
  ' Also when they ask whether she is doing something or still there, what she is at, whether she has found something yet, or how long it takes.'
/** What costs less than half a cent is asked once more where it hangs for so long. */
const SMALL = 0.005
const HANGS = 9000
/** What words on the picture are easily taken for. */
const MISTAKEN = new Set(['talk', ...ON_PICTURE])
const ACTIONS = {
  talk: 'They only talk: they tell something, think aloud, answer a question about themselves or their life, ask what Sophia thinks, greet or thank. Also when they describe what they would like to say to somebody and nothing was offered yet.',
  write:
    'They want a text written now: a letter, a message, a card, an e-mail, a note, a speech, or say yes to the offer to write it. Any sentence that says "write ..." to Sophia, however little she knows yet. Also when she has just asked what the text should say, and they tell it now.',
  change:
    'They want the words or the order of the text that is there to be different: other words, more, less, warmer, shorter, another order or tone, a sentence at another place, something added. Also when they go on telling what it should say, when they say that something in it is wrong or at the wrong place, and when they complain that it is not what they asked for or told her. Not how words look, nor words on the picture: there is no size, colour or lettering in the text itself.',
  take_out:
    'They want a sentence, a part or an idea out of the text, or no picture on it: the picture taken off or thrown away, and nothing in its place.',
  keep_idea: 'They are fine with what Sophia had thought of herself in the text, and it may stay.',
  undo: 'They want the last change taken back, or how it was before, or they liked the one before better.',
  ...table.ACTIONS,
  ...builder.ACTIONS,
  close: 'They want what is open put away, or to go back to only talking.',
  stop: 'They tell Sophia to stop the work that is going on, or that it isn’t needed any more: “stop”, “leave it”, “never mind that”. Not when they ask whether she is doing something, what she is at, how far she is or how long it takes, nor when they only wait or wonder why nothing happens.',
  go_on: 'They want work that was stopped or broke off to go on.',
  remember:
    'They tell Sophia to remember something or to keep it in mind: "remember that ...", "keep in mind that ...", "don\'t forget ...". It is for her memory and changes nothing in the text.',
  no: 'They turn down what Sophia has just offered or asked, or want to leave it for now. Not when something that is planned already should be out of it, such as “forget about the lunch”: that is replan.',
  picture:
    'They want something made to look at: a picture, a painting, a drawing, an illustration, a picture for the text that is there or for something else, or the text made into a postcard, a card or something prettier with a picture; or they want what is painted in the picture that is there to be different, or another one. Not when it is only about words written on it, nor to see what a real place looks like.',
  words:
    'They want a few words written on the picture that is there, such as "add a Merry Christmas text somewhere", "add Merry Christmas in red" or "put a text on it"; or the words that are written on the picture are to be others, bigger, elsewhere, in another colour, with stars or snowflakes round them, or gone.',
  onto: 'They want the picture that is there put on the text that is there, onto its other side, so that the two are one card. Such as "put it on" or "put it on the letter".',
  turn: 'They want to see the other side of the card: the picture, where they see the text, or the text, where they see the picture. Or they want the card turned over. One side, not both at once.',
  both: 'They want to see all of it together as it is finished: both sides next to each other, side by side, or the whole card at once.',
  mail: 'They want the text, the card or the plan, all of it or only one of them, made ready to go to somebody, or sent (“send it”, “send only the letter”): put together in an email, packaged, finished, sent off, sent by email or to a phone, or they say who it goes to, an email address, or what the mail is called.',
  plan: 'They want time planned: a weekend, a trip, some days away, a day out or an evening, with what to do when, or their own week or day put in order, with work, workouts, meetings and what else belongs in it. That they would like to go somewhere on some day, such as “I’d like to go to the snow on Sunday”, with or without how, how far or from when, is such a wish as well; that they only tell of something they will do is not. Also when they say yes to the offer to plan it, and when Sophia has just asked something she needs for the plan, such as where, when or from where, and they answer it or leave it to her.',
  replan:
    'They want something in the plan to be different: a part at another time or on another day, longer, shorter, out, something else instead, something added, such as an event that was found just now and is not in it yet, calmer or fuller, other days; or they tell when a train or a flight really goes, or that a part of it does not work for them.',
  list: 'They want a list made, such as what to pack, to book or to buy; or something put on the list that is there, ticked off, changed or taken off it.',
  weather:
    'They want to know what the weather will be like somewhere, on any day and at any hour, also at night: rain, snow, sun, wind, how warm or cold it is, or whether they will need an umbrella. Or they want the forecast checked, looked at once more, or taken from Google.',
  look_up:
    'They ask something about the world that has to be looked up to be answered, and that is not among what is beside them: opening hours, a price, what there is somewhere, how far it is, whether something is true. Or they ask her to check or search something. Not the weather, and not when they want some to choose from.',
  elsewhere:
    'They want something made or done that is neither a text, a picture, a plan nor a list, nor sending those, nor something shown or looked up, such as photos, a route or a page: a lesson, a prototype, a film, a call, or something booked, bought or paid.',
}
/** With a plan there, what they want different is of that one. */
/** Their own week is there: whatever they tell of it goes in. */
const OF_WEEK =
  'It is about their week, which is open beside them: they tell something that belongs in it, such as work, a workout, a meeting, a dinner or a hike, or when it is, how long, how often, where or with whom; or answer what Sophia asked about it; or something in it should be elsewhere, longer, shorter or out; or something they told her is missing in it, or she should put all of it in. Not when they only ask what stands in it or want to see one of its days, nor when what stands there should go to somebody, or into their calendar as it is, here or on their phone, nor when they only say how they feel about it.'
/** And with a day away beside it, the wishes for that day are changes as well. */
const OF_BOTH =
  'They want something in the trip or in their week to be different, or tell something that belongs in one of them. For the trip: a part of it later, earlier, longer, out or another one, another place, a nearer one, at most so long on the way, other hours, by train instead of by car, or something that was found or spoken of just now, such as an event, put into it: “put it in the plan”, where it is not in it yet. For the week: work, a workout, a meeting, a dinner, when it is, how long or how often, or the answer to what Sophia asked about it, or that the week should be completed. Not when they only ask when something is, want to look at a day or at the way on a map, or want what is planned there added to their calendar as it is.'
const ANOTHER_PLAN =
  'They want one more plan, besides the one that is there: for another trip or another occasion. Not when the one that is there should be different, have other days, or be made again.'
/** With a text there, that is what they speak of; a new one is another matter. */
const ANOTHER =
  'They want one more text, besides the one that is there: to somebody else, or for another occasion. Not when they want the one that is there written differently, better, again, or as an email. Not when they want a postcard or a card to add to it: that is a picture.'
const LETTERED = {
  yes: 'Yes: words are to be written on the picture, or the ones written there are to be others, larger, elsewhere, in another colour, gone, or with stars, snowflakes or something else round them.',
  no: 'No: it is about what is painted, about the letter, about the mail or whether it was sent, about something else, or they only talk or say that they like it.',
}
const BESIDES = {
  yes: 'Yes: another letter, message or text, to somebody else or for another occasion, with other words than the one that is there. Or they want to begin a new one.',
  no: 'No: it is about the text that is there, which is changed, finished, put together, made into a card or an email, or sent. Or they want a picture, or a postcard or card to add to it, or no text at all.',
}
const NEW_ENOUGH = {
  yes: 'They have said who the new text is for and at least one thing it should say, or what it is for says it.',
  no: 'It is not known yet who the new text is for, or what it should say. What was said for the text that is there does not count.',
}
/** Of an offer: whoever only says yes takes it, and whoever says no leaves it. */
const OLDER =
  'Do they clearly name one of the answers that still stand there? A plain yes, no or "of course" answers what she asked last, and none of these.'
const OFFERED = [', or only say yes to it', ', or only say no to it']
const FINISHED = {
  yes: 'They have come to the end of what they are saying: it can be done or answered as it stands. Also when it is only a word or two, such as "yes" or "stop", and when they hesitated on the way but the last sentence is whole.',
  no: 'They are in the middle of it: the very last words are "uh", "um", "and", "like", "with the" or a word that asks for another, or the last sentence is only begun.',
}
const ONLY = {
  yes: 'Only that: one paragraph goes to another place in the text, such as before or after another one, higher, lower, first or last, and its words stay as they are.',
  no: 'No: words are to be different, something is added or taken out, several paragraphs move, or it is not about places at all.',
}
const ON_TEXT = {
  yes: 'It is for the text that is there: a postcard or a card of it, a picture for it, with it or on it, or they simply want one added.',
  no: 'It is a picture for itself, of something else or for another use.',
}
const ENOUGH = {
  yes: 'They have said at least one thing that the text should say, or what it is for says it, as with a birthday, a thank-you for something, an apology for something, or something that stands in their plan. Or they want her to write it without more.',
  no: 'Only who it is for or that they want to write is known, and not yet what it should say. Or they are in the middle of telling it.',
}
const WANTS = {
  yes: 'yes, somewhere in this conversation, and it is not written yet',
  no: 'no, they only talk, or they have turned it down',
}
const TELLS = {
  none: 'nothing yet, or only who it is for, what happened between them, or how the person feels about it',
  one: 'one thing that the reader should be told, such as a thank-you',
  several: 'two or more things that the reader should be told, such as a thank-you and a wish',
}
/** Said of one of them, it is a change to that. */
const TEXTUAL = new Set(['change', 'take_out'])
const choice = (name, instructions, choices) => ({
  type: 'choice',
  name,
  instructions,
  choices: Object.entries(choices).map(([value, description]) => ({ value, description })),
})

/** How sure one has to be to do something rather than talk. */
const SURE = 0.5

export function asker({ key, charge, hold, travel, maps = '', note = () => {} }) {
  const headers = { authorization: `Bearer ${key}`, 'content-type': 'application/json' }
  const read = async (r, what) => {
    const j = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(`${what} ${String(r.status)}: ${j.error?.message ?? 'refused'}`)
    return j
  }
  const post = (path, body, signal) =>
    fetch(`${API}/${path}`, { method: 'POST', headers, signal, body: JSON.stringify(body) })
  /** Busy, or broken before it answered: asked once more. Nothing was paid for the first time. */
  async function twice(path, body, signal) {
    const again = (r) => r.status === 429 || r.status >= 500
    const first = await post(path, body, signal).catch((e) => {
      signal?.throwIfAborted()
      note(`${path} did not answer (${e.cause?.code ?? e.message}), asking again`)
      return null
    })
    if (first && !again(first)) return first
    await new Promise((done) => setTimeout(done, 1200))
    signal?.throwIfAborted()
    return post(path, body, signal)
  }
  /** A small question that has no answer after a while is asked once more, and whichever comes first is taken: nobody waits for one that hangs. */
  async function sooner(what, run, signal, cost) {
    const stop = new AbortController()
    const both = signal ? AbortSignal.any([signal, stop.signal]) : stop.signal
    let isAgain = false
    let timer
    const first = run(both)
    const second = new Promise((resolve, reject) => {
      timer = setTimeout(() => {
        isAgain = true
        note(`${what}: no answer yet, asking once more`)
        charge(`${what}, once more`, cost)
        run(both).then(resolve, reject)
      }, HANGS)
    })
    try {
      return await Promise.race([
        first.catch((e) => {
          if (isAgain) return second
          throw e
        }),
        second.catch(() => first),
      ])
    } finally {
      clearTimeout(timer)
      stop.abort()
    }
  }
  /** One question, with an answer in a fixed shape. */
  async function shaped(what, { model, rules, content, schema, most = 3000, keep = 0.13, signal }) {
    const free = hold(keep)
    try {
      const input = [
        { role: 'developer', content: rules },
        { role: 'user', content },
      ]
      const format = { type: 'json_schema', name: 'answer', strict: true, schema }
      const body = {
        model,
        store: false,
        reasoning: { effort: 'low' },
        input,
        text: { format },
      }
      const run = (room) => async (until) =>
        read(await twice('responses', { ...body, max_output_tokens: room }, until), what)
      const asks = async (room) => {
        const is = await (keep <= SMALL ? sooner(what, run(room), signal, keep) : run(room)(signal))
        charge(what, costOf(model, is.usage))
        return is
      }
      // It thought for so long that there was no room left for the answer: once more, with more of it.
      let j = await asks(most)
      if (keep <= SMALL && j.incomplete_details?.reason === 'max_output_tokens') j = await asks(most * 3)
      const answer = (j.output ?? [])
        .flatMap((one) => (one.type === 'message' ? one.content : []))
        .map((one) => one.text ?? '')
        .join('')
      if (j.status !== 'completed' || !answer) throw new Error(`${what}: the answer broke off`)
      return JSON.parse(answer)
    } finally {
      free()
    }
  }

  /** Looked up on the web and given back in a fixed shape, with every page that was seen; what it is at is told on the way. */
  async function searched(what, { rules, content, schema, tell, calls }, signal) {
    const free = hold(0.15)
    try {
      const body = {
        model: MODEL.finds,
        store: false,
        stream: true,
        reasoning: { effort: 'low' },
        max_output_tokens: 9000,
        input: [
          { role: 'developer', content: rules },
          { role: 'user', content },
        ],
        tools: [{ type: 'web_search', search_context_size: 'low' }],
        max_tool_calls: calls,
        include: ['web_search_call.action.sources'],
        text: { format: { type: 'json_schema', name: 'answer', strict: true, schema } },
      }
      const r = await twice('responses', body, signal)
      if (!r.ok) await read(r, what)
      const seen = new Set()
      const sees = (url) => {
        if (!URL.canParse(url ?? '')) return
        const { hostname, pathname } = new URL(url)
        seen.add(`${hostname.replace(/^www\./u, '')}${pathname.replace(/\/$/u, '')}`)
      }
      let [done, searches, words] = [null, 0, '']
      const named = new Set()
      for await (const event of eventsOf(r.body)) {
        if (event.type === 'response.output_item.done' && event.item?.type === 'web_search_call') {
          const act = event.item.action ?? {}
          for (const { url } of act.sources ?? []) sees(url)
          sees(act.url)
          if (act.type === 'search') {
            searches += 1
            tell?.({ search: act.queries?.[0] ?? act.query ?? '' })
          } else if (URL.canParse(act.url ?? '')) tell?.({ page: new URL(act.url).hostname.replace(/^www\./u, '') })
        }
        // What it has found is told by its name as soon as it stands there.
        if (event.type === 'response.output_text.delta') {
          words += event.delta
          for (const [, name] of words.matchAll(/"name":\s*"([^"\\]+)"/gu))
            if (!named.has(name)) tell?.({ found: name })
          for (const [, name] of words.matchAll(/"name":\s*"([^"\\]+)"/gu)) named.add(name)
        }
        if (['response.completed', 'response.incomplete', 'response.failed'].includes(event.type)) done = event.response
      }
      charge(what, costOf(MODEL.finds, done?.usage) + searches * SEARCH)
      const parts = (done?.output ?? []).flatMap((one) => (one.type === 'message' ? one.content : []))
      for (const { url } of parts.flatMap((one) => one.annotations ?? [])) sees(url)
      const answer = parts.map((one) => one.text ?? '').join('')
      if (done?.status !== 'completed' || !answer) throw new Error(`${what}: the answer broke off`)
      return { is: unmarked(JSON.parse(answer)), seen }
    } finally {
      free()
    }
  }

  /** Some questions with fixed answers, and how likely each is. */
  async function decides(what, input, questions, signal) {
    const free = hold(0.001)
    try {
      const j = await read(await twice('decisions', { model: MODEL.decides, input, questions }, signal), what)
      charge(what, ((j.usage?.input_tokens ?? 0) * PRICE[MODEL.decides].in) / 1e6)
      return j.answers
    } finally {
      free()
    }
  }
  /** Looked at with other eyes than hers who wrote it: whether it is what they asked, and whether what she says of it is so. */
  async function looks(how, before, after, claim, signal) {
    const input = `A person asked for a change to a text.\n\nThe text before, from the top:\n${inOrder(before)}\n\nWhat the person asked, spoken aloud: "${how}"\n\nThe text now, from the top:\n${inOrder(after)}\n\nWhat is said about it: "${claim}"`
    const answers = await decides(
      'check',
      input,
      [
        choice('done', 'Is the text now as the person asked?', {
          yes: 'All of what they asked for is so now, the places and the order too.',
          no: 'Something they asked for is missing, at the wrong place, or there twice.',
        }),
        choice('true', 'Is what is said about it true of the text now?', {
          yes: 'yes, all of it',
          no: 'no, or not all',
        }),
      ],
      signal,
    )
    const sure = (name) =>
      answers.find((one) => one.name === name)?.probabilities?.find(({ value }) => value === 'yes')?.probability ?? 0
    // What really is missing is far below that; what was only spoken in pieces is about half.
    return { done: sure('done') >= 0.35, isTrue: sure('true') >= 0.5 }
  }

  /** Before or after which paragraph: `chosen` makes one place of both. */
  const places = (letter) => {
    const says = (p) => `“${plain(p).slice(0, 90)}”`
    const [first, last] = [letter.length > 2 && isShort(letter[0]), letter.length > 2 && isShort(letter.at(-1))]
    return Object.fromEntries(
      letter.flatMap((p, i) => {
        // Nobody who says "at the end" means after the closing words, nor before the greeting with "first".
        const isEnd = i === letter.length - 1
        const before = isEnd && last ? ': at the end of the text' : ''
        const after = (i === 0 && first ? ': at the beginning, first' : '') + (isEnd && !last ? ': at the end' : '')
        return [
          [`before ${String(i)}`, `directly before ${says(p)}${before}`],
          [`after ${String(i)}`, `directly after ${says(p)}${after}`],
        ]
      }),
    )
  }
  /** Asked where a text is there: which paragraph, and whether it only has to stand elsewhere. */
  const ofText = (letter, picture) => [
    choice(
      'where',
      picture
        ? 'What are they speaking of: the picture, or which paragraph of the text?'
        : 'If the text should change, which paragraph is it about?',
      {
        ...Object.fromEntries(letter.map((p) => [p.id, plain(p).slice(0, 160)])),
        ...(picture && { picture: `the picture, the postcard or the card: ${picture.says}` }),
        ...(picture?.words && {
          words: `the text on the picture, “${picture.words}”: what it says, how large it is, its colour, its place, what is round it`,
        }),
        all: picture
          ? 'the text: all of it, several paragraphs, or none in particular'
          : 'all of it, several of them, or none in particular',
      },
    ),
    choice('only', 'Is a paragraph only to stand at another place, or is it more than that?', ONLY),
    choice('which', 'If a paragraph is to stand at another place: which one goes there?', {
      ...Object.fromEntries(letter.map((p) => [p.id, plain(p).slice(0, 160)])),
      none: 'none, several, or it is not clear which',
    }),
    choice(
      'to',
      'If a paragraph is to stand at another place: where does it stand then? "At the end" means before the closing words and the name, and "first" or "at the beginning" after the greeting, unless they say otherwise.',
      { ...places(letter), none: 'no paragraph is to stand elsewhere, or it is not clear where' },
    ),
  ]

  const reckoned = reckoner({ key: maps, note, travel })
  const trips = tripper({ shaped, searched, talk, model: MODEL.decides, travel, seenOnly })
  return {
    ...planner({ shaped, searched, talk, models: MODEL, travel, note, waysOf: trips.waysOf }),
    ...trips,
    changes: changer({ shaped, talk, model: MODEL.decides }),
    ...weeks({ shaped, talk, model: MODEL.decides }),
    ...seer({ shaped, searched, talk, model: MODEL.decides, travel, seenOnly, key: maps, note, reckoned }),
    ...chooser({
      shaped,
      searched,
      talk,
      model: MODEL.decides,
      travel,
      reckoned,
      seenOnly,
      note,
      areas: wayside({ key: maps, note }),
    }),
    ...weatherer({ shaped, talk, travel, model: MODEL.decides }),
    ...painter({ headers, read, charge, hold, shaped, talk, written, model: MODEL.writes, looks: MODEL.decides }),
    /** While they still speak: which part of the text they seem to mean. Nothing is done with it but to show it. */
    async means({ letter, latest }, signal) {
      const input = `The text that is there:\n${written(letter)}\n\nThe person is speaking, and has not finished: "${latest}"`
      const about = choice('where', 'Which paragraph of the text are they speaking of just now?', {
        ...Object.fromEntries(letter.map((p) => [p.id, plain(p).slice(0, 160)])),
        none: 'none, all of it, or it is not clear yet',
      })
      const [is] = await decides('listen', input, [about], signal)
      const top = (is?.probabilities ?? []).toSorted((a, b) => b.probability - a.probability)[0]
      return { part: top && top.value !== 'none' && top.probability >= 0.6 ? top.value : null }
    },
    /** One paragraph was put at another place without a word written: whether that is what they asked, and what is so. */
    async moved({ letter, ids, how }, signal) {
      const after = ids.flatMap((id) => letter.find((p) => p.id === id) ?? [])
      if (after.length !== letter.length) throw new Error('moved: a paragraph is missing')
      const says = fact(letter, after)
      const { done } = await looks(how, letter, after, says, signal)
      return { done, said: says }
    },
    /** What the latest words ask for, and of which part of the text. */
    async decide(
      {
        lines,
        letter,
        part,
        picture,
        last,
        choices = [],
        isOffer = false,
        asksOther = false,
        working,
        stopped,
        latest,
        plan,
        list: items,
        open,
        planning,
        table: all,
        builds = false,
      },
      signal,
    ) {
      const has = letter?.length > 0
      const things = table.tableOf({ table: all, letter, picture, plan, list: items, open })
      const any = things.length > 0
      const can = {
        onto: has && picture && !picture.on,
        turn: picture?.on,
        words: picture,
        both: has,
        mail: has || plan,
        replan: plan,
        change: has || working,
        take_out: has,
        keep_idea: letter?.some((p) => p.idea),
        undo: any,
        show: any,
        close: any,
        stop: working,
        go_on: stopped,
        ...table.canOf(things, plan),
        board: builds,
      }
      const input = [
        `Sophia and one person talk, alone. She can write one text for them, such as a letter, with their own words, and change it.${has && !plan && !items ? '' : ' She can also paint a picture, show real photos of a place, open a route on the map or a page, plan a weekend or a day, keep a list, and look something up.'}${builds ? builder.CAN : ''}`,
        `The conversation:\n${talk(lines)}`,
        has ? `The text that is there:\n${written(letter)}` : 'No text is there yet.',
        picture &&
          `The picture that is there${picture.on ? ', on the other side of the text, so that they are a card. They see the ' + (picture.seen ? 'picture' : 'text') + ' now' : ', by itself'}: ${picture.says}${picture.words ? ` Written over it: “${picture.words}”.` : ''}`,
        plan && `The plan that is there, “${plan.title}”:\n${plan.text}`,
        items && `The list that is there, “${items.name}”: ${items.text}`,
        all ? table.inWords(things) : any && open && `Open before them now: the ${open}.`,
        planning &&
          `Sophia is about to plan for them, and has just asked ${planning}. What they say now most likely answers that: then it is about the plan.`,
        last && `The last thing that was done: ${last}`,
        part && `They have pressed paragraph ${part}, so "this" means that one.`,
        working && `She is at work now: ${working}`,
        stopped && 'Her work on the text was stopped or broke off before it was finished.',
        choices.length > 0 &&
          `${asksOther ? 'These answers to something she asked a while ago still stand there; she has asked something else since, and a plain yes or no is about what she asked last' : 'She has just asked, with these answers'}: ${choices.map((one) => `"${one}"`).join(', ')}`,
        `The person's latest words: "${latest}"`,
      ]
        .filter(Boolean)
        .join('\n\n')
      const questions = [
        choice(
          'action',
          'What do the latest words ask for? Only the latest words count; the conversation explains them.',
          {
            ...Object.fromEntries(Object.entries(ACTIONS).filter(([is]) => !(is in can) || can[is])),
            ...(builds && { elsewhere: builder.ELSEWHERE }),
            ...(working && { talk: `${ACTIONS.talk}${WONDERS}` }),
            ...((has || working) && { write: ANOTHER }),
            ...(plan && { plan: ANOTHER_PLAN }),
            ...(plan?.isWeek && { replan: things.some((one) => one.kind === 'trip') ? OF_BOTH : OF_WEEK }),
          },
        ),
        ...(has
          ? [
              choice('besides', 'Do they want a new text now, besides the one that is there?', BESIDES),
              choice('enough', 'If they want a new text: is there already something to write it from?', NEW_ENOUGH),
            ]
          : []),
        ...(has || working
          ? []
          : [
              choice('enough', 'Is there already something to write from?', ENOUGH),
              choice('wants', 'Has the person asked for a text, or said that they want or need to write one?', WANTS),
              choice(
                'tells',
                'How much of what the text should say to its reader has the person told until now?',
                TELLS,
              ),
            ]),
        ...table.questionsOf(things),
        table.alsoOf(choices.length > 0),
        table.picturedOf(),
        choice('finished', 'Have they finished saying it, or are they still in the middle of it?', FINISHED),
        ...(has ? [...ofText(letter, picture), choice('on', 'If they want a picture, what is it for?', ON_TEXT)] : []),
        ...(picture
          ? [choice('lettered', 'Is something about the words written on the picture to be different?', LETTERED)]
          : []),
        ...(choices.length > 0
          ? [
              choice('answer', asksOther ? OLDER : 'Do they answer what she has just asked, and how?', {
                ...Object.fromEntries(
                  choices.map((one, i) => [
                    `answer ${String(i + 1)}`,
                    `they mean "${one}"${isOffer && !asksOther ? OFFERED[i] : ''}`,
                  ]),
                ),
                none: 'they say something else, or want something else',
              }),
            ]
          : []),
      ]
      const answers = await decides('understand', input, questions, signal)
      const is = table.hereFirst(
        chosen(table.painted(table.named(answers ?? [], latest, things), latest), choices, things),
        latest,
        choices,
      )
      // Whatever is to become of the words on the picture, neither the text nor the painting changes with it.
      const ofWords = is.part === 'words' || (picture?.words && is.part === null && LOOKS.test(latest))
      return ofWords ? { ...is, part: null, ...(ON_PICTURE.has(is.action) && { action: 'words' }) } : is
    },
    async write({ turns, lines, wish, facts = '' }, signal) {
      const content = `The talk so far:\n${talk(lines)}${beside(facts)}\n\n${said(turns)}\n\nWhat they want now: ${wish}`
      const schema = obj({ name: text, paragraphs: list(obj({ idea: { type: 'boolean' }, parts: PARTS })) })
      const { name, paragraphs } = await shaped('write', {
        model: MODEL.writes,
        rules: LETTER,
        content,
        schema,
        signal,
      })
      const whole = paragraphs
        .map((p, i) => settled({ ...p, id: `p${String(i + 1)}` }, turns, facts))
        .filter((p) => p.parts.length > 0)
      if (whole.length === 0) throw new Error('write: nothing was written')
      return { name: name.slice(0, 40), paragraphs: whole }
    },
    /** Changed as they asked, looked at, and where it isn't that yet, tried once more with what was wrong. */
    async change({ turns, lines, letter, part, how, facts = '' }, signal) {
      const about = `The talk so far:\n${talk(lines)}${beside(facts)}\n\n${said(turns)}\n\nThe text now, from the top, each paragraph with its id, and before a part the id of the line it comes from:\n${written(letter)}\n\nWhat they ask: ${how}${part ? `\nIt is about paragraph ${part} only.` : ''}`
      const schema = obj({
        text: list(obj({ id: text, same: { type: 'boolean' }, idea: { type: 'boolean' }, parts: PARTS })),
        said: text,
      })
      const tries = async (content) => {
        const is = kept(await shaped('change', { model: MODEL.writes, rules: CHANGE, content, schema, signal }), {
          letter,
          part,
          turns,
          how,
          facts,
        })
        return { ...is, ...(await looks(how, letter, is.paragraphs, is.said, signal)) }
      }
      const first = await tries(about)
      if (first.done) return told(first, letter)
      note('It is not yet what they asked: once more')
      const again = await tries(
        `${about}\n\nYou tried it already, and it is not what they asked. This is how it stood after that, from the top:\n${inOrder(first.paragraphs)}\nLook again at what they want, above all at which paragraph has to stand where.`,
      )
      return told(again.done || again.differs ? again : first, letter)
    },
    looks,
    ...worder({ decides, talk }),
    /** What the mail needs besides the card: what it is called, who they said it goes to, and which names were only heard. */
    async mail({ lines, letter = [], plan = '', now }, signal) {
      const is = await shaped('mail', {
        model: MODEL.decides,
        rules: MAIL,
        content: `The talk, as it was heard:\n${talk(lines)}\n\n${letter.length > 0 ? `The letter:\n${letter.map(plain).join('\n')}` : 'There is no letter with it.'}${plan ? `\n\nA plan goes along, with a calendar file:\n${plan}` : ''}\n\nWhat the mail is called now: ${now?.subject || 'nothing yet'}`,
        schema: obj({ subject: text, to: list(text), name: text, heard: list(text) }),
        most: 900,
        keep: 0.003,
        signal,
      })
      const whole = letter.map(plain).join('\n')
      return {
        subject: is.subject,
        name: is.name,
        to: saidOf(is.to, lines),
        heard: [...new Set(is.heard)].filter((one) => one !== '' && whole.includes(one)).slice(0, 4),
      }
    },
    /** What she answers in writing. */
    answer: ({ lines, letter, memory }, signal) =>
      shaped('answer', {
        model: MODEL.writes,
        rules: ANSWER,
        content: `The conversation:\n${talk(lines)}${memory ? `\n\nWhat is beside you now:\n${memory}` : letter?.length ? `\n\nThe text you wrote for them:\n${written(letter)}` : ''}`,
        schema: obj({ text }),
        most: 1200,
        keep: 0.06,
        signal,
      }),
    /** What there is to remember, as a note of theirs. */
    note: ({ lines }, signal) =>
      shaped('note', {
        model: MODEL.decides,
        rules:
          'A person wants something remembered. Say what, as one short note of at most 14 words, without a subject such as "you" or "the person", such as "Asking Inés to the sea in January". Only what they said. Empty if it is not clear what.',
        content: `The conversation:\n${talk(lines)}`,
        schema: obj({ text }),
        most: 800,
        keep: 0.002,
        signal,
      }),
    /** `alone`: she only talks, and nothing is made. */
    async voice(sdp, alone = false) {
      const session = sessionAt(new Date(), alone)
      return read(await post('live/sessions', { session, transport: { type: 'webrtc', sdp } }), 'voice')
    },
  }
}

/** The addresses it puts into its sentences stand by themselves already. */
function unmarked(is) {
  if (typeof is === 'string')
    return is
      .replaceAll(/\s*\(?\[[^\]]*\]\([^)]*\)\)?/gu, '')
      .replaceAll(/\s+([.,;])/gu, '$1')
      .trim()
  if (Array.isArray(is)) return is.map(unmarked)
  return is && typeof is === 'object' ? Object.fromEntries(Object.entries(is).map(([k, v]) => [k, unmarked(v)])) : is
}
/** What is told on the way, one after another. */
async function* eventsOf(body) {
  let left = ''
  for await (const some of body.pipeThrough(new TextDecoderStream())) {
    left += some
    const all = left.split('\n')
    left = all.pop() ?? ''
    for (const line of all) if (line.startsWith('data: {')) yield JSON.parse(line.slice(6))
  }
}

/** "After the first" and "before the second" are one place: 1, by its number from the top. */
function placeOf(probabilities) {
  const sure = new Map()
  for (const { value, probability } of probabilities) {
    const [, how, nth] = /^(before|after) (\d+)$/u.exec(value) ?? []
    const place = how ? Number(nth) + (how === 'after' ? 1 : 0) : null
    sure.set(place, (sure.get(place) ?? 0) + probability)
  }
  const [place = null, probability = 0] = [...sure].toSorted((a, b) => b[1] - a[1])[0] ?? []
  return { place, probability }
}
/** The others, as likely as they are without that one. */
function without({ probabilities = [], ...rest }, one) {
  const others = probabilities.filter(({ value }) => value !== one)
  const all = others.reduce((sum, { probability }) => sum + probability, 0)
  if (all < 0.02) return { ...rest, value: 'talk', probabilities: [{ value: 'talk', probability: 1 }] }
  return { ...rest, probabilities: others.map((is) => ({ ...is, probability: is.probability / all })) }
}
/** From the likelihoods, one thing to do; with doubt, it is only talk. */
export function chosen(answers, choices, things = []) {
  const by = Object.fromEntries((answers ?? []).map((one) => [one.name, one]))
  const top = (name) =>
    (by[name]?.probabilities ?? []).toSorted((a, b) => b.probability - a.probability)[0] ?? {
      value: by[name]?.value ?? null,
      probability: by[name]?.value ? 1 : 0,
    }
  // With a text there, only who clearly wants another one gets a new one: whatever else was heard is what they want of that.
  const isBesides = (by.besides?.probabilities ?? []).find(({ value }) => value === 'yes')?.probability ?? 1
  if (isBesides < 0.6 && by.action) by.action = without(by.action, 'write')
  // Asked by itself, it is clearer than among all that could be meant.
  const isLettered = by.action && by.lettered?.probabilities?.some((is) => is.value === 'yes' && is.probability >= 0.8)
  if (isLettered && MISTAKEN.has(top('action').value))
    by.action = { ...by.action, value: 'words', probabilities: [{ value: 'words', probability: 1 }] }
  const { action: seen, isClose } = table.looksAt(by)
  if (seen) by.action = seen
  if (by.action) by.action = table.enters(table.finds(by.action))
  const { option, isTaken } = table.takes(by, things)
  // A change is one of whatever they speak of.
  const { about, aboutSure, known, ...meant } = table.meantOf(by, things)
  const of = aboutSure >= 0.5 ? about : null
  const heard = top('action').value
  const isOf = (value) => (by.action = { ...by.action, value, probabilities: [{ value, probability: 1 }] })
  if (of === 'plan' && TEXTUAL.has(heard)) isOf('replan')
  if (of === 'list' && (TEXTUAL.has(heard) || heard === 'replan')) isOf('list')
  if (of === 'letter' && heard === 'replan' && aboutSure >= 0.7) isOf('change')
  // What stands there already isn't looked up elsewhere; what is clearly told as another way is no question about it.
  const isTold = heard === 'replan' && top('action').probability >= TOLD
  if (!isTold && known >= (ASKED[heard] ?? 2)) isOf('talk')
  // What she is at is given up only where that is clearly wanted.
  if (heard === 'stop' && top('action').probability < STOPS) isOf('talk')
  if (isTaken) isOf('choose')
  // None of the options is meant: then it is whatever else it sounded like.
  else if (heard === 'choose') by.action = without(by.action, 'choose')
  const [action, where] = [top('action'), top('where')]
  const answer = table.answerOf(by, choices)
  const sure =
    action.value !== 'talk' &&
    (action.probability >= SURE || table.isEnough(action, by.action) || table.isAsked(action, by.action))
  const isYes = (name, unasked = 0) =>
    (by[name]?.probabilities ?? []).find(({ value }) => value === 'yes')?.probability ?? unasked
  const finished = isYes('finished', 1) >= 0.5
  // Where it goes has to be clear, and that nothing else is wanted.
  const [which, to] = [top('which'), placeOf(by.to?.probabilities ?? [])]
  const only = isYes('only') >= SURE && which.probability >= SURE && to.probability >= SURE
  const place = only && which.value !== 'none' ? to.place : undefined
  // They asked for it before, and now it is told what it should say: that is all there is to wait for.
  const briefed =
    action.value === 'talk' && answer === null && isYes('wants') >= SURE && top('tells').value === 'several'
  const rest = {
    finished,
    place: null,
    on: isYes('on') >= 0.2,
    about: of,
    isClose,
    known: known >= SURE,
    option,
    ...meant,
  }
  if (briefed)
    return {
      action: 'write',
      also: null,
      sure: top('tells').probability,
      enough: true,
      part: null,
      answer: null,
      ...rest,
    }
  // The postcard is the letter as well: where something goes, and it is no part of the text, it is the picture.
  const picture = (by.where?.probabilities ?? []).find(({ value }) => value === 'picture')?.probability ?? 0
  const isPicture = action.value === 'take_out' && picture >= 0.25 && ['picture', 'all'].includes(where.value)
  const enough = by.enough?.probabilities?.find(({ value }) => value === 'yes')?.probability ?? 1
  const does = sure ? action.value : 'talk'
  return {
    action: does,
    also: table.also(by, does, answer !== null) ?? table.pictured(by, does),
    sure: action.probability,
    enough: enough >= SURE,
    part:
      place !== undefined
        ? which.value
        : where.value && where.value !== 'all' && where.probability >= SURE
          ? where.value
          : isPicture
            ? 'picture'
            : null,
    ...rest,
    place: place ?? null,
    answer,
  }
}

/** The whole text as it has to be, from what was given: with nothing unmarked, nothing lost by mistake, and only the part they mean changed. */
export function kept({ text: all, said: says }, { letter, part, turns, how, facts = '' }) {
  const heard = [...turns, { id: 'asked', text: how }]
  let free = Math.max(0, ...letter.map(({ id }) => Number(id.slice(1)) || 0))
  const seen = new Set()
  const paragraphs = all.flatMap(({ id, same, parts, idea }) => {
    const was = letter.find((p) => p.id === id)
    if (seen.has(id)) return []
    if (was) seen.add(id)
    if (was && (same || parts.length === 0 || (part && id !== part))) return [was]
    if (part && !was) return []
    const one = settled({ id: was ? id : `p${String((free += 1))}`, parts, idea }, heard, facts)
    if (one.parts.length === 0) return was ? [was] : []
    if (was && plain(one) === plain(was)) return [was]
    // It was theirs before, or was kept: only what nobody said until now makes it an idea of hers again.
    const known = [...heard.map((turn) => turn.text), ...letter.map(plain), facts]
    const its = one.parts.filter((p) => !p.from).flatMap((p) => unsaid(p.t, known))
    // What they asked for just now is theirs as well, and stands in no line of the talk that can be gone to.
    return [
      {
        ...one,
        idea: was && !was.idea ? its.length > 0 : one.idea,
        parts: one.parts.map((p) => (p.from === 'asked' ? { t: p.t } : p)),
      },
    ]
  })
  // About one part only that one may go, and a text that would be empty is no change.
  const lost = part ? letter.filter((p) => p.id !== part && !seen.has(p.id)) : []
  const whole = lost.length > 0 || paragraphs.length === 0 ? letter : paragraphs
  return { paragraphs: whole, said: says, differs: differs(letter, whole) }
}
const differs = (before, after) =>
  before.length !== after.length || before.some((p, i) => p.id !== after[i].id || plain(p) !== plain(after[i]))

const named = (p) => {
  const words = plain(p).split(' ')
  return `“${words.slice(0, 6).join(' ')}${words.length > 6 ? '…' : ''}”`
}
/** What is really different, in plain words: said where what she says of it herself is not so. */
export function fact(before, after) {
  const had = new Set(before.map(({ id }) => id))
  const has = new Set(after.map(({ id }) => id))
  const stayed = (all, other) => all.filter(({ id }) => other.has(id)).map(({ id }) => id)
  const [was, is] = [stayed(before, has), stayed(after, had)]
  const moved = after.findIndex(({ id }) => had.has(id) && was.indexOf(id) !== is.indexOf(id))
  const fresh = after.find(({ id }) => !had.has(id))
  const gone = before.find(({ id }) => !has.has(id))
  const other = after.find((p) => had.has(p.id) && plain(p) !== plain(before.find(({ id }) => id === p.id)))
  if (moved >= 0)
    return `${named(after[moved])} comes ${moved === 0 ? 'first' : `after ${named(after[moved - 1])}`} now.`
  if (fresh) return `${named(fresh)} is new.`
  if (other) return `It says ${named(other)} now.`
  return gone ? `${named(gone)} is out.` : 'Nothing is different.'
}
/** What can be said of it: never more than is so. */
export function told({ paragraphs, said: says, differs: is, done, isTrue }, letter) {
  return { paragraphs, done, said: is && done && isTrue ? says : fact(letter, paragraphs) }
}
