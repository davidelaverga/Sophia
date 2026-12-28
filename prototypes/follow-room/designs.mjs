// The board: understand what should happen to the pictures, draw, find the parts of a picture, change parts, look at the result.
// The key is read by the caller and passed in; it never reaches the browser.
import { answerOf } from './core.mjs'

const API = 'https://api.openai.com/v1'
const models = { draw: 'gpt-image-2.6-flare', act: 'gpt-6.2-sol', see: 'gpt-6.2-sol' }

const str = { type: 'string' }
const num = { type: 'number' }
const list = (items, description) => ({ type: 'array', items, ...(description && { description }) })
const obj = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false })
const fn = (name, description, properties = {}) => ({ type: 'function', name, description, strict: true, parameters: obj(properties) })
const box = { x0: num, y0: num, x1: num, y1: num }
const tools = [
  fn('draw_pictures', 'Draw new pictures. They are added to the board; nothing on it is replaced. One entry for each picture asked for: one, unless the person asks for more.', {
    pictures: list(obj({
      title: { type: 'string', description: 'two to four plain words' },
      description: { type: 'string', description: 'one or two sentences: what is in the picture, how it is framed, and its style' },
      like: { type: ['string', 'null'], description: 'the letter of the picture this is a variation of, or null for a fresh picture' },
    })),
  }),
  fn('change_parts', 'Change one or several parts of one picture, in place. Each part is worked on at the same time as the others and everything else stays exactly as it is. Also for adding something to a spot or removing something.', {
    letter: str,
    changes: list(obj({
      part: { type: 'string', description: 'the name of the part, exactly as listed if it is listed' },
      ...box,
      change: { type: 'string', description: 'what should be there now, in one full sentence' },
    }), 'one entry for each part'),
  }),
  fn('change_whole_picture', 'Change something that touches the whole picture in place, such as its style, time of day or colours overall.', { letter: str, change: str }),
  fn('take_back', 'Undo finished changes, or stop changes that are still being made.', { letter: str, parts: list(str, 'names of the changed parts; empty means the latest change') }),
  fn('show', 'Show one picture large, or all of them side by side.', { letter: { type: ['string', 'null'], description: 'null shows all' } }),
  fn('remove_pictures', 'Take pictures off the board.', { letters: list(str) }),
  fn('nothing_to_do', 'Nothing on the board should change.', { why: str }),
]
const ACT = `You act on a board of pictures while a person talks with Sophia. Choose the tools for what the person asked in their latest words, using the state of the board. You also get a picture of what is on the stage of the room now, the board or a page that explains a topic, and, when one picture is shown large, that picture by itself.
When they ask for directions, ideas or options without a number, draw three. Directions differ in the idea, not only in colour: each has its own thought, style and mood, and a title that says it. Describe a logo as a flat, simple mark on a plain ground, and never ask for words in a picture unless the person named them; then give them in quotation marks.
Every picture is landscape, three to two, so never ask for another format. For a cover, a poster or packaging, describe a calm, empty area where words can go later. Do not call it a masthead, headline or title in the description: the picture would then come with invented words.
When a picture should show something that was explained in the room, take it from the conversation and from the page, and describe its look correctly.
Do only what is new: requests under "alreadyHandled" are done or running.
"This", "that" and "here" mean, in this order: what is under "selected", then what is under "pointedAt" (latest last, so two different "this" in one sentence follow that order).
If there are notes from reading, the directions build on what is really used in that field, and each takes up something else from them.
When a change to the same place is still under "beingChanged", your new one replaces it: put everything they want there into one change, the earlier wish included. When they want several things changed in one picture, put them all in one change_parts call, one entry for each part. A change to part of a picture is never a new picture; a variation or another version is a new picture with "like" set.
Boxes run from 0 to 1 within that single picture, left to right and top to bottom. For a listed part, copy its box; if part of it is cut off or missing, or the change makes it larger, give a larger box with room for all of it. For anything else, look at the picture and give a tight box around all of it, with its shadow. To add something, give the box of the empty spot where it should go, large enough for it.
If they take back or correct a change that is still being made, use change_parts again for that part with the corrected wish; it replaces the first one. Use take_back only when they want it undone or stopped.
If no letter is named, they mean the picture shown large, or else the one they talked about last.`

