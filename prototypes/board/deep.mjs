// Everything that asks a model something: write a view, look at a part of it, choose or draw a picture, understand a request.
// The key is read by the caller and passed in. It never reaches the page.
import { readFileSync } from 'node:fs'
const API = process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1'
// Astra writes what the person reads and hears. Sol reads sources, looks and repairs. Luna picks from fixed choices through Decisions.
export const models = { write: 'gpt-6.3-astra', check: process.env.CHECK ?? 'gpt-6.2-sol', find: 'gpt-6.1-terra', decide: 'gpt-6-luna', draw: 'gpt-image-2.6-flare', voice: 'gpt-live-1.2' }
const EFFORT = process.env.EFFORT ?? 'medium'
// Dollars per million tokens. Decisions charges nothing for its answers.
const PRICE = { 'gpt-6.3-astra': { in: 8, cached: 0.4, write: 10, out: 40 }, 'gpt-6.2-sol': { in: 2, cached: 0.1, write: 2.5, out: 10 }, 'gpt-6.1-terra': { in: 1, cached: 0.05, write: 1.25, out: 5 }, 'gpt-6-luna': { in: 0.1, cached: 0.01, write: 0.125, out: 0 } }

// The repo's own instructions, word for word. What Sophia needs on top comes after them, so the long part is stored and reread cheaply.
const REPO = readFileSync(new URL('./repo-prompt.txt', import.meta.url), 'utf8')
const SPEAK = `You are Sophia. You explain something to one person while you both look at this page, and you talk them through it by voice. The page is written in the language above; what you say goes into comment lines between its statements:
// SAY {"part":"cycle","say":"First the heart relaxes and fills with blood.","set":{"$phase":"0"}}

- A topic is explained slowly, in steps. The first page is the overview; after it the person decides whether to go deeper, and then gets one part of the topic at a time, each on a page of its own. The request says which one to write.
- "Overview": the whole topic from above, so that the person knows what it is, what belongs to it and how it hangs together. It answers the question, names the main things and stays out of the details of any one of them: those come later, so do not squeeze them in. For a narrow question the overview is simply its answer. Its interactive figure shows the whole at work: one thing followed through the main stations from start to end, or the whole in two states. The inside of one station, such as the bytes of a message, belongs to a later part.
- "One part": only that part of the topic, and now properly: how it works inside, why it is so, an example or a number, what goes wrong. The person has seen the pages listed as already explained: build on them, use the same names, do not introduce the topic again and do not show the same drawing again; a diagram zooms into what was one box before. Leave the other parts of the plan to their own pages.
- "Comparison": the person knows the subjects already and wants to see how they differ. Say in the first part which one difference matters most, for whom, and when one would take the one or the other. The diagram shows both in one drawing, side by side in the same layout and with the same words, so that what is equal stands at the same height and is quiet, and only what differs has the accent colour. The interactive figure plays one and the same case through both at once. Compare only on points on which the notes say something about each; where one side is not known, say so. Which subjects are meant follows from the person's words and from what was said last; “before” is the one that was explained earlier. Its NEXT line has a plan only when a difference is worth a page of its own.
- If other subjects are listed as explained elsewhere, they have pages of their own. This topic stands for itself: its title, its figures and its plan are about this subject only. One sentence may say how it relates to the one before, when that helps.
- After everything else, as the very last line, comes the offer. In an overview it also holds the plan: the parts the topic falls into, in the order that makes them easiest to follow, each with a title of two to five words and the one question it answers. Two to four parts for an everyday topic, three to five for a technical one; none, when the overview already says all there is. Every part must be worth a page of its own.
// NEXT {"plan":[{"title":"The valves","about":"What keeps the blood from flowing back?"},{"title":"Pressure and flow","about":"How much passes when a vessel gets narrower?","try":true}],"say":"That was the whole round trip. Shall we go deeper? I would start with the valves, and what keeps the blood from flowing back."}
  At most one part of a plan has "try":true. It gets no page: Sophia builds a small 3D model for it that the person operates, beginning with a guess. When something in the topic moves, flows, heats, balances or decides, as in machines, the body, nature, traffic, money or processes, one part nearly always has it: take the one where moving something, looking inside or seeing depth helps most, and where a cause and an effect can be computed from two to four values, such as timing, flow, load, order, distance or a trade-off. History, opinions, products and code never have one. When the part that is offered next has it, "say" asks whether to build a small 3D model of it to try, about three minutes, or to just explain it.
  On the page of one part it has only "say". "say" offers the next part by name, in one or two warm sentences with a question, so that yes is enough to start it. After the last part, or without a plan, it says that this was all of it and asks if anything is still open. Vary the words from page to page.
- The request says how deep to go. "Everyday" is three parts of the page, together 100 to 200 written words, and six to nine short SAY lines. "Technical" is four parts, together 220 to 380 written words, and nine to thirteen SAY lines of two to four sentences each. An overview stays near the lower number of words, and a technical overview has eight to ten SAY lines. In a technical one: name the real components, protocols, formats, numbers and file names, say why it is built this way, what happens when something fails, and what is not known. What does not fit in the written words is said in the SAY lines. Do not water it down and do not repeat yourself.
- If notes from the sources are given, everything you say about that subject comes from them. Say on the page, briefly, what they could not confirm. No citations or links in the text; the app lists what was read.
- A page is a rhythm of seeing and reading: a few words, a visual, a few words, another kind of visual, a few words. It is more visual than text, and never two visuals in a row without words between them. There are two kinds of visuals, and an answer balances them:
  - A diagram stands still and shows how parts belong together. At most ONE in an answer.
  - An interactive figure lets the person do something and see what follows, for ONE idea: play a process step by step, drag a slider that changes the drawing or the chart, switch between two states, break something and watch what happens. It is a drawing or a chart, made for this question, and the control changes the drawing itself: things move, grow, light up, fill, break off or appear. A control that only swaps words is not one.
- "Technical": one diagram in the second part, then one interactive figure in the third part that brings the most important mechanism of that diagram to life, such as one message travelling, a buffer filling, or a connection failing and recovering. The fourth part is words, or a second interactive figure if there is another idea worth trying.
- "Everyday": one interactive figure in the second part. The third part has another kind of visual if it adds something new, such as real photos, a small chart or a still drawing; otherwise words.
- Two visuals never show the same thing. No tables, code excerpts, file trees, badges, icon rows, statistics or text in cards; one short code excerpt or small table only when the person asks for exact values.
- Every part has a Title. In a part with a visual, one Text of one or two sentences comes before it and says what to look at or try, and one Text of two or three sentences after it says what it means. In a part of words, one or two Texts of two to four full sentences.
- An interactive figure is drawn 760 wide and 260 to 380 high, as wide as a diagram, with text of at least 13. It shows the cause and its effect side by side, not only the result: for the phases of the moon, sun, orbit and earth beside the moon as we see it. One control directly above or below it drives everything, and it starts in a telling state, never in an empty or dark one. Two to five steps or one slider; big shapes, few labels, the moving thing in the accent colour, everything else quiet. Every step is right on its own, and labels stay readable in each.
- root is a Col of named parts and nothing else. The first part, named intro, is only a Title and one Text of two to four sentences that already answers the question.
- Write root first. Then, part after part in that order: every statement and $variable the part needs, then its SAY lines. A SAY line must never come before something it needs.
- "part" is the name of the part you talk about, always a direct child of root. "set" is optional: it moves controls of the page just before you say the line. Only use $variables of the page, with values their control accepts. When a drawing has steps or states, give one SAY line for each of them with its "set", also for the one it starts in, and let the drawing itself change with it. For a slider, one line for each telling value. The person can press the control themselves at any time and then hears the line of that state on its own, so each one says what is seen now and why, and never “next” or “as we just saw”.
- "say" is spoken: warm and plain sentences without markdown. It adds the thought behind what is seen and does not read the page aloud. The first part gets one or two SAY lines, never more, that carry the whole idea by themselves and do not refer to a drawing: the person should soon be looking at the first visual.
- The person can also press the things in a drawing. After the last part, just before NEXT, comes one line for each box of the diagram and for each main named thing in the other drawings, at most 12 in all: what it is, what it does here and one thing worth knowing that is not written on the page, in one or two spoken sentences. "box" is the name exactly as it is written in the drawing, so every such thing has its name written in it or right beside it.
// BOX {"part":"parts","box":"Left atrium","say":"The left atrium takes in the fresh blood from the lungs. It is only a short stop: the chamber below does the heavy work."}
- @Find takes exactly three arguments: list, field name, value. Names with an underscore in Text, Caption or ListItem always stand in backticks, otherwise the underscore disappears.
- No quiz on the page, no summary part that repeats. The offer to go deeper stands only in the NEXT line, never on the page or in a SAY line.
- How something is built, connected or passed on is shown as one real diagram in one Svg, never as a stack of text boxes or cards with arrow icons between them. Rules for diagrams: at most 12 boxes; leave out what does not carry the answer. Decide the reading direction and the rows first, then place everything on a grid of 4. A box holds a name, what it does in a few words and, small, its technology or file. Group what belongs together in a light zone with a small heading. One or two boxes carry the accent colour, all others stay quiet. Lines run only horizontally and vertically, leave a box at a right angle, never pass behind another box and never share a stretch; two lines at one side of a box keep 12 units between them. Every line has a short label with the protocol or the data, beside the line with a free gap of 6. Answers and optional paths are dashed. A key at the bottom explains colours and dashes. Smallest text is 10 in a drawing 360 wide, or 11 in one 760 wide; a technical diagram uses the full width of 760.
- When the answer is about messages between several parties over time, that one diagram is a sequence diagram: parties on top, one arrow for each message downwards, phases as bands, and the failure path in its own band.
- In every drawing labels have free room: no line, arrow or shape runs through them, and they contrast with what is behind them. Arrowheads end just before the thing they point at. Charts fit without scrolling: at most 12 points along the axis.
- SearchImage finds a photo, and when none fits an everyday scene the page draws it. Use it only for what a thing really looks like. Its caption names what must be visible.
- Map and MapMarker are not available here.
- Facts must be right. Do not assume a currency, country or person that was not named: say it in neutral words or name the assumption.`
const CHANGE = `The page below is already on screen and the person wants something else. Change that same page instead of writing a new one. Begin with two SAY lines that already answer in words, with "part" a part that is on screen and stays: they are spoken while the change is being made. Then output only the statements that are new or different, each complete, then one to three SAY lines for what changed, and BOX lines for things in a drawing that are new. No NEXT line. If a part is added, also output root again with it. Statements you leave out stay as they are. If the wish is about a completely different subject, output a whole new page, starting with root.`
const LOOK = `You check one part of the page before Sophia talks about it. You get its statements and a picture of how it really looks on screen. The picture shows only this part. Say what is really there, then judge.
It is faulty when: something named in the statements is missing on screen, a label is unreadable, cut off, covered or crossed by a line, text and background have no contrast, an arrow points at nothing, shapes overlap where they should not, a chart hides the points that matter, a photo or drawn picture does not show what its caption says, the drawing contradicts its text, or a fact is clearly wrong. When the picture shows several steps of a figure, the drawing itself must differ between them and be right in each. Look closely at every label in a drawing, one after the other: does a line, an arrow or the edge of a box or zone touch it? Never ask for more visuals.
Taste, spacing and style are no fault, nor are two lines of a chart that lie on each other because their values are equal. A grey picture slot that is still empty is no fault.
If it is faulty, give the smallest repair in "edits": each replaces a short piece of the statements, copied exactly and long enough to occur only once, with a new piece in the same language. Move, shorten or recolour only what is wrong; never write a statement again as a whole. Usually one to six edits are enough. Never put in a new SearchImage: when a picture is missing, take its slot out and arrange what is left so that no gap stays. Never leave something out only because it is not defined yet. Change nothing else. No SAY lines. Otherwise "edits" is empty.`
const CHOOSE = `Someone explains something and needs one picture. You get the words it was searched with, the line of the page it belongs to, and numbered photos that were found, with their titles.
Choose the photo that clearly shows what the caption promises. Look at the photos themselves, titles can mislead. A picture that shows a related but different thing, the wrong detail or the wrong place is not good enough: then choose null.
"kind" is "real" when the picture must show one particular existing thing: a named building, place, person, work of art, product, event or species, or evidence such as a historical or medical picture. It is "scene" when any example would do, such as dough rising in a bowl.
If you choose null: "again" gives better English search words of two to five words for another try, and for a scene "draw" describes the picture to draw instead in one or two sentences: what must be visible, realistic, without any text in it. For a real thing "draw" is null.`
const PICTURE = `You look at a finished picture and say whether it shows what was asked for. Describe what is really there before you judge. It is not right when the thing asked for is missing, cut off, impossible or contradicts the caption, or when there is lettering in it. Taste and small differences are no reason to refuse it.`
/** What a model service answered. An error page is no JSON, and then only the status counts. */
export const answerOf = async (r) => { try { return JSON.parse(await r.text()) } catch { return {} } }

