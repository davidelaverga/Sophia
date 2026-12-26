// A picture Sophia paints for a person: Astra thinks out what is in it, Sunburst paints it, seen as it comes, and Luna looks at what came of it.
const API = process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1'
const PAINTS = process.env.PAINTS ?? 'gpt-image-2.6-sunburst'
/** Dollars for a million tokens. */
const PRICE = { text: 5, image: 8, out: 30 }
const SIZE = '1360x864'

const SCENE = `You think out one picture for a person, and somebody else paints it from your words alone. It may be the front of a postcard whose other side is a text they wrote.
What they asked for is what is in it. Where they left it open, find one simple, real scene that has the feeling of the text and of what they said: one moment in one place, that somebody who knows them would smile at. Never a collection of symbols, never a picture of a letter, a card or a screen.
"paint" is for the painter: 50 to 110 words, in plain sentences. The scene, the light and the hour, the colours, and how it is painted: soft gouache with visible brushwork, unless they want another way. What matters is in the middle; at the edges is only what surrounds it, for they may be cut off. People are small, seen from behind or far away, and nobody is a certain person.
"words" is what has to be written in the picture, letter by letter, only if they asked for words in it; otherwise empty.
"says" is one sentence of at most 22 words for someone who can't see it: what is in it, nothing else.
"name" is what it is called on the screen, two to four words.
If there is a picture already and they want it different, keep all of it that they did not speak of: "paint" then says only what has to be different, and that all the rest stays exactly as it is. If they want another one, "anew" is true and "paint" is the whole new scene. Without a picture "anew" is true.`
const LOOK =
  'Look at the picture somebody painted, and at what was to be in it. "says": what is really in it, one plain sentence of at most 22 words. "asked": true if the main things that were to be in it are there; small differences of place, light, number or manner do not count. "missing": which of the main things is not there or is plainly another one, in a few words, or empty. "faults": anything that is plainly broken, such as garbled letters or a face or hand gone wrong, in a few words, or empty.'

const text = { type: 'string' }
const bool = { type: 'boolean' }
const obj = (properties) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
})

export function painter({ headers, read, charge, hold, shaped, talk, written, model, looks }) {
  const { 'content-type': _json, ...key } = headers
  /** What has come of it, as the service sends it: some pictures on the way, and the last. */
  async function paints(body, was, came, signal) {
    let init = { headers, body: JSON.stringify(body) }
    if (was) {
      const form = new FormData()
      for (const [name, value] of Object.entries(body)) form.append(name, String(value))
      form.append('image[]', new Blob([Buffer.from(was, 'base64')], { type: 'image/jpeg' }), 'picture.jpg')
      init = { headers: key, body: form }
    }
    const r = await fetch(`${API}/images/${was ? 'edits' : 'generations'}`, { method: 'POST', signal, ...init })
    if (!r.ok) await read(r, 'paint')
    let [left, last] = ['', null]
    const decoder = new TextDecoder()
    for await (const some of r.body) {
      left += decoder.decode(some, { stream: true })
      const lines = left.split('\n')
      left = lines.pop() ?? ''
      for (const line of lines) {
        if (!line.startsWith('data: ') || line === 'data: [DONE]') continue
        const e = JSON.parse(line.slice(6))
        if (e.type?.endsWith('.partial_image')) came(e.b64_json)
        else if (e.type?.endsWith('.completed')) last = e
        else if (e.type === 'error' || e.error) throw new Error(`paint 400: ${e.error?.message ?? 'refused'}`)
      }
    }
    if (!last) throw new Error('paint: the picture broke off')
    const { input_tokens_details: d = {}, output_tokens: out = 0 } = last.usage ?? {}
    charge('paint', ((d.text_tokens ?? 0) * PRICE.text + (d.image_tokens ?? 0) * PRICE.image + out * PRICE.out) / 1e6)
    return last.b64_json
  }
  return {
    /** What will be in it. */
    scene: ({ lines, letter, wish, picture }, signal) =>
      shaped('scene', {
        model,
        rules: SCENE,
        content: `The talk so far:\n${talk(lines)}\n\n${letter?.length ? `The text it may go with:\n${written(letter)}\n\n` : ''}${picture ? `The picture that is there: ${picture}\n\n` : ''}What they want now: ${wish}`,
        schema: obj({ name: text, says: text, paint: text, words: text, anew: bool }),
        most: 1500,
        keep: 0.05,
        signal,
      }),
    /** Painted; what comes on the way is given to `came`. */
    async paint({ paint, words, was }, signal, came) {
      const free = hold(0.08)
      try {
        const prompt = `${paint}\n${words ? `Written in it, exactly: "${words}". No other words or letters.` : 'No words, letters, numbers, signature or frame anywhere.'}`
        const body = {
          model: PAINTS,
          prompt,
          size: SIZE,
          quality: process.env.QUALITY ?? 'medium',
          output_format: 'jpeg',
          output_compression: 88,
          stream: true,
          partial_images: 2,
        }
        return { picture: await paints(body, was, (picture) => came?.({ comes: picture }), signal) }
      } finally {
        free()
      }
    },
    /** Looked at, by another than who painted it: what is said of it is said from here. */
    seen: ({ picture, scene, words }, signal) =>
      shaped('look', {
        model: looks,
        rules: LOOK,
        content: [
          {
            type: 'input_text',
            text: `What was to be in it: ${scene}${words ? ` Written in it: "${words}"` : ' Nothing written.'}`,
          },
          { type: 'input_image', image_url: `data:image/jpeg;base64,${picture}`, detail: 'low' },
        ],
        schema: obj({ says: text, asked: bool, missing: text, faults: text }),
        most: 800,
        keep: 0.004,
        signal,
      }),
  }
}
