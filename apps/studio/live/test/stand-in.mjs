// The live space and the board tried without a key and without a cent: this stands where the models are, for both of their programs. What is built,
// designed and explained is answered by the board's own stand-in (STAND_IN, its stand-in/fake-openai.mjs); the few things the live space asks are
// answered here by simple words. It shows that everything is joined, and nothing about how good what she makes is.
//   STAND_IN=.../stand-in/fake-openai.mjs node live/test/stand-in.mjs      then both servers with OPENAI_BASE_URL=http://127.0.0.1:4783
import { createServer, request } from 'node:http'
import { pathToFileURL } from 'node:url'
import { NEEDS } from '../openai-key.mjs'

const [PORT, BOARD] = [Number(process.env.PORT ?? 4783), Number(process.env.STAND_IN_PORT ?? 4782)]
const { fake } = await import(pathToFileURL(process.env.STAND_IN).href)
fake.listen(BOARD, '127.0.0.1')

const usage = { input_tokens: 400, output_tokens: 80, input_tokens_details: {}, output_tokens_details: {} }
const BUILT =
  /\b(?:prototype|simulat|design|explain|lesson|3d|report|package|teach|deeper|rover|sensor|run it|repair|rebuild|how (?:it|this) works)/iu
const RULES = [
  [/^stop\b/iu, 'stop'],
  [/\b(?:weather|rain|forecast)\b/iu, 'weather'],
  [/\b(?:route|the way (?:from|to)|by (?:car|train))\b/iu, 'route'],
  [/\b(?:photos?|look like)\b/iu, 'photos'],
  [BUILT, 'board'],
  [/\b(?:put it away|close it)\b/iu, 'close'],
  [/\b(?:show me|back to|open)\b/iu, 'show'],
]
/** Everything it asks at once: only what these need is answered, and the rest is left at nothing. */
function understood({ input, questions }) {
  const latest = /latest words: "([\s\S]*)"$/u.exec(input)?.[1] ?? ''
  const answers = (name, value) => ({ name, value, choice: value, probabilities: [{ value, probability: 0.95 }] })
  return questions.map(({ name, choices = [] }) => {
    const all = choices.map(({ value }) => value)
    const has = (value) => (all.includes(value) ? value : null)
    if (name === 'action')
      return answers(name, RULES.map(([is, what]) => is.test(latest) && has(what)).find(Boolean) || 'talk')
    if (name === 'finished' || name === 'enough') return answers(name, has('yes') ?? all[0])
    if (name !== 'thing') return answers(name, has('none') ?? has('no') ?? has('neither') ?? all.at(-1))
    const named = choices.find(({ description }) =>
      [...description.matchAll(/“([^”]+)”/gu)].some(([, is]) => latest.toLowerCase().includes(is.toLowerCase())),
    )
    return answers(name, named?.value ?? has('none') ?? all[0])
  })
}
/** What is only written down by a model, and found out by a real service: where, when, and between which places. By the shape that is asked for. */
const tomorrow = () => new Date(Date.now() + 864e5).toISOString().slice(0, 10)
const WAY = {
  stops: [],
  without: [],
  seeks: '',
  at: null,
  after: null,
  most: null,
  until: null,
  detour: 'none',
  ask: '',
}
const WRITES = {
  // Only a sentence is wanted: it is what she was told there is to say.
  text: (_latest, all) => ({
    text: /there is to say now: (.*?)(?: What it shows| Say in one| Say so|"|$)/u.exec(all)?.[1] ?? 'I hear you.',
  }),
  'place,date,from,until': (latest) => ({
    place: /\bin ([\p{L} ]+?)(?: tomorrow| today|[?.,]|$)/iu.exec(latest)?.[1] ?? '',
    date: tomorrow(),
    from: 9,
    until: 21,
  }),
  'does,from,to,stops,by,without,seeks,at,after,most,until,detour,ask,what': (latest) => {
    const [, from = '', to = ''] = /from ([\p{L} ]+?) to ([\p{L} ]+?)(?: by| on|[?.,]|$)/iu.exec(latest) ?? []
    return { ...WAY, does: 'way', from, to, by: 'car', what: `The way to ${to}` }
  },
  'name,town,isPlace,searches,wish,others': (latest) => {
    const name = /(?:photos of|does) ([\p{L} ]+?)(?: look|[?.,]|$)/iu.exec(latest)?.[1] ?? ''
    return { name, town: name, isPlace: true, searches: [name], wish: '', others: [] }
  },
  picks: (_latest, all) => ({
    picks: [...all.matchAll(/(c\d{4,}): ([^\\]{3,60})/gu)]
      .slice(0, 6)
      .map(([, id, says]) => ({ id, shows: 'it', says })),
  }),
}
function written({ text, input }) {
  const all = JSON.stringify(input)
  const latest = /(?:latest words|What they ask): \\"(.*?)\\"/u.exec(all)?.[1] ?? ''
  return WRITES[Object.keys(text?.format?.schema?.properties ?? {}).join()]?.(latest, all) ?? null
}
const passes = (req, res, body) => {
  const on = request(
    { host: '127.0.0.1', port: BOARD, method: req.method, path: req.url, headers: req.headers },
    (is) => {
      res.writeHead(is.statusCode, is.headers)
      is.pipe(res)
    },
  )
  res.on('close', () => on.destroy())
  on.on('error', () => res.destroy())
  on.end(body)
}
createServer(async (req, res) => {
  const parts = []
  for await (const part of req) parts.push(part)
  const body = Buffer.concat(parts)
  const says = (is) => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(is))
  if (req.url === '/models') return says({ data: Object.keys(NEEDS).map((id) => ({ id })) })
  if (req.url?.startsWith('/decisions')) {
    const asked = JSON.parse(body.toString())
    // Only the live space asks whether they have finished saying it.
    if (asked.questions.some(({ name }) => name === 'finished')) return says({ usage, answers: understood(asked) })
  }
  if (req.url?.startsWith('/responses')) {
    const asked = JSON.parse(body.toString())
    const is = asked.stream ? null : written(asked)
    if (is !== null)
      return says({
        status: 'completed',
        usage,
        output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(is) }] }],
      })
  }
  return passes(req, res, body)
}).listen(PORT, '127.0.0.1', () => console.log(`Stands in for the models at http://127.0.0.1:${String(PORT)}`))