const LONGEST = 16000 // tokens of one page or change, with the thinking
const str = { type: 'string' }
const maybe = (description) => ({ type: ['string', 'null'], description })
const obj = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false })

export function deep({ key, charge = () => {}, hold = () => () => {} }) {
  // `hold` keeps a likely amount back until the real one is known, or refuses when it no longer fits under the limit. It returns what gives it free.
  const auth = { authorization: `Bearer ${key}` }
  const json = { ...auth, 'content-type': 'application/json' }
  const pay = (what, u, model) => {
    const p = PRICE[model]
    const d = u?.prompt_tokens_details ?? {}
    const cached = d.cached_tokens ?? 0
    const write = d.cache_write_tokens ?? 0
    if (u) what += ` (${u.prompt_tokens} in, ${cached} of them cached, ${u.completion_tokens} out)`
    charge(what, u ? ((u.prompt_tokens - cached - write) * p.in + cached * p.cached + write * p.write + u.completion_tokens * p.out) / 1e6 : 0.3)
  }
  const usage = (u) => u && { prompt_tokens: u.input_tokens, completion_tokens: u.output_tokens ?? 0, prompt_tokens_details: u.input_tokens_details }
  const ask = (body, signal) => globalThis.fetch(`${API}/chat/completions`, { method: 'POST', headers: json, signal, body: JSON.stringify({ model: models.check, prompt_cache_key: 'sophia-explains', reasoning_effort: EFFORT, max_completion_tokens: 12000, ...body }) })
  const system = (...texts) => texts.map((content) => ({ role: 'system', content }))
  const user = (text, ...images) => ({ role: 'user', content: [{ type: 'text', text }, ...images.map(([url, detail]) => ({ type: 'image_url', image_url: { url, detail } }))] })
  /** One question with an answer in a fixed shape. */
  async function shaped(what, messages, schema, extra = {}) {
    const s = performance.now()
    const free = hold(0.03)
    try {
      const r = await ask({ messages, response_format: { type: 'json_schema', json_schema: { name: 'answer', strict: true, schema: obj(schema) } }, ...extra })
      const j = await answerOf(r)
      if (!r.ok) throw new Error(`${what} ${r.status}: ${j.error?.message ?? 'refused'}`)
      pay(what, j.usage, models.check)
      const said = j.choices?.[0]?.message?.content
      if (!said) throw new Error(`${what}: the model gave no answer`)
      return { ...JSON.parse(said), ms: Math.round(performance.now() - s) }
    } finally { free() }
  }
  /** One streamed answer. */
  async function stream(body, signal, on, what, extra = () => 0) {
    let free
    if (body.model === models.write) {
      // A page may be as long as what is left pays for. An ordinary one needs about 6,000 tokens with the thinking.
      const most = (tokens) => 0.12 + (tokens * PRICE[body.model].out) / 1e6
      try { free = hold(most(LONGEST)) } catch { free = hold(most(LONGEST / 2)); body.max_output_tokens = LONGEST / 2 }
    } else free = hold(0.1)
    let r
    try {
      r = await globalThis.fetch(`${API}/responses`, { method: 'POST', headers: json, signal, body: JSON.stringify({ store: false, stream: true, prompt_cache_key: 'sophia-explains', ...body }) })
      if (!r.ok) throw new Error(`${what} ${r.status}: ${(await answerOf(r)).error?.message ?? 'refused'}`)
    } catch (e) { free(); throw e }
    let u = null
    let whole = false
    let heard = 0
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
          if (['response.completed', 'response.incomplete'].includes(e.type)) { u = e.response.usage; whole = e.type === 'response.completed' }
          else if (e.type === 'response.failed' || e.type === 'error') throw new Error(`${what}: ${e.response?.error?.message ?? e.message ?? 'failed'}`)
          else {
            heard += e.delta?.length ?? 0
            on(e)
          }
        }
      }
    } finally {
      free()
      if (extra()) charge('search the web', extra())
      // A page that was given up never says what it cost: estimate it from what had arrived, on the high side.
      pay(u ? what : `${what}, given up, estimated`, u ? usage(u) : { prompt_tokens: 14000, completion_tokens: Math.round(heard / 3) + 800 }, body.model)
    }
    if (!whole) throw new Error(`${what}: the answer broke off in the middle`)
  }
  async function image(path, headers, body) {
    const free = hold(0.07)
    try {
      const r = await globalThis.fetch(`${API}/images/${path}`, { method: 'POST', headers, body })
      const j = await answerOf(r)
      if (!r.ok) throw new Error(`picture ${r.status}: ${j.error?.message ?? 'refused'}`)
      const d = j.usage?.input_tokens_details ?? {}
      charge('draw', ((d.text_tokens ?? 0) * 5 + (d.image_tokens ?? 0) * 8 + (j.usage?.output_tokens ?? 1600) * 30) / 1e6)
      return Buffer.from(j.data[0].b64_json, 'base64')
    } finally { free() }
  }

  return {
    /** Astra streams a page, or the changes to the page on screen. `word` gets the text as it comes. */
    async write({ conversation, question, view, page, depth = 'everyday', notes, topic, room, picture, kind, elsewhere }, word, signal) {
      const what = topic ? `Write: One part\nThe topic: ${topic.title}\nThe plan: ${topic.plan.map((p) => `${p.title} (${p.about})${p.done ? ', already explained' : ''}`).join('; ')}\n\nAlready explained:\n${topic.told}\n\nThe part to write now: ${topic.part.title}. ${topic.part.about}\nThe person's words: ${question}\nAfter this one: ${topic.after ? `the next part is “${topic.after.title}”: ${topic.after.about}` : 'nothing is left, this was the last part'}` : `Write: ${kind ?? 'Overview'}\n${kind === 'Comparison' ? 'The person asks' : 'Explain this'}: ${question}${elsewhere ? `\n\nExplained elsewhere on the board:\n${elsewhere}` : ''}`
      // The long instructions never change, so they are stored after the first question and reread for a twentieth of the price.
      const fixed = { role: 'developer', content: [{ type: 'input_text', text: `${REPO}\n\n${SPEAK}`, prompt_cache_breakpoint: { mode: 'explicit' } }] }
      const input = [fixed, ...(page ? [{ role: 'developer', content: CHANGE }] : []), { role: 'user', content: [{ type: 'input_text', text: `${conversation ? `What was said so far:\n${conversation}\n\n` : ''}${notes ? `Notes from the sources:\n${notes}\n\n` : ''}${page ? `The page on screen:\n${page}\n\n${view ? `${view} When the wish does not say where, it is about that section.\n\n` : ''}The wish: ${question}` : `${what}\nDepth: ${depth === 'technical' ? 'Technical' : 'Everyday'}`}${room ? `\n\nAlso in the room is a board with design directions: ${room}. ${picture ? 'The picture they were looking at is attached. If the question is about it or about design work like it, explain with what can really be seen there; otherwise leave it out.' : ''} If the topic came up out of that work, the offer in NEXT may name going back to the board as the other choice.` : ''}` }, ...(picture ? [{ type: 'input_image', image_url: picture, detail: 'low' }] : [])] }]
      await stream({ model: models.write, reasoning: { effort: EFFORT }, max_output_tokens: LONGEST, prompt_cache_options: { mode: 'explicit' }, input }, signal, (e) => { if (e.type === 'response.output_text.delta') word(e.delta) }, page ? 'change the page' : 'write the page')
    },
    /** Photos from the open web, for things Wikimedia has none of, such as products. */
    async images(words) {
      const free = hold(0.05)
      try {
        const r = await globalThis.fetch(`${API}/responses`, { method: 'POST', headers: json, body: JSON.stringify({ model: models.find, reasoning: { effort: 'low' }, store: false, max_output_tokens: 600, tools: [{ type: 'web_search', search_context_size: 'low', search_content_types: ['image', 'text'], image_settings: { max_results: 6, caption: true } }], tool_choice: 'required', max_tool_calls: 1, include: ['web_search_call.results'], input: `Find photos of: ${words}. Prefer the maker's own pictures. Then answer only: done.` }) })
        const j = await answerOf(r)
        if (!r.ok) throw new Error(`photos ${r.status}: ${j.error?.message ?? 'refused'}`)
        const u = j.usage
        charge('search the web', 0.02)
        pay('find photos', usage(u), models.find)
        return j.output.filter((o) => o.type === 'web_search_call').flatMap((o) => o.results ?? []).filter((x) => x.image_url).map((x) => ({ title: x.caption ?? words, thumb: x.thumbnail_url ?? x.image_url, page: x.source_website_url, credit: URL.canParse(x.source_website_url) ? `Photo: ${new URL(x.source_website_url).hostname.replace(/^www\./, '')}` : 'Photo from the web' }))
      } finally { free() }
    },
    async look({ part, statements, picture, errors, question }) {
      const r = await shaped('look at a part', [...system(REPO, LOOK), user(`Question: ${question}\nPart: ${part}\nIts statements:\n${statements}${errors?.length ? `\n\nThe page reports: ${errors.join('; ')}` : ''}`, [picture, 'high'])],
        { seen: { type: 'string', description: 'what is really there, in one or two short sentences' }, ok: { type: 'boolean' }, problem: maybe('what is wrong, in one short sentence, or null'), edits: { type: 'array', items: obj({ old: { type: 'string', description: 'a piece of the statements, copied exactly, that occurs once' }, new: { type: 'string', description: 'what stands there instead' } }) } })
      const { edits, ...rest } = r
      return { ...rest, ...mend(statements, r.ok ? [] : edits) }
    },
    choose: ({ query, line, question, found }) => shaped('choose a photo', [...system(CHOOSE), user(`The explanation answers: ${question}\nSearched with: ${query}\nThe line it belongs to: ${line}\n\nFound:\n${found.map((f, i) => `${i + 1}. ${f.title}`).join('\n') || 'nothing'}`, ...found.map((f) => [f.data, 'low']))],
      { seen: { type: 'string', description: 'what the best photos really show, in one sentence' }, choice: { type: ['integer', 'null'] }, kind: { type: 'string', enum: ['real', 'scene'] }, again: maybe('better search words, or null'), draw: maybe('what to draw instead, or null') }),
    draw: (words) => image('generations', json, JSON.stringify({ model: models.draw, prompt: `${words} A realistic photograph-like picture for an explanation. No text, letters or numbers anywhere.`, size: '1536x1024', quality: 'medium', output_format: 'jpeg', output_compression: 90 })),
    right: ({ words, line, picture }) => shaped('look at a drawing', [...system(PICTURE), user(`Asked for: ${words}\nThe line it belongs to: ${line}`, [picture, 'high'])], { seen: str, ok: { type: 'boolean' }, problem: maybe('what is wrong, or null') }),
  }
}

/** Puts small repairs into the statements. A piece that is not there exactly once is left alone. */
export function mend(statements, edits) {
  let out = statements
  let missed = 0
  for (const e of edits) {
    if (e.old && out.split(e.old).length === 2) out = out.replace(e.old, () => e.new)
    else missed++
  }
  return { fix: out === statements ? null : out, edits: edits.length, missed }
}
