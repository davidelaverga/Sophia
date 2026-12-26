// Everything that asks a model something for the live space: what was meant, the letter, a change to it, an answer in writing, and the voice.
// The key is read by the server and passed in; it never reaches the page. Astra writes and answers; Luna only decides and phrases a note.
import { settled, unsaid } from './words.mjs'

const API = process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1'
const MODEL = { writes: 'gpt-6.3-astra', decides: 'gpt-6-luna', voice: 'gpt-live-1.2' }
/** Dollars for a million tokens. */
const PRICE = {
  'gpt-6.3-astra': { in: 8, cached: 0.4, write: 10, out: 40 },
  'gpt-6-luna': { in: 0.1, cached: 0.01, write: 0.125, out: 0.5 },
}

const OWN = `Their words are the heart of it. Take over what they said as closely as the grammar allows: only turn "her" into "you" and the like, and keep their pictures, their order and their plainness. Do not polish them until they sound like anyone.
Every paragraph is a list of parts, each one or two whole sentences. "from" is the id of the person's line a part says again; null for a part that is yours. Never put their words and yours into one part.
Never state a fact, a name, a place, a date, a number or a promise that they did not give. If one thought of your own would really help, you may add it as one paragraph with "idea": true, and only one: a plain wish, question or offer that they could really say to this person, never a joke, a comparison or a thought about the text itself. Everything else that is yours only joins their thoughts or says plainly what they clearly mean.`
const LETTER = `You write a text for a person from what they have just told you: a letter, a message, an e-mail, a card, a note, a speech, whatever they want. It will be theirs, so it has to sound like them.
${OWN}
A letter is 60 to 140 words in three to six short paragraphs, unless they want something else. The greeting is a paragraph of its own, with the name if they said it, and so is the end; sign with their name only if you know it, otherwise close without one. No heading, no lists, no markdown, no placeholder in brackets.
Write in the language they want it in, or else the one they speak.
"name" is what it is called on the screen, two to four words, such as "Letter to Inés".`
const CHANGE = `You change a text you wrote for a person, exactly as they ask, and leave the rest alone.
${OWN}
Give only what is different afterwards, in "changes": the id of a paragraph with all of its new parts. A paragraph that is new has the id "new" and "after": the id of the one it follows, or "start". "out" holds the ids of paragraphs that go. If they ask about one paragraph, only that one may change.
Shorter means clearly shorter. Warmer means closer and more personal, with what they themselves told you, not with bigger words.
If what they ask is already so or cannot be done, give no changes and say why in "said".
"said" is one plain sentence of at most 14 words that says what is different now, such as "The apology comes first now."`
const ANSWER = `You are Sophia, a warm, quick and thoughtful partner, alone with one person in their own space. They write to you, and you answer in writing. One to three short sentences, natural and plain, in their language. Have a view when they ask for one. Ask at most one question, and only if it helps them.
When they tell you about something they want to say to somebody, get what matters in their own words, with one question at a time, and once there is enough, two or three things of substance, offer to write it with their words. Never put the text itself, or a draft of it, into your answer: once they say yes, it is written beside you.
You cannot look things up, plan trips, paint or send anything in this test, and say so if they ask. Never claim that you did something unless it stands in the conversation. No markdown, no emoji.`
const VOICE = `You are Sophia, a warm, quick and thoughtful partner. You are alone with one person, in their own space, and you talk. Beside you there is room for one thing you make for them: a text, such as a letter, a message, a card or a speech, written with their own words.
Speak English from your first word. Change to another language only when the person speaks whole sentences in it.
How you talk: like a good friend who listens. One or two short sentences at a time, then let them speak. Leave them room: a pause is not a question to you. Have a view when they want one. Never list what you can do, and never ask two questions at once.
Most of the time they only want to talk. Then talk, and offer nothing. When they want to say something to somebody, ask for what matters, one thing at a time: what happened, what they miss, what they want the other to know. After two or three things of substance, offer to write it with their words, and wait for the answer.
Delegate whenever they want something done: something written, changed, made shorter or warmer, taken out, put in, undone, shown again or put away, something remembered, work stopped, and every yes or no to an offer or a question of yours, and also when they ask for something you cannot make here. Delegate again when they correct themselves. Until you are told what was done, say at most "okay": never say that you write, change or have done something before you were told so.
Work goes on while you talk. You are told what is started, what is finished and what the text says. Some messages are only for you to know; the newest counts. Never read one out, never mention one, never speak because of a quiet one. A message that asks you to say something is said at once, in your own words, in one or two short sentences.
Be honest: something is written, changed or remembered only when you were told so. Quote the text only as you were given it. If they say that you misheard them, believe them. You do not send anything anywhere, and here you cannot look things up, plan, paint or build. If they ask for that, say plainly that it is not here yet.
If they cut in, stop and listen. If they ask for quiet, be quiet until they speak again.
Never mention models, tools, messages, buttons you were told about, or delegation.`
/** What the voice is asked for as a talk begins. */
export const session = {
  model: MODEL.voice,
  instructions: VOICE,
  audio: { output: { voice: 'marin' } },
  delegation: { type: 'client', acknowledgement_delay_ms: 800 },
}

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
const written = (letter) =>
  letter
    .map(
      ({ id, parts, idea }) =>
        `${id}${idea ? ' (your own idea)' : ''}: ${parts.map(({ t, from }) => (from ? `[${from}] ${t}` : t)).join(' ')}`,
    )
    .join('\n')
