// Loaded before the server in tests/offline.mjs: nothing goes out, and every picture costs what a real one does.
// Words in the request say what should go wrong.
const line = (o) => `data: ${JSON.stringify(o)}\n\n`
const words = new TextEncoder()
globalThis.fetch = async (url, init) => {
  const [path, asked] = [String(url).split('/v1/')[1], String(init.body)]
  if (path === 'live/sessions') return Response.json({ transport: { sdp: 'v=0' } })
  if (path === 'responses' && /too long/.test(asked)) return new Response(line({ type: 'response.output_text.delta', delta: 'root = Col([' }) + line({ type: 'response.incomplete', response: { usage: { input_tokens: 10, output_tokens: 10 } } }))
  if (!path?.startsWith('images/')) throw new Error(`Nothing may go out in this test: ${url}`)
  await new Promise((f) => setTimeout(f, 200))
  if (/breaks off/.test(asked)) return new Response(new ReadableStream({ start(c) { c.enqueue(words.encode(line({ type: 'image_generation.partial_image', b64_json: 'AA==' }))); setTimeout(() => c.error(new Error('connection lost')), 20) } }))
  return new Response(line({ type: 'image_generation.completed', b64_json: 'AA==', usage: { output_tokens: 1600, input_tokens_details: { text_tokens: 100 } } }))
}