const CHECK = `You look at a finished picture and say whether it shows what was asked for. Describe what is really there before you judge. When the place that was changed has words in it, such as tabs, buttons or a title, read out every one of them in "seen".
It is not right when the thing asked for is missing or still as before, is cut off by a hard edge, sits in the wrong place, appears twice, or was asked to go and is still there. Look closely at tops, tips and edges.
It is also not right when it shows words, logos or brand names that nobody asked for.
For a picture that is all new, the idea counts: a detail of the layout, a number or a count that differs from the description is no fault.
Taste, style, its landscape format, things that run out of the frame on purpose and small differences are no reason to refuse it.`

export function designs({ key, charge = () => {}, hold = () => () => {} }) {
  const auth = { authorization: `Bearer ${key}` }
  const json = { ...auth, 'content-type': 'application/json' }
  async function post(path, body) {
    const free = hold(0.03) // kept back until the real cost is known
    try {
      const r = await globalThis.fetch(`${API}/${path}`, { method: 'POST', headers: json, body: JSON.stringify(body) })
      const j = await answerOf(r)
      if (!r.ok) throw new Error(`${path} ${r.status}: ${j.error?.message ?? 'refused'}`)
      return j
    } finally { free() }
  }
  /** The words of an answer. A refusal has none, and then nobody has checked anything. */
  const words = (j) => {
    const text = j.output?.flatMap((o) => o.content ?? []).find((c) => c.type === 'output_text')?.text
    if (!text) throw new Error('the model gave no answer')
    return JSON.parse(text)
  }
  /** Dollars for a GPT-6.2 Sol answer, counting everything read as newly stored, the dearest case. */
  const textUsd = (u) => (u.input_tokens * 2.5 + u.output_tokens * 10) / 1e6

  /** One picture, streamed. `look` is called with each early look. */
  async function picture(path, body, headers, look) {
    const free = hold(0.07)
    let usd = 0 // what it costs as far as is known: a picture that breaks off says nothing, so then it is what one usually costs
    try {
      const s = performance.now()
      const r = await globalThis.fetch(`${API}/images/${path}`, { method: 'POST', headers, body })
      if (!r.ok) throw new Error(`images ${r.status}: ${(await r.text()).slice(0, 300)}`)
      usd = 0.055
      let buf = ''
      let done = null
      const dec = new TextDecoder()
      for await (const c of r.body) {
        buf += dec.decode(c, { stream: true })
        let i
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const data = buf.slice(0, i).split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('')
          buf = buf.slice(i + 2)
          if (!data || data === '[DONE]') continue
          const e = JSON.parse(data)
          const ms = Math.round(performance.now() - s)
          if (e.type?.endsWith('partial_image')) look?.({ ms, b64: e.b64_json })
          else if (e.type?.endsWith('.completed')) done = { ms, b64: e.b64_json, usage: e.usage }
          else if (e.type === 'error' || e.error) throw new Error(`images: ${e.error?.message ?? e.message ?? 'failed'}`)
        }
      }
      if (!done) throw new Error('images: no finished picture came back')
      const d = done.usage?.input_tokens_details ?? {}
      if (done.usage) usd = ((d.text_tokens ?? 0) * 5 + (d.image_tokens ?? 0) * 8 + done.usage.output_tokens * 30) / 1e6
      return done
    } finally {
      free()
      if (usd) charge(`picture ${path}`, usd)
    }
  }
  // JPEG keeps both directions about ten times smaller than PNG, which matters with several at once on a home network.
  const out = { size: '1536x1024', quality: 'medium', complexity: 'low', output_format: 'jpeg', output_compression: 95, stream: true, partial_images: 1 }
  const fresh = (prompt, look) => picture('generations', JSON.stringify({ model: models.draw, prompt, ...out }), json, look)
  function from(jpeg, prompt, look) {
    const f = new FormData()
    for (const [k, v] of Object.entries({ model: models.draw, prompt, ...out })) f.append(k, String(v))
    f.append('image', new Blob([jpeg], { type: 'image/jpeg' }), 'image.jpg')
    return picture('edits', f, auth, look)
  }
  const percent = (n) => `${Math.round(n * 100)}%`

  return {
    /** What the latest words ask for, as named actions. */
    async act({ conversation, latest, board, views, notes }) {
      const s = performance.now()
      const j = await post('responses', {
        model: models.act, reasoning: { effort: 'medium' }, tool_choice: 'required', tools, instructions: ACT,
        input: [{ role: 'user', content: [
          { type: 'input_text', text: `Conversation so far:\n${conversation}\n\nTheir latest words: “${latest}”${notes ? `\n\nWhat was just read up on for this:\n${notes}` : ''}\n\nThe board now: ${JSON.stringify(board)}` },
          ...views.map((image_url) => ({ type: 'input_image', image_url, detail: 'high' })),
        ] }],
      })
      charge('work out the change', textUsd(j.usage))
      return { ms: Math.round(performance.now() - s), actions: j.output.filter((o) => o.type === 'function_call').map((c) => ({ name: c.name, args: JSON.parse(c.arguments) })) }
    },
    draw: (what, look) => fresh(`${what} Landscape format. No words, letters, logos or brand names anywhere, except words given above in quotation marks.`, look),
    vary: (jpeg, what, look) => from(jpeg, `Make a variation of this picture. Keep its style and what makes it recognisable. ${what}`, look),
    whole: (jpeg, change, look) => from(jpeg, `${change} Keep the same scene, composition and framing.`, look),
    /** Asks for the change in words only. The page joins the result, so nothing outside the area can move. */
    part: (jpeg, p, change, look) => from(jpeg, `Change only ${p.part}, which lies between ${percent(p.x0)} and ${percent(p.x1)} from the left and between ${percent(p.y0)} and ${percent(p.y1)} from the top: ${change} Keep everything else exactly the same, in the same place.`, look),
    /** The things in a picture that can be pointed at, with their boxes. */
    async parts(dataUrl) {
      const s = performance.now()
      const part = obj({ name: { type: 'string', description: 'short and unique in this picture, like "the left lamp"' }, ...box })
      const j = await post('responses', {
        model: models.see, reasoning: { effort: 'medium' },
        input: [{ role: 'user', content: [{ type: 'input_text', text: 'List the four to eight main things in this picture that a person might want to change, each with a tight box around all of it. Include the sky or background. Coordinates run from 0 to 1, left to right and top to bottom.' }, { type: 'input_image', image_url: dataUrl, detail: 'high' }] }],
        text: { format: { type: 'json_schema', name: 'parts', strict: true, schema: obj({ parts: list(part) }) } },
      })
      charge('find parts', textUsd(j.usage))
      return { ms: Math.round(performance.now() - s), parts: words(j).parts }
    },
    /** Looks at a finished picture, so nobody is told it is right when it is not. */
    async check({ picture, asked, at }) {
      const s = performance.now()
      const j = await post('responses', {
        model: models.act, reasoning: { effort: 'medium' }, instructions: CHECK,
        input: [{ role: 'user', content: [
          { type: 'input_text', text: `Asked for: ${asked}${at ? `\nWhere: between ${percent(at.x0)} and ${percent(at.x1)} from the left and between ${percent(at.y0)} and ${percent(at.y1)} from the top.` : ''}` },
          { type: 'input_image', image_url: picture, detail: 'high' },
        ] }],
        text: { format: { type: 'json_schema', name: 'check', strict: true, schema: obj({ seen: { type: 'string', description: 'what is really there, in one short sentence, with every word that stands in the changed place' }, ok: { type: 'boolean' }, problem: { type: ['string', 'null'], description: 'what is wrong, in one short sentence, or null' } }) } },
      })
      charge('check', textUsd(j.usage))
      return { ms: Math.round(performance.now() - s), ...words(j) }
    },
  }
}