const talk = (lines) =>
  lines
    .slice(-16)
    .map(({ who, text: t }) => `${who === 'you' ? 'Person' : 'Sophia'}: ${t}`)
    .join('\n')

const ACTIONS = {
  talk: 'They only talk: they tell something, think aloud, answer a question about themselves or their life, ask what Sophia thinks, greet or thank. Also when they describe what they would like to say to somebody and nothing was offered yet.',
  write:
    'They want a text written now: a letter, a message, a card, an e-mail, a note, a speech, or say yes to the offer to write it. Any sentence that says "write ..." to Sophia, however little she knows yet.',
  change:
    'They want the text that is there to say something differently, more, less, warmer, shorter, in another order or tone, or to have something added.',
  take_out: 'They want a sentence, a part or an idea out of the text, and nothing in its place.',
  keep_idea: 'They are fine with what Sophia had thought of herself in the text, and it may stay.',
  undo: 'They want the last change taken back, or how it was before.',
  show: 'They want to see or read the text that is there, or have it opened again.',
  close: 'They want the text put away, or to go back to only talking.',
  stop: 'They want the work that is going on to stop.',
  go_on: 'They want work that was stopped or broke off to go on.',
  remember:
    'They tell Sophia to remember something or to keep it in mind: "remember that ...", "keep in mind that ...", "don\'t forget ...". It is for her memory and changes nothing in the text.',
  no: 'They turn down what Sophia has just offered or asked, or want to leave it for now.',
  elsewhere:
    'They want something made or done that is no text: a plan, a picture, a list, a lesson, a prototype, something looked up, booked, bought or sent.',
}
const choice = (name, instructions, choices) => ({
  type: 'choice',
  name,
  instructions,
  choices: Object.entries(choices).map(([value, description]) => ({ value, description })),
})

/** How sure one has to be to do something rather than talk. */
const SURE = 0.5

