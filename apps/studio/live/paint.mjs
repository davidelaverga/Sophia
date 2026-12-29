// A picture Sophia paints for a person: Astra thinks out what is in it, Sunburst paints it, seen as it comes, and Luna looks at what came of it.
const API = process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1'
const PAINTS = process.env.PAINTS ?? 'gpt-image-2.6-sunburst'
/** Dollars for a million tokens. */
const PRICE = { text: 5, image: 8, out: 30 }
const SIZE = '1360x864'

const SCENE = `You think out one picture for a person, and somebody else paints it from your words alone. It may be the front of a postcard whose other side is a text they wrote.
What they asked for is what is in it. Where they left it open, find one simple, real scene that has the feeling of the text and of what they said: one moment in one place, that somebody who knows them would smile at. Never a collection of symbols, never a picture of a letter, a card or a screen.
"paint" is for the painter: 50 to 110 words, in plain sentences. The scene, the light and the hour, the colours, and how it is painted: soft gouache with visible brushwork, unless they want another way. What matters is in the middle; at the edges is only what surrounds it, for they may be cut off. People are small, seen from behind or far away, and nobody is a certain person.
"words" is what has to be written on the picture, letter by letter, only if they asked for words on it; otherwise empty. They are not painted: somebody writes them over it afterwards. So neither "paint" nor "says" speaks of words, and where there are to be some it leaves a calm, dark or light stretch at the top for them.
"says" is one sentence of at most 22 words for someone who can't see it: what is in it, nothing else.
"name" is what it is called on the screen, two to four words.
If there is a picture already and they want it different, keep all of it that they did not speak of: "paint" then says only what has to be different, and that all the rest stays exactly as it is. If they want another one, "anew" is true and "paint" is the whole new scene. Without a picture "anew" is true.`
const LETTERING = `Words are written over a picture, as on the front of a postcard, and you decide what and how. A program writes them from what you give; the painting stays as it is.
"text": the words, exactly as they want them, with capitals as on a card ("Merry Christmas"), at most 12 words. Only what they asked for. Empty if they want the words gone.
"hand": elegant is a flowing script for wishes and love, brush is hand-painted, classic is a book's serif, playful is round and merry.
"colour" and "aroundColour": six digits with a #. Take the colour they name as it looks good in print: red #b3121f, gold #e2b13c, green #1f6b3a, white #fffaf0. Without one, choose what reads well on this picture.
"place" and "side": where on the picture. Without a wish: top and center.
"size": middle, unless they want it otherwise or it is only two or three words, then large.
"around": what is strewn round the words, only if they ask for it.
Where something is written already, keep all of it that they did not speak of, letter by letter.
"said": what is different now, one plain sentence of at most 14 words, such as "“Merry Christmas” is written in red across the sky."`
const LOOK =
  'Look at the picture somebody painted, and at what was to be in it. "says": what is really in it, one plain sentence of at most 22 words. "asked": true if the main things that were to be in it are there; small differences of place, light, number or manner do not count. "missing": which of the main things is not there or is plainly another one, in a few words, or empty. "faults": anything that is plainly broken, such as garbled letters or a face or hand gone wrong, in a few words, or empty. "parts": the things somebody would point at as they tell what is in it, at most six: "name" by one or two plain words, the same as in "says" where it speaks of them, and where the middle of each is, "x" from the left edge and "y" from the top, in hundredths of the width and of the height.'

const text = { type: 'string' }
const bool = { type: 'boolean' }
const one = (...all) => ({ type: 'string', enum: all })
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
    /** What is written over the picture, and how; the painting itself stays as it is. */
    lettering: ({ lines, letter, picture, now, wish }, signal) =>
      shaped('lettering', {
        model: looks,
        rules: LETTERING,
        content: `The talk so far:\n${talk(lines)}\n\n${letter?.length ? `The text on the other side:\n${written(letter)}\n\n` : ''}The picture: ${picture}\n\nWhat is written on it now: ${now ? JSON.stringify(now) : 'nothing'}\n\nWhat they want now: ${wish}`,
        schema: obj({
          text,
          hand: one('elegant', 'brush', 'classic', 'playful'),
          colour: text,
          place: one('top', 'middle', 'bottom'),
          side: one('left', 'center', 'right'),
          size: one('small', 'middle', 'large'),
          around: one('none', 'stars', 'snowflakes', 'hearts', 'dots'),
          aroundColour: text,
          said: text,
        }),
        most: 900,
        keep: 0.004,
        signal,
      }),
    /** Painted; what comes on the way is given to `came`. */
    async paint({ paint, was }, signal, came) {
      const free = hold(0.08)
      try {
        const prompt = `${paint}\nNo words, letters, numbers, signature or frame anywhere.`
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
    seen: ({ picture, scene }, signal) =>
      shaped('look', {
        model: looks,
        rules: LOOK,
        content: [
          {
            type: 'input_text',
            text: `What was to be in it: ${scene} No words: whatever is to be written on it is added afterwards, and is not missing.`,
          },
          { type: 'input_image', image_url: `data:image/jpeg;base64,${picture}`, detail: 'low' },
        ],
        schema: obj({
          says: text,
          asked: bool,
          missing: text,
          faults: text,
          parts: { type: 'array', items: obj({ name: text, x: { type: 'integer' }, y: { type: 'integer' } }) },
        }),
        most: 800,
        keep: 0.004,
        signal,
      }),
  }
}
