// What happens behind the voice: decide what the person asked for, draw, find the parts of a picture, change one part.
// No packages needed. The key is read by the caller and passed in; it never reaches the browser.
const API = 'https://api.openai.com/v1'
export const models = { draw: 'gpt-image-2.6-flare', act: 'gpt-6.1-terra', see: 'gpt-6.2-sol', notice: 'gpt-6-luna', voice: 'gpt-live-1.2' }

const str = { type: 'string' }
const obj = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false })
const fn = (name, description, properties = {}) => ({ type: 'function', name, description, strict: true, parameters: obj(properties) })
const tools = [
  fn('draw_drafts', 'Start three clearly different drafts for the page.', { drafts: { type: 'array', items: obj({ idea: { type: 'string', description: 'two to four plain words' }, picture: { type: 'string', description: 'one sentence describing the picture' } }) } }),
  fn('drop_drafts', 'Take away drafts that no longer fit what the person said.', { letters: { type: 'array', items: str } }),
  fn('put_on_page', 'Put one draft on the page.', { letter: str }),
  fn('change_part', 'Redraw only the part the person selected.', { change: { type: 'string', description: 'what that part should look like now' } }),
  fn('save_version', 'Save the page as a new version.'),
  fn('nothing_to_do', 'Nothing should change on the page.', { why: str }),
]
const STYLE = 'Calm flat illustration for the top of a time-off request page. Soft violet, cream and muted green. Simple shapes, gentle light, lots of empty wall or sky. No people, no text, no letters.'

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
  const textUsd = (u, input, output) => (u.input_tokens * input + u.output_tokens * output) / 1e6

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
  const size = { size: '1536x1024', quality: 'medium', complexity: 'low', stream: true, partial_images: 1 }

  return {
    /** What the latest words ask for, as named actions. */
    async decide(conversation, page) {
      const s = performance.now()
      const j = await post('responses', {
        model: models.act, reasoning: { effort: 'low' }, tool_choice: 'required', tools,
        instructions: 'You act on a design page while a person talks with Sophia. Choose the tools for what the person asked in their latest words, using the state of the page. Drop only the drafts they name or describe, never others you think fit less well. If they reject everything and ask for something else, use draw_drafts, which replaces the old ones. Otherwise do not draw again. If they refer to a part and no part is selected, use nothing_to_do.',
        input: `Conversation so far:\n${conversation}\n\nThe page now: ${JSON.stringify(page)}`,
      })
      charge('act', textUsd(j.usage, 1, 5))
      return { ms: Math.round(performance.now() - s), actions: j.output.filter((o) => o.type === 'function_call').map((c) => ({ name: c.name, args: JSON.parse(c.arguments) })) }
    },
    draw: (what, look) => picture('generations', JSON.stringify({ model: models.draw, prompt: `${STYLE} ${what}`, output_format: 'png', ...size }), json, look),
    /** Asks for the change in words only. The caller joins the result, so nothing outside the area can move. */
    change(png, part, change, look) {
      const f = new FormData()
      for (const [k, v] of Object.entries({ model: models.draw, prompt: `Change ${part}: ${change}. Change only ${part}. Keep everything else exactly the same.`, output_format: 'png', ...size })) f.append(k, String(v))
      f.append('image', new Blob([png], { type: 'image/png' }), 'image.png')
      return picture('edits', f, auth, look)
    },
    /** The things in a picture that can be tapped, with their boxes, and three changes that make sense for each. */
    async parts(dataUrl) {
      const s = performance.now()
      const part = obj({ name: { type: 'string', description: 'like "the window"' }, x0: { type: 'number' }, y0: { type: 'number' }, x1: { type: 'number' }, y1: { type: 'number' }, changes: { type: 'array', items: str, description: 'exactly three short button labels for changes that make sense for this part, like "Evening light"' } })
      const j = await post('responses', {
        model: models.see, reasoning: { effort: 'low' },
        input: [{ role: 'user', content: [{ type: 'input_text', text: 'List the three to five main things in this picture that a person might want to change, each with a tight box around all of it. Coordinates run from 0 to 1, left to right and top to bottom. Put a window or the sky first if there is one.' }, { type: 'input_image', image_url: dataUrl, detail: 'high' }] }],
        text: { format: { type: 'json_schema', name: 'parts', strict: true, schema: obj({ parts: { type: 'array', items: part } }) } },
      })
      charge('see', textUsd(j.usage, 2, 10))
      const text = j.output.flatMap((o) => o.content ?? []).find((c) => c.type === 'output_text').text
      return { ms: Math.round(performance.now() - s), parts: JSON.parse(text).parts }
    },
    /** Starts the voice. Returns the answer the browser needs; the key stays here. */
    voice: (sdp, session) => post('live/sessions', { session, transport: { type: 'webrtc', sdp } }),
  }
}

export const session = {
  model: models.voice,
  instructions: `You are Sophia, a warm, calm creative partner. You and one person look at the same page, a time-off request page, and work on it together by voice.
Speak in one or two short sentences. Never fill silence with chatter. After you ask something, wait.
Delegate every time the person asks for something to be drawn, dropped, chosen, changed or saved, and when they correct such a request. Drawing runs in the background, so keep talking normally while it runs.
Never say a picture is ready, changed or saved until you have been told it is finished. If asked how long, say it takes a few seconds, with no promise.
You are told quietly which part of the picture the person has selected. If they say "this" or "this part" and nothing is selected, ask them to tap the part they mean, and do not delegate.
Do not mention tools, models or delegation.`,
  audio: { output: { voice: 'marin' } },
  delegation: { type: 'client', acknowledgement_delay_ms: 600 },
  triggers: [{ type: 'decisions', event_type: 'session.input_transcript.delta', decisions: { questions: [{ type: 'predicate', name: 'correction', instructions: 'In their latest words, the person takes back, rejects or corrects something that was asked for, is being made, or was shown.' }] } }],
}
