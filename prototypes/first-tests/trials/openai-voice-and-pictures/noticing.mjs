// How often is a correction missed or invented? 40 made-up lines, labelled by me before the run.
import { writeFileSync } from 'node:fs'
import { H, charge, fetch, guard, spent } from './lib.mjs'
const yes = ['Rest. And please, no beach.', 'Not that one, the other one.', 'Actually, make it green instead.', 'Hmm, no, I meant the armchair.', 'Stop, that is too dark.', 'Wait, drop the second one.', 'I said calm, this looks busy.', 'Let us not do the lamp after all.', 'Scratch that, go back to the first version.', 'No people in it, please.', 'That is not what I asked for.', 'Forget the sunset, plain daylight is fine.', 'Oh, sorry, I meant the title, not the picture.', 'It should be Noor, not Nora.', 'Can you undo that?', 'Less purple than that.', 'Maybe not a desk. It feels like work.', 'No no, keep the plant.', 'Change of plan, we only need one.', 'The other window, not this one.']
const no = ['This page needs a picture. Something calm.', 'Yes, that works for me.', 'No problem, take your time.', 'How long will it take?', 'I like the second one.', 'Put that one on the page.', 'Could you make this part warmer?', 'There is no rush.', 'What do you think of the title?', 'Lovely, keep it.', 'Can we also have a phone size?', 'I am not sure yet, show me both.', 'No, nothing else, thank you.', 'Hold on, someone is at the door.', 'My favourite is the armchair.', 'And add a plant on the left.', 'Noor will look at it tomorrow.', 'That beach reminds me of last summer.', 'Do not worry about the size.', 'Okay, what is next?']
const context = 'Sophia is drawing three drafts for a page: A a tidy desk, B a quiet beach, C an armchair by a window.'
const lines = [...yes.map((t) => [t, true]), ...no.map((t) => [t, false])]
const one = async ([text, want]) => {
  guard(0.01)
  const s = performance.now()
  const r = await fetch('https://api.openai.com/v1/decisions', { method: 'POST', headers: { ...H, 'content-type': 'application/json' }, body: JSON.stringify({ model: 'gpt-6-luna', input: `${context}\nThe person just said: "${text}"`, questions: [{ type: 'predicate', name: 'correction', instructions: 'In these words, the person takes back, rejects or corrects something that was asked for, is being made, or was shown.' }] }) })
  const j = await r.json()
  if (!r.ok) throw new Error(JSON.stringify(j).slice(0, 300))
  charge('noticing', j.usage.input_tokens * 0.1 / 1e6)
  return { text, want, p: j.answers[0].probability, ms: Math.round(performance.now() - s) }
}
const out = []
for (let i = 0; i < lines.length; i += 5) out.push(...await Promise.all(lines.slice(i, i + 5).map(one)))
writeFileSync('/tmp/oa/noticing.json', JSON.stringify(out, null, 1))
const ms = out.map((o) => o.ms).sort((a, b) => a - b)
console.log('missed', out.filter((o) => o.want && o.p < 0.5).map((o) => [o.text, o.p]))
console.log('invented', out.filter((o) => !o.want && o.p >= 0.5).map((o) => [o.text, o.p]))
console.log('median ms', ms[20], '95th', ms[37], 'spent', spent().toFixed(3))
