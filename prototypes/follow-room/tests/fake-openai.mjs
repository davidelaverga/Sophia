// Loaded before the server in tests/offline.mjs: nothing goes out, and every picture costs what a real one does.
globalThis.fetch = async (url, init) => {
  if (!String(url).includes('/images/')) throw new Error(`Nothing may go out in this test: ${url}`)
  await new Promise((f) => setTimeout(f, 200))
  const done = { type: 'image_generation.completed', b64_json: 'AA==', usage: { output_tokens: 1600, input_tokens_details: { text_tokens: 100 } } }
  return new Response(`data: ${JSON.stringify(done)}\n\n`)
}
