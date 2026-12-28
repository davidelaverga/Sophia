// Whether OpenAI takes the key, and whether every model both programs ask is there for it, before anything is spent: only the list of models is
// read. The key comes in by the environment and is never printed; what is said can be acted on by anyone.
const API = process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1'
/** What each is for, as it can be said to whoever has to turn it on. */
export const NEEDS = {
  'gpt-6.3-astra': 'writing, plans and the pages that work',
  'gpt-6.2-sol': 'looking things up and checking',
  'gpt-6.1-terra': 'finding photos for an explanation',
  'gpt-6-luna': 'understanding what was meant',
  'gpt-live-1.2': 'the voice',
  'gpt-image-2.6-sunburst': 'pictures and designs',
  'gpt-image-2.6-flare': 'drawings in an explanation',
}
/** What was pasted, told by its form alone. */
export function formSaid(key) {
  if (key === '') return 'Nothing was pasted.'
  if (key.startsWith('AIza')) return 'That is a Google key. An OpenAI key starts with sk-.'
  return key.startsWith('sk-') ? '' : 'That is no OpenAI key: it starts with sk-.'
}
export async function triesKey(key, asks = fetch) {
  const form = formSaid(key)
  if (form !== '') return { takes: 'no', says: form }
  const r = await asks(`${API}/models`, { headers: { authorization: `Bearer ${key}` } }).catch(() => null)
  if (r === null) return { takes: 'part', says: 'OpenAI could not be reached, so nothing is known of the key yet.' }
  if (r.status === 401) return { takes: 'no', says: 'OpenAI does not know this key. Copy it again.' }
  if (!r.ok) return { takes: 'part', says: `OpenAI did not say which models there are (${String(r.status)}).` }
  const has = new Set(((await r.json()).data ?? []).map(({ id }) => id))
  const missing = Object.entries(NEEDS).filter(([id]) => !has.has(id))
  if (missing.length === 0) return { takes: 'yes', says: 'OpenAI takes the key, and every model is there.' }
  const all = missing.map(([id, what]) => `${id} (${what})`).join(', ')
  return { takes: 'part', says: `OpenAI takes the key. These are not there for it: ${all}. All else works.` }
}
