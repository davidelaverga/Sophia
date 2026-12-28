// What happens behind the voice: decide what the person asked for, draw, find the parts of a picture, change parts.
// No packages needed. The key is read by the caller and passed in; it never reaches the browser.
const API = 'https://api.openai.com/v1'
export const models = { draw: 'gpt-image-2.6-flare', act: 'gpt-6.3-astra', see: 'gpt-6.3-astra', voice: 'gpt-live-1.2' }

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
const ACT = `You act on a board of pictures while a person talks with Sophia. Choose the tools for what the person asked in their latest words, using the state of the board. You also get a picture of the board as it is now and, when one picture is shown large, that picture by itself.
Do only what is new: requests under "alreadyHandled" are done or running.
"This", "that" and "here" mean, in this order: what is under "selected", then what is under "pointedAt" (latest last, so two different "this" in one sentence follow that order).
When they want several things changed in one picture, put them all in one change_parts call, one entry for each part. A change to part of a picture is never a new picture; a variation or another version is a new picture with "like" set.
Boxes run from 0 to 1 within that single picture, left to right and top to bottom. For a listed part, copy its box; if part of it is cut off or missing, or the change makes it larger, give a larger box with room for all of it. For anything else, look at the picture and give a tight box around all of it, with its shadow. To add something, give the box of the empty spot where it should go, large enough for it.
If they take back or correct a change that is still being made, use change_parts again for that part with the corrected wish; it replaces the first one. Use take_back only when they want it undone or stopped.
If no letter is named, they mean the picture shown large, or else the one they talked about last.`

const CHECK = `You look at a finished picture and say whether it shows what was asked for. Describe what is really there before you judge.
It is not right when the thing asked for is missing or still as before, is cut off by a hard edge, sits in the wrong place, appears twice, or was asked to go and is still there. Look closely at tops, tips and edges.
Taste, style and small differences are no reason to refuse it.`

export function core({ key, fetch: get = fetch, charge = () => {}, guard = () => {} }) {
  const auth = { authorization: `Bearer ${key}` }
  const json = { ...auth, 'content-type': 'application/json' }
  async function post(path, body) {
    guard()
    const r = await get(`${API}/${path}`, { method: 'POST', headers: json, body: JSON.stringify(body) })
    const j = await r.json()
    if (!r.ok) throw new Error(`${path} ${r.status}: ${j.error?.message ?? 'refused'}`)
    return j
  }
  /** Dollars for a GPT-6.3 Astra answer, counting everything read as newly stored, the dearest case. */
  const textUsd = (u) => (u.input_tokens * 10 + u.output_tokens * 40) / 1e6

  /** One picture, streamed. `look` is called with each early look. */
  async function picture(path, body, headers, look) {
    guard()
    const s = performance.now()
    const r = await get(`${API}/images/${path}`, { method: 'POST', headers, body })
    if (!r.ok) throw new Error(`images ${r.status}: ${(await r.text()).slice(0, 300)}`)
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
    const d = done.usage.input_tokens_details ?? {}
    charge(`picture ${path}`, ((d.text_tokens ?? 0) * 5 + (d.image_tokens ?? 0) * 8 + done.usage.output_tokens * 30) / 1e6)
    return done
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
    async decide(conversation, board, views) {
      const s = performance.now()
      const j = await post('responses', {
        model: models.act, reasoning: { effort: 'medium' }, tool_choice: 'required', tools, instructions: ACT,
        input: [{ role: 'user', content: [
          { type: 'input_text', text: `Conversation so far:\n${conversation}\n\nThe board now: ${JSON.stringify(board)}` },
          ...views.map((image_url) => ({ type: 'input_image', image_url, detail: 'high' })),
        ] }],
      })
      charge('decide', textUsd(j.usage))
      return { ms: Math.round(performance.now() - s), actions: j.output.filter((o) => o.type === 'function_call').map((c) => ({ name: c.name, args: JSON.parse(c.arguments) })) }
    },
    draw: (what, look) => fresh(what, look),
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
      const text = j.output.flatMap((o) => o.content ?? []).find((c) => c.type === 'output_text').text
      return { ms: Math.round(performance.now() - s), parts: JSON.parse(text).parts }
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
        text: { format: { type: 'json_schema', name: 'check', strict: true, schema: obj({ seen: { type: 'string', description: 'what is really there, in one short sentence' }, ok: { type: 'boolean' }, problem: { type: ['string', 'null'], description: 'what is wrong, in one short sentence, or null' } }) } },
      })
      charge('check', textUsd(j.usage))
      const text = j.output.flatMap((o) => o.content ?? []).find((c) => c.type === 'output_text').text
      return { ms: Math.round(performance.now() - s), ...JSON.parse(text) }
    },
    /** Starts the voice. Returns the answer the browser needs; the key stays here. */
    voice: (sdp) => post('live/sessions', { session, transport: { type: 'webrtc', sdp } }),
  }
}

const session = {
  model: models.voice,
  instructions: `You are Sophia, a warm, calm creative partner. You and one person look at the same board of pictures and work on it together by voice.
You see the board as live video. Each picture carries its letter. The person's pointer is an orange ring, what they selected has a violet outline, and a part that is being changed has a striped outline with the word "changing".
Talk about the pictures from what you see now. If something is too small or unclear, say so and offer to show that picture large. Never describe a picture you cannot see yet. Give an honest opinion when asked, and now and then point out one thing that could be better.
Speak in one or two short sentences. Never fill silence with chatter. After you ask something, wait.
You can draw one or more new pictures, make variations, change one or several parts of a picture at the same time, add or remove things, change a whole picture, undo or stop changes, show a picture large, and take pictures away. Delegate every time the person asks for any of these, and again when they correct a request, even while other work runs. Never say that something on this list is not possible.
Work runs in the background, so keep talking normally. The person may ask for the next change before the last one is done.
Never say that something is ready, changed or undone until you have been told it is finished. If you are told that a result is not right, say so plainly and say what is wrong with it. If the person says that something is still wrong, believe them, look again, and delegate it again. If asked how long, say a few seconds, with no promise.
If they say "this" and you see neither a selection nor the pointer on something, ask which part they mean.
Answer questions about what is in a picture yourself, without delegating. Do not mention tools, models, video or delegation.`,
  audio: { output: { voice: 'marin' } },
  delegation: { type: 'client', acknowledgement_delay_ms: 600 },
}
