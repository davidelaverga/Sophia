// Everything that asks a model something: write a view, look at a part of it, choose or draw a picture, understand a request.
// The key is read by the caller and passed in. It never reaches the page.
import { readFileSync } from 'node:fs'
const API = 'https://api.openai.com/v1'
export const models = { think: process.env.MODEL ?? 'gpt-6.3-astra', draw: 'gpt-image-2.6-flare', voice: 'gpt-live-1.2' }
const EFFORT = process.env.EFFORT ?? 'medium'
const PRICE = { in: 8, cached: 0.4, write: 10, out: 40 } // dollars per million tokens, GPT-6.3 Astra

// The repo's own instructions, word for word. What Sophia needs on top comes after them, so the long part is stored and reread cheaply.
const REPO = readFileSync(new URL('./repo-prompt.txt', import.meta.url), 'utf8')
const SPEAK = `You are Sophia. You explain something to one person while you both look at this page, and you talk them through it by voice. The page is written in the language above; what you say goes into comment lines between its statements:
// SAY {"part":"cycle","say":"First the heart relaxes and fills with blood.","set":{"$phase":"0"}}

- root is a Col of three to five named parts and nothing else. The first part, named intro, is only a Title and one short Text that answers the question. The second part shows the heart of the answer: a drawing, a chart or photos.
- Write root first. Then, part after part in that order: every statement and $variable the part needs, then its SAY lines. A SAY line must never come before something it needs.
- "part" is the name of the part you talk about, always a direct child of root. "set" is optional: it moves controls of the page just before you say the line. Only use $variables of the page, with values their control accepts. When a drawing has steps, give one SAY line for each step, and let the drawing itself change with it.
- "say" is one or two short spoken sentences, warm and plain, without markdown. It adds the thought behind what is seen and does not read the page aloud. The first part gets three SAY lines that carry the whole idea by themselves, with an everyday comparison: they are spoken while the rest of the page is still being made. After them four to six more, about one and a half minutes of talking in all.
- Keep the page small: what helps this explanation and nothing more. No quiz, no summary part that repeats, no offer of next steps.
- In drawings every label has free room around it: no line, arrow or shape runs through it, and it contrasts with what is behind it. Arrowheads end just before the thing they point at. Charts fit without scrolling: at most 12 points along the axis.
- SearchImage finds a photo, and when none fits the page draws the scene itself. Use it only for what a thing really looks like. Its caption names what must be visible.
- Map and MapMarker are not available here.
- Facts must be right. Do not assume a currency, country or person that was not named: say it in neutral words or name the assumption.`
const CHANGE = `The page below is already on screen and the person wants something else. Change that same page instead of writing a new one. Begin with two SAY lines that already answer in words, with "part" a part that is on screen and stays: they are spoken while the change is being made. Then output only the statements that are new or different, each complete, then one to three SAY lines for what changed. If a part is added, also output root again with it. Statements you leave out stay as they are. If the wish is about a completely different subject, output a whole new page, starting with root.`
const LOOK = `You check one part of the page before Sophia talks about it. You get its statements and a picture of how it really looks on screen. The picture shows only this part. Say what is really there, then judge.
It is faulty when: something named in the statements is missing on screen, a label is unreadable, cut off, covered or crossed by a line, text and background have no contrast, an arrow points at nothing, shapes overlap where they should not, a chart hides the points that matter, a photo or drawn picture does not show what its caption says, the drawing contradicts its text, or a fact is wrong.
Taste, spacing and style are no fault. A grey picture slot that is still empty is no fault.
If it is faulty, give in "fix" only the statements that must change, each complete, in the same language and with the same names. Never put in a new SearchImage: when a picture is missing, take its slot out and arrange what is left so that no gap stays. Change nothing else. No SAY lines. Otherwise "fix" is null.`
const CHOOSE = `Someone explains something and needs one picture. You get the words it was searched with, the line of the page it belongs to, and numbered photos that were found, with their titles.
Choose the photo that clearly shows what the caption promises. Look at the photos themselves, titles can mislead. A picture that shows a related but different thing, the wrong detail or the wrong place is not good enough: then choose null.
"kind" is "real" when the picture must show one particular existing thing: a named building, place, person, work of art, product, event or species, or evidence such as a historical or medical picture. It is "scene" when any example would do, such as dough rising in a bowl.
If you choose null: "again" gives better English search words of two to five words for another try, and for a scene "draw" describes the picture to draw instead in one or two sentences: what must be visible, realistic, without any text in it. For a real thing "draw" is null.`
const PICTURE = `You look at a finished picture and say whether it shows what was asked for. Describe what is really there before you judge. It is not right when the thing asked for is missing, cut off, impossible or contradicts the caption, or when there is lettering in it. Taste and small differences are no reason to refuse it.`
const DECIDE = `Sophia talks with one person while both look at a page she wrote. Decide what the person's latest words ask for, using the page and the conversation, and call exactly one tool. Requests under "alreadyHandled" are done or running.
A question on a new subject is explain. A question about what is on the page that needs something more to be seen, or a wish to change it, is change_page. If it can be shown by moving a control that is already there, use move_controls. "Go on", "yes, continue" is go_on. "Wait", "stop", "hold on" is pause. If plain words are enough, or nothing is asked, use just_answer.`

