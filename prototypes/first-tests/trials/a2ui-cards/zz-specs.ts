export const TITLE = { lead: 'A decision is waiting: ', strong: '“Can managers see who else is away?”', aside: '2 more things wait on you in Finch: a permission and a mention.' }
const card = (id: string, weight: string, lead: boolean, body: any[], evidence: any[], actions: any[]) => {
  const elements: any = {}
  const put = (xs: any[], p: string) => xs.map((x, i) => { const k = `${p}${i}`; elements[k] = { children: [], ...x }; return k })
  const slots = { body: put(body, 'b'), evidence: put(evidence, 'e'), actions: put(actions, 'a') }
  return { root: 'c1', elements: { c1: { type: 'Card', props: { candidateId: id, weight, lead, source: 'live' }, children: [], slots, on: { open: { action: 'openFocus' } } }, ...elements } }
}
const sentence = (parts: any[], icon = 'decision') => ({ type: 'Sentence', props: { parts, icon } })
const scope = (tone: string, words: string) => ({ type: 'ScopeLine', props: { scope: { kind: 'project', title: 'Finch', sharedWith: 3 }, state: { tone, words }, due: null } })
const tile = (label: string, sub: string, kind: string) => ({ type: 'Tile', props: { label, sub, kind }, on: { open: { action: 'openRecord' } } })
const pill = (label: string, primary = true, action = 'openApproval') => ({ type: 'PillButton', props: { label, primary, busy: false }, on: { press: { action } } })
const aside = (text: string) => ({ type: 'Aside', props: { text } })
const people = (names: string[], more = 0) => ({ type: 'People', props: { names, more } })
const Q = [{ text: TITLE.lead }, { text: TITLE.strong, strong: true }]
const short = [{ text: 'Can managers see who else is away?', strong: true }]
export const SETS = {
  full: card('decision:d1', 'action', true, [sentence(Q), scope('stop', 'Expires in 20 min'), aside(TITLE.aside)], [tile('20 min', 'left to decide', 'time'), tile('1 h ago', 'asked', 'asked')], [pill('Decide')]),
  four: [
    { n: 'On a phone, in a call', t: 'One line and one press', w: 340, spec: card('decision:p1', 'pill', false, [sentence(short), scope('stop', '20 min left')], [], [pill('Decide')]) },
    { n: 'At a desk, first look', t: 'What Marta said and the version it is about', w: 400, spec: card('decision:p2', 'action', true, [sentence(Q), scope('stop', 'Expires in 20 min')], [tile('“I need it to approve time off”', 'Marta, 1 h ago', 'quote'), tile('Finch B2', 'the version it is about', 'version')], [pill('Decide')]) },
    { n: 'Others are waiting on you', t: 'Who is waiting comes first', w: 380, spec: card('decision:p3', 'action', true, [sentence([{ text: 'Marta and Jon wait for your answer: ' }, { text: 'can managers see who else is away?', strong: true }]), scope('wait', 'Waiting 1 h'), people(['Marta Riva', 'Jon Ek'])], [], [pill('Open the room', false, 'joinRoom'), pill('Decide')]) },
    { n: 'Back after three days', t: 'What changed since the last visit', w: 380, spec: card('decision:p4', 'action', true, [sentence(Q), scope('wait', 'Waiting on you'), aside('Since you were last here: B2 replaced B1, and Marta asked this question.')], [tile('Finch B2', 'new since Friday', 'version')], [pill('Decide')]) },
  ],
}