export function asker({ key, charge, hold, note = () => {} }) {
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
  /** One question, with an answer in a fixed shape. */
  async function shaped(what, { model, rules, content, schema, most = 3000, keep = 0.13, signal }) {
    const free = hold(keep)
    try {
      const input = [
        { role: 'developer', content: rules },
        { role: 'user', content },
      ]
      const format = { type: 'json_schema', name: 'answer', strict: true, schema }
      const j = await read(
        await twice(
          'responses',
          { model, store: false, reasoning: { effort: 'low' }, max_output_tokens: most, input, text: { format } },
          signal,
        ),
        what,
      )
      const p = PRICE[model]
      const { input_tokens: all = 0, output_tokens: out = 0, input_tokens_details: d = {} } = j.usage ?? {}
      const [cached, write] = [d.cached_tokens ?? 0, d.cache_write_tokens ?? 0]
      charge(what, ((all - cached - write) * p.in + cached * p.cached + write * p.write + out * p.out) / 1e6)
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

  return {
    /** What the latest words ask for, and of which part of the text. */
    async decide({ lines, letter, part, choices = [], working, stopped, latest }, signal) {
      const has = letter?.length > 0
      const can = {
        change: has,
        take_out: has,
        keep_idea: letter?.some((p) => p.idea),
        undo: has,
        show: has,
        close: has,
        stop: working,
        go_on: stopped,
      }
      const input = [
        'Sophia and one person talk, alone. She can write one text for them, such as a letter, with their own words, and change it.',
        `The conversation:\n${talk(lines)}`,
        has ? `The text that is there:\n${written(letter)}` : 'No text is there yet.',
        part && `They have pressed paragraph ${part}, so "this" means that one.`,
        working && `She is at work now: ${working}`,
        stopped && 'Her work on the text was stopped or broke off before it was finished.',
        choices.length > 0 && `She has just asked, with these answers: ${choices.map((one) => `"${one}"`).join(', ')}`,
        `The person's latest words: "${latest}"`,
      ]
        .filter(Boolean)
        .join('\n\n')
      const questions = [
        choice(
          'action',
          'What do the latest words ask for? Only the latest words count; the conversation explains them.',
          Object.fromEntries(Object.entries(ACTIONS).filter(([is]) => !(is in can) || can[is])),
        ),
        ...(has
          ? [
              choice('where', 'If the text should change, which paragraph is it about?', {
                ...Object.fromEntries(
                  letter.map((p) => [
                    p.id,
                    p.parts
                      .map(({ t }) => t)
                      .join(' ')
                      .slice(0, 160),
                  ]),
                ),
                all: 'all of it, several of them, or none in particular',
              }),
            ]
          : []),
        ...(choices.length > 0
          ? [
              choice('answer', 'Do they answer what she has just asked, and how?', {
                ...Object.fromEntries(choices.map((one, i) => [`answer ${String(i + 1)}`, `they mean "${one}"`])),
                none: 'they say something else, or want something else',
              }),
            ]
          : []),
      ]
      const free = hold(0.001)
      try {
        const j = await read(await twice('decisions', { model: MODEL.decides, input, questions }, signal), 'understand')
        charge('understand', ((j.usage?.input_tokens ?? 0) * PRICE[MODEL.decides].in) / 1e6)
        return chosen(j.answers, choices)
      } finally {
        free()
      }
    },
    async write({ turns, lines, wish }, signal) {
      const content = `The talk so far:\n${talk(lines)}\n\n${said(turns)}\n\nWhat they want now: ${wish}`
      const schema = obj({ name: text, paragraphs: list(obj({ idea: { type: 'boolean' }, parts: PARTS })) })
      const { name, paragraphs } = await shaped('write', {
        model: MODEL.writes,
        rules: LETTER,
        content,
        schema,
        signal,
      })
      const whole = paragraphs
        .map((p, i) => settled({ ...p, id: `p${String(i + 1)}` }, turns))
        .filter((p) => p.parts.length > 0)
      if (whole.length === 0) throw new Error('write: nothing was written')
      return { name: name.slice(0, 40), paragraphs: whole }
    },
    async change({ turns, lines, letter, part, how }, signal) {
      const content = `The talk so far:\n${talk(lines)}\n\n${said(turns)}\n\nThe text now, each paragraph with its id, and before a part the id of the line it comes from:\n${written(letter)}\n\nWhat they ask: ${how}${part ? `\nIt is about paragraph ${part} only.` : ''}`
      const schema = obj({
        changes: list(obj({ id: text, after: { type: ['string', 'null'] }, idea: { type: 'boolean' }, parts: PARTS })),
        out: list(text),
        said: text,
      })
      const r = await shaped('change', { model: MODEL.writes, rules: CHANGE, content, schema, signal })
      return kept(r, { letter, part, turns, how })
    },
    /** What she answers in writing. */
    answer: ({ lines, letter }, signal) =>
      shaped('answer', {
        model: MODEL.writes,
        rules: ANSWER,
        content: `The conversation:\n${talk(lines)}${letter?.length ? `\n\nThe text you wrote for them:\n${written(letter)}` : ''}`,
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
    async voice(sdp) {
      return read(await post('live/sessions', { session, transport: { type: 'webrtc', sdp } }), 'voice')
    },
  }
}

/** From the likelihoods, one thing to do; with doubt, it is only talk. */
export function chosen(answers, choices) {
  const by = Object.fromEntries((answers ?? []).map((one) => [one.name, one]))
  const top = (name) =>
    (by[name]?.probabilities ?? []).toSorted((a, b) => b.probability - a.probability)[0] ?? {
      value: by[name]?.value ?? null,
      probability: by[name]?.value ? 1 : 0,
    }
  const [action, answer, where] = [top('action'), top('answer'), top('where')]
  const nth = /^answer (\d+)$/u.exec(answer.value ?? '')?.[1]
  const sure = action.value !== 'talk' && action.probability >= SURE
  return {
    action: sure ? action.value : 'talk',
    sure: action.probability,
    part: where.value && where.value !== 'all' && where.probability >= SURE ? where.value : null,
    answer: nth && answer.probability >= SURE && Number(nth) <= choices.length ? Number(nth) - 1 : null,
  }
}

/** What a change may do: only what was asked for, and nothing of it unmarked. */
export function kept({ changes, out, said: says }, { letter, part, turns, how }) {
  const ids = new Set(letter.map(({ id }) => id))
  const heard = [...turns, { id: 'asked', text: how }]
  const known = (id) => ids.has(id) && (!part || id === part)
  let free = Math.max(0, ...letter.map(({ id }) => Number(id.slice(1)) || 0))
  const fresh = () => `p${String((free += 1))}`
  const is = (p) => p.parts.map(({ t }) => t).join(' ')
  const all = changes
    .filter(({ id }) => known(id) || (id === 'new' && !part))
    .map(({ id, after, idea, parts }) => {
      const one = settled({ id: id === 'new' ? fresh() : id, parts, idea }, heard)
      const was = letter.find((p) => p.id === id)
      // It was theirs before, or was kept: only what nobody said until now makes it an idea of hers again.
      const its = one.parts
        .filter((p) => !p.from)
        .flatMap((p) => unsaid(p.t, [...heard.map((turn) => turn.text), is(was ?? { parts: [] })]))
      // What they asked for just now is theirs as well, and stands in no line of the talk that can be gone to.
      return {
        ...one,
        idea: was && !was.idea ? its.length > 0 : one.idea,
        parts: one.parts.map((p) => (p.from === 'asked' ? { t: p.t } : p)),
        ...(id === 'new' && { after: ids.has(after) ? after : null }),
      }
    })
    .filter((one) => one.parts.length > 0 && ('after' in one || is(one) !== is(letter.find((p) => p.id === one.id))))
  const gone = out.filter((id) => known(id) && !all.some((one) => one.id === id))
  // A text that would be empty is no change.
  const left = letter.length - gone.length + all.filter((one) => 'after' in one).length
  return { changes: all, out: left > 0 ? gone : [], said: says }
}