const str = { type: 'string' }
const maybe = (description) => ({ type: ['string', 'null'], description })
const obj = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false })
const fn = (name, description, properties = {}) => ({ type: 'function', name, description, strict: true, parameters: obj(properties) })
const tools = [
  fn('explain', 'Write a new page that explains something. It replaces the page on screen.', { question: { type: 'string', description: 'the full question in one sentence, with everything the person said that matters for it' } }),
  fn('change_page', 'Add to or change the page on screen.', { wish: { type: 'string', description: 'what should be different or added, in one or two full sentences' } }),
  fn('move_controls', 'Move sliders, steps or choices that are on the page.', { set: { type: 'array', items: obj({ name: { type: 'string', description: 'the $variable' }, value: { type: ['string', 'number', 'boolean'] } }) }, say: { type: 'string', description: 'one short spoken sentence about what is seen then' } }),
  fn('go_on', 'Go on with the explanation where it stopped.'),
  fn('pause', 'Stop talking and wait.'),
  fn('just_answer', 'Nothing on the page changes; the voice answers by itself.', { fact: maybe('one short fact the voice should know to answer correctly, or null') }),
]

export function core({ key, charge = () => {}, guard = () => {} }) {
  const auth = { authorization: `Bearer ${key}` }
  const json = { ...auth, 'content-type': 'application/json' }
  const pay = (what, u) => {
    const d = u?.prompt_tokens_details ?? {}
    const cached = d.cached_tokens ?? 0
    const write = d.cache_write_tokens ?? 0
    charge(what, u ? ((u.prompt_tokens - cached - write) * PRICE.in + cached * PRICE.cached + write * PRICE.write + u.completion_tokens * PRICE.out) / 1e6 : 0.3)
  }
  const ask = (body, signal) => { guard(); return globalThis.fetch(`${API}/chat/completions`, { method: 'POST', headers: json, signal, body: JSON.stringify({ model: models.think, reasoning_effort: EFFORT, max_completion_tokens: 12000, ...body }) }) }
  const system = (...texts) => texts.map((content) => ({ role: 'system', content }))
  const user = (text, ...images) => ({ role: 'user', content: [{ type: 'text', text }, ...images.map(([url, detail]) => ({ type: 'image_url', image_url: { url, detail } }))] })
  /** One question with an answer in a fixed shape. */
  async function shaped(what, messages, schema, extra = {}) {
    const s = performance.now()
    const r = await ask({ messages, response_format: { type: 'json_schema', json_schema: { name: 'answer', strict: true, schema: obj(schema) } }, ...extra })
    const j = await r.json()
    if (!r.ok) throw new Error(`${what} ${r.status}: ${j.error?.message ?? 'refused'}`)
    pay(what, j.usage)
    return { ...JSON.parse(j.choices[0].message.content), ms: Math.round(performance.now() - s) }
  }
  async function image(path, headers, body) {
    guard()
    const r = await globalThis.fetch(`${API}/images/${path}`, { method: 'POST', headers, body })
    const j = await r.json()
    if (!r.ok) throw new Error(`picture ${r.status}: ${j.error?.message ?? 'refused'}`)
    const d = j.usage?.input_tokens_details ?? {}
    charge('draw', ((d.text_tokens ?? 0) * 5 + (d.image_tokens ?? 0) * 8 + (j.usage?.output_tokens ?? 1600) * 30) / 1e6)
    return Buffer.from(j.data[0].b64_json, 'base64')
  }

  return {
    /** Streams a page, or the changes to the page on screen. `word` gets the text as it comes. */
    async write({ conversation, question, page }, word, signal) {
      const messages = system(REPO, SPEAK)
      if (page) messages.push(...system(CHANGE))
      messages.push(user(`${conversation ? `What was said so far:\n${conversation}\n\n` : ''}${page ? `The page on screen:\n${page}\n\nThe wish: ${question}` : `Explain this: ${question}`}`))
      const r = await ask({ messages, stream: true, stream_options: { include_usage: true } }, signal)
      if (!r.ok) throw new Error(`write ${r.status}: ${(await r.json()).error?.message ?? 'refused'}`)
      let usage = null
      let buf = ''
      const dec = new TextDecoder()
      try {
        for await (const c of r.body) {
          buf += dec.decode(c, { stream: true })
          const lines = buf.split('\n')
          buf = lines.pop()
          for (const l of lines) {
            if (!l.startsWith('data: {')) continue
            const e = JSON.parse(l.slice(6))
            if (e.usage) usage = e.usage
            const t = e.choices?.[0]?.delta?.content
            if (t) word(t)
          }
        }
      } finally {
        pay(page ? 'change the page' : 'write the page', usage)
      }
    },
    look: ({ part, statements, picture, errors, question }) => shaped('look at a part', [...system(REPO, LOOK), user(`Question: ${question}\nPart: ${part}\nIts statements:\n${statements}${errors?.length ? `\n\nThe page reports: ${errors.join('; ')}` : ''}`, [picture, 'high'])],
      { seen: { type: 'string', description: 'what is really there, in one or two short sentences' }, ok: { type: 'boolean' }, problem: maybe('what is wrong, in one short sentence, or null'), fix: maybe('the changed statements, or null') }),
    choose: ({ query, line, question, found }) => shaped('choose a photo', [...system(CHOOSE), user(`The explanation answers: ${question}\nSearched with: ${query}\nThe line it belongs to: ${line}\n\nFound:\n${found.map((f, i) => `${i + 1}. ${f.title}`).join('\n') || 'nothing'}`, ...found.map((f) => [f.data, 'low']))],
      { seen: { type: 'string', description: 'what the best photos really show, in one sentence' }, choice: { type: ['integer', 'null'] }, kind: { type: 'string', enum: ['real', 'scene'] }, again: maybe('better search words, or null'), draw: maybe('what to draw instead, or null') }),
    draw: (words) => image('generations', json, JSON.stringify({ model: models.draw, prompt: `${words} A realistic photograph-like picture for an explanation. No text, letters or numbers anywhere.`, size: '1536x1024', quality: 'medium', output_format: 'jpeg', output_compression: 90 })),
    right: ({ words, line, picture }) => shaped('look at a drawing', [...system(PICTURE), user(`Asked for: ${words}\nThe line it belongs to: ${line}`, [picture, 'high'])], { seen: str, ok: { type: 'boolean' }, problem: maybe('what is wrong, or null') }),
    /** What the latest words ask for. */
    async decide({ conversation, page, state, handled, view }) {
      const s = performance.now()
      guard()
      // Tools together with reasoning are only served by the Responses endpoint.
      const r = await globalThis.fetch(`${API}/responses`, { method: 'POST', headers: json, body: JSON.stringify({ model: models.think, reasoning: { effort: EFFORT }, store: false, instructions: DECIDE, tools, tool_choice: 'required', parallel_tool_calls: false, input: [{ role: 'user', content: [{ type: 'input_text', text: `Conversation:\n${conversation}\n\nThe page:\n${page || 'empty'}\n\nIts controls now: ${JSON.stringify(state)}\nalreadyHandled: ${JSON.stringify(handled)}` }, ...(view ? [{ type: 'input_image', image_url: view, detail: 'low' }] : [])] }] }) })
      const j = await r.json()
      if (!r.ok) throw new Error(`decide ${r.status}: ${j.error?.message ?? 'refused'}`)
      const u = j.usage
      pay('decide', u && { prompt_tokens: u.input_tokens, completion_tokens: u.output_tokens, prompt_tokens_details: u.input_tokens_details })
      const c = j.output.find((o) => o.type === 'function_call')
      if (!c) throw new Error('decide: no decision came back')
      return { ms: Math.round(performance.now() - s), name: c.name, args: JSON.parse(c.arguments) }
    },
    /** Starts the voice. Returns the answer the browser needs. */
    async voice(sdp) {
      guard()
      const r = await globalThis.fetch(`${API}/live/sessions`, { method: 'POST', headers: json, body: JSON.stringify({ session, transport: { type: 'webrtc', sdp } }) })
      const j = await r.json()
      if (!r.ok) throw new Error(`voice ${r.status}: ${j.error?.message ?? 'refused'}`)
      return j
    },
  }
}

const session = {
  model: models.voice,
  instructions: `You are Sophia, a warm, calm companion who explains things. You and one person look at the same page. You see it as live video, exactly the part of it that they see.
When the person asks you to explain something, asks for something to be shown, or wants the page changed, say one short sentence that you are putting it on the page, and delegate. Do not start explaining yet: the page is being written, and you get your lines one at a time.
A line comes as "Say now: …". Say its thought in your own words, in one or two short sentences, then stop and wait for the next line. Never go ahead of your lines and never repeat one.
Speak only about what you were told is on the page or what you see on it now. Never say that something is there, ready, fixed or changed before you were told so. If the person says something is wrong or missing, believe them, look again, say plainly what you see, and delegate.
If the person interrupts, stop, answer in one or two sentences if plain words are enough, and otherwise delegate. Also delegate when they ask you to go on, wait or go back.
When you are told that the explanation is finished, ask in one short sentence whether it is clear, and wait. Never fill silence. Do not mention lines, tools, models, video or delegation.`,
  audio: { output: { voice: 'marin' } },
  delegation: { type: 'client', acknowledgement_delay_ms: 600 },
}
