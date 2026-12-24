// The prototype the pilot's room makes with `fx=make=many` (next-make.ts, docs/plans/made-on-the-board.md): three screens, each served on the content
// origin (vite.next.config.ts) and drawn as a picture from the same HTML. SIMULATED. Nothing in a screen runs, and none of its people exist.
import { isOther, pictureOf, type Mask, type Part, type Spot, type Thing } from './next-make-thing.ts'

const SIZE = { w: 390, h: 700 }
const PARTS: readonly Part[] = [
  { id: 'people', leaf: 's1', label: 'People', box: [20, 176, 350, 404], line: 'people' },
  { id: 'next', leaf: 's1', label: 'Next', box: [20, 618, 350, 58], line: null },
  { id: 'see', leaf: 's2', label: 'What they can see', box: [20, 176, 350, 330], line: 'see' },
  { id: 'send', leaf: 's2', label: 'Send', box: [20, 618, 350, 58], line: null },
  { id: 'sent', leaf: 's3', label: 'What was sent', box: [20, 176, 350, 404], line: 'sent' },
]
const LEAVES = [
  { id: 's1', label: 'Who’s joining' },
  { id: 's2', label: 'What they can see' },
  { id: 's3', label: 'On their way' },
]
const FOOT = [20, 618, 350, 58] as const
const WAYS: readonly Spot[] = [
  { id: 'next', from: 's1', to: 's2', label: 'Next', box: FOOT },
  { id: 'send', from: 's2', to: 's3', label: 'Send 3 invites', box: FOOT },
  { id: 'back', from: 's2', to: 's1', label: 'Back', box: [12, 34, 92, 44] },
  { id: 'more', from: 's3', to: 's1', label: 'Invite more', box: FOOT },
]

const INK = { ink: '#1d1b22', soft: '#5f5a69', line: '#e4e0ea', accent: '#5b46c8', pale: '#ebe7fb', good: '#23734d' }
const CSS = `.leaf{position:relative;box-sizing:border-box;width:390px;height:700px;overflow:hidden;background:#fbfaf8;color:${INK.ink};font:17px/1.35 system-ui,sans-serif}.leaf *{box-sizing:border-box}h1{position:absolute;left:22px;right:22px;top:88px;margin:0;font-size:31px;line-height:36px;font-weight:660;letter-spacing:-.022em}.back{position:absolute;left:22px;top:44px;color:${INK.accent};font-weight:560}.list{position:absolute;left:20px;right:20px;top:176px;display:grid;gap:10px}.c{display:flex;align-items:center;gap:13px;height:66px;padding:0 16px;border:1.5px solid ${INK.line};border-radius:18px;background:#fff}.c b{display:block;font-weight:600}.c span span{color:${INK.soft};font-size:15px}.a{display:grid;flex:none;place-items:center;width:36px;height:36px;border-radius:50%;background:${INK.pale};color:${INK.accent};font-size:15px;font-weight:640}.t{flex:none;width:24px;height:24px;margin-left:auto;border:2px solid ${INK.line};border-radius:8px}input{position:absolute;opacity:0}label.c{cursor:pointer}input:checked+.c{border-color:${INK.accent}}input:checked+.c .t{border-color:${INK.accent};background:${INK.accent} url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='3.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 12.6l4 4 8-9'/%3E%3C/svg%3E") center/20px no-repeat}.go{position:absolute;left:20px;right:20px;top:618px;display:grid;place-items:center;height:58px;border-radius:29px;background:${INK.ink};color:#fff;font-size:18px;font-weight:600}.add{height:52px;color:${INK.accent};font-weight:560;border-style:dashed}.ok{margin-left:auto;color:${INK.good};font-size:15px;font-weight:560}.w{margin-left:auto;color:${INK.soft};font-size:15px}`

const ALL = [
  { id: 'ana', name: 'Ana Ruiz', of: 'ana@company.com', is: true },
  { id: 'leo', name: 'Leo Park', of: 'leo@company.com', is: true },
  { id: 'noor', name: 'Noor Haddad', of: 'noor@company.com', is: true },
  { id: 'sam', name: 'Sam Ortiz', of: 'sam@company.com', is: false },
]
const face = (name: string) => `<span class="a">${name.slice(0, 1)}</span>`
const picks = (type: string, id: string, on: boolean, inside: string) =>
  `<div><input type="${type}" name="${type === 'radio' ? 'see' : id}" id="${id}"${on ? ' checked="checked"' : ''}/><label class="c" for="${id}">${inside}<i class="t"></i></label></div>`
const two = (name: string, under: string) => `<span><b>${name}</b><span>${under}</span></span>`

type Says = (other: (id: string) => boolean) => string
const SCREENS: Record<string, Says> = {
  s1: (other) =>
    `<h1>Who’s joining?</h1><div class="list">${other('people') ? '<div class="c add">Import from a spreadsheet</div>' : '<div class="c add">Paste emails or a list</div>'}${ALL.map((p) => picks('checkbox', p.id, p.is, face(p.name) + two(p.name, p.of))).join('')}</div><div class="go">${other('next') ? 'Choose what they see' : 'Next'}</div>`,
  s2: (other) =>
    `<div class="back">‹ Back</div><h1>What can they see?</h1><div class="list">${
      other('see')
        ? ALL.slice(0, 3)
            .map(
              (p, i) =>
                `<div class="c">${face(p.name)}${two(p.name, i === 0 ? 'Everything' : 'Their own projects')}<span class="w">Change</span></div>`,
            )
            .join('')
        : [
            ['all', 'Everything', 'Every project, and who is in it'],
            ['own', 'Their own projects', 'Only those you add them to'],
            ['one', 'One project', 'You choose which one next'],
          ]
            .map(([id = '', name = '', under = '']) => picks('radio', id, id === 'own', two(name, under)))
            .join('')
    }</div><div class="go">${other('send') ? 'Send them now' : 'Send 3 invites'}</div>`,
  s3: (other) =>
    `<h1>3 invites are on their way</h1><div class="list">${ALL.slice(0, 3)
      .map((p, i) => {
        const is =
          i === 0 ? '<span class="ok">Joined</span>' : `<span class="w">${other('sent') ? 'Sent 10:42' : 'Sent'}</span>`
        return `<div class="c">${face(p.name)}${two(p.name, p.of)}${is}</div>`
      })
      .join(
        '',
      )}${other('sent') ? '<div class="c add">Tell me when they join</div>' : ''}</div><div class="go">Invite more</div>`,
}

/** A screen's own HTML, by its name on the content origin; null for any other. */
export function screenHtml(name: string): string | null {
  const [, mask, leaf] = /^flow([01]{5})(s[123])$/u.exec(name) ?? []
  if (mask === undefined || leaf === undefined) return null
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"/><title>${LEAVES.find((l) => l.id === leaf)?.label ?? ''}</title><meta name="viewport" content="width=390"/><style>html,body{margin:0}${CSS}</style></head><body><div class="leaf">${bodyOf(leaf, mask)}</div></body></html>`
}
const bodyOf = (leaf: string, mask: Mask) => SCREENS[leaf]?.((id) => isOther(PARTS, mask, id)) ?? ''

export const FLOW: Thing = {
  id: '00000000-0000-4000-8000-0000000014a3',
  kind: 'prototype',
  title: 'Invite your team',
  by: 'Inés',
  size: SIZE,
  lines: [
    { id: 'people', text: 'Add people from a list' },
    { id: 'see', text: 'Choose what they can see' },
    { id: 'sent', text: 'Know that it was sent' },
  ],
  leaves: LEAVES,
  parts: PARTS,
  free: ['next', 'send'],
  ways: WAYS,
  reads: [],
  first: {
    begins: 900,
    parts: 2800,
    looks: 6600,
    each: 1500,
    checks: 11_600,
    ready: 16_000,
    fails: 8000,
    answers: 9000,
  },
  picture: (leaf, mask) => {
    const body = bodyOf(leaf, mask)
    return pictureOf(`flow ${leaf} ${body}`, SIZE, CSS, body)
  },
  text: () => null,
  opens: (leaf, mask) => `flow${mask}${leaf}`,
  comes: [
    { n: 1, name: 'Lucía', place: 'see', from: 2600, to: 15_000 },
    { n: 2, name: 'Tomás', place: 'people', from: 5200, to: 17_000 },
  ],
  says: { name: 'Tomás', place: 'people', text: 'I have them all in a spreadsheet', at: 12_000 },
}
