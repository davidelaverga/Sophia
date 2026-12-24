// The report the pilot's room makes with `fx=make=many` (next-make.ts, docs/plans/made-on-the-board.md). SIMULATED: its numbers, its sources and its words are
// invented, and agree with each other. No DOM here but for what draws it.
import { isOther, pictureOf, type Mask, type Part, type Thing } from './next-make-thing.ts'

const SIZE = { w: 640, h: 820 }
const PARTS: readonly Part[] = [
  { id: 'short', leaf: 'p1', label: 'The short version', box: [52, 330, 536, 400], line: null },
  { id: 'stop', leaf: 'p2', label: 'Where they stop', box: [40, 20, 560, 740], line: 'stop' },
  { id: 'ask', leaf: 'p3', label: 'What they ask us', box: [40, 20, 560, 740], line: 'ask' },
  { id: 'fix', leaf: 'p4', label: 'What to fix first', box: [40, 20, 560, 740], line: 'fix' },
  { id: 'gaps', leaf: 'p5', label: 'What we don’t know', box: [40, 20, 560, 640], line: null },
]
const LEAVES = [
  { id: 'p1', label: 'The short version' },
  { id: 'p2', label: 'Where they stop' },
  { id: 'p3', label: 'What they ask us' },
  { id: 'p4', label: 'What to fix first' },
  { id: 'p5', label: 'What we don’t know' },
  { id: 'p6', label: 'What it was read from' },
]
const READS = [
  { name: 'Setup numbers', leaf: 'p2' },
  { name: 'Support inbox', leaf: 'p3' },
  { name: 'Six interviews', leaf: 'p2' },
  { name: 'Pilot survey', leaf: 'p3' },
  { name: 'Call of 17 December', leaf: 'p4' },
  { name: 'Checklist, version 3', leaf: 'p4' },
  { name: 'Release notes', leaf: null },
]

const INK = { ink: '#1d1b22', soft: '#5f5a69', line: '#e4e0ea', accent: '#5b46c8', pale: '#e9e5fa', warm: '#a9561c' }
const CSS = `.leaf{position:relative;box-sizing:border-box;width:640px;height:820px;padding:60px 56px;background:#fff;color:${INK.ink};font:21px/1.45 system-ui,sans-serif}.leaf *{box-sizing:border-box}h1{margin:0;font-size:58px;line-height:62px;font-weight:680;letter-spacing:-.03em}h2{margin:0 0 18px;font-size:38px;line-height:44px;font-weight:660;letter-spacing:-.022em}p{margin:0 0 20px}.s{color:${INK.soft}}ol,ul{margin:0;padding:0;list-style:none}li{margin:0 0 16px}.k{font-weight:640}.b{display:block;height:34px;margin:6px 0 20px;border-radius:7px;background:${INK.pale}}.b i{display:block;height:100%;border-radius:7px;background:${INK.accent}}.b.w i{background:${INK.warm}}.r{display:flex;justify-content:space-between}.n{position:absolute;right:56px;bottom:34px;color:${INK.soft};font-size:17px}sup{color:${INK.accent};font-size:14px;font-weight:640}.big{font-size:26px;line-height:35px;font-weight:560;letter-spacing:-.012em}`

const cite = (...n: number[]) => `<sup> ${n.join(', ')}</sup>`
const bar = (words: string, n: number, of: number, warm = false) =>
  `<div class="r"><span>${words}</span><span class="k">${String(n)}</span></div><span class="b${warm ? ' w' : ''}"><i style="width:${String(Math.round((n / of) * 100))}%"></i></span>`

type Says = (other: boolean) => string
const PAGES: Record<string, Says> = {
  p1: (other) =>
    `<h1>Why new admins get stuck</h1><p class="s" style="margin-top:20px">Onboarding pilot, 24 December</p><div style="position:absolute;left:56px;right:56px;top:344px">${
      other
        ? '<p class="big">Connect the calendar for new admins.</p><p class="big">It is where 19 of 41 stop, and it takes three days to fix.</p>'
        : '<p class="big">19 of 41 stop when they have to connect a calendar.</p><p class="big">Four in ten of their questions are about who approves.</p><p class="big">Connect the calendar for them first. It takes three days.</p>'
    }</div>`,
  p2: (other) =>
    `<h2>Where they stop</h2>${bar('Opened the invite', 48, 48)}${bar('Added their team', 41, 48)}${bar('Connected a calendar', 22, 48, true)}${bar('Got a first request', 19, 48)}<p style="margin-top:28px">Of the 41 who add their team, 19 never connect a calendar.${cite(1, 3)}</p>${
      other
        ? '<p class="k">They try for 6 minutes before they leave.</p>'
        : '<p class="s">19 of the other 22 get a first request the same day.</p>'
    }`,
  p3: (other) =>
    `<h2>What they ask us</h2><p>63 messages in four weeks.${cite(2, 4)}</p>${bar('Who approves a request?', 27, 63, true)}${bar('Can I import my team?', 18, 63)}${bar('Which calendar is it?', 11, 63)}${bar('Something else', 7, 63)}<p style="margin-top:24px">${
      other ? '<span class="k">“I had no idea it was me who approves.”</span>' : 'Four in ten don’t know who says yes.'
    }</p>`,
  p4: (other) => {
    const all = [
      ['Connect the calendar with the invite', '3 days. It is where 19 stop.'],
      ['Say who approves in the first email', '1 day. It answers 27 messages.'],
      ['Import a team from a spreadsheet', '8 days. It answers 18 messages.'],
    ]
    const order = other ? [1, 0, 2] : [0, 1, 2]
    const rows = order.map(
      (i, n) =>
        `<li style="margin-bottom:30px"><span class="big">${String(n + 1)}. ${all[i]?.[0] ?? ''}</span><br/><span class="s">${all[i]?.[1] ?? ''}</span></li>`,
    )
    return `<h2>What to fix first</h2><p>${other ? 'The quickest one first.' : 'What helps the most admins first.'}${cite(5, 6)}</p><ol style="margin-top:34px">${rows.join('')}</ol>`
  },
  p5: (other) =>
    `<h2>What we don’t know</h2><ul><li class="big" style="margin-bottom:26px">48 admins are few: one more week could move these numbers.</li><li class="big" style="margin-bottom:26px">Nobody from the second region answered.</li>${
      other ? '<li class="big">Why 3 of them came back a week later.</li>' : ''
    }</ul>`,
  p6: () =>
    `<h2>What it was read from</h2><ol>${READS.filter((r) => r.leaf)
      .map((r, i) => `<li><span class="k">${String(i + 1)}</span> ${r.name}</li>`)
      .join('')}</ol>`,
}

const OF: Record<string, string> = { p1: 'short', p2: 'stop', p3: 'ask', p4: 'fix', p5: 'gaps' }
const pageOf = (leaf: string, mask: Mask) => {
  const other = isOther(PARTS, mask, OF[leaf] ?? '')
  const says = PAGES[leaf]?.(other) ?? ''
  return { other, body: `${says}<span class="n">${leaf.slice(1)}</span>` }
}
const plain = (html: string) =>
  html
    .replaceAll(/<[^>]+>/gu, ' ')
    .replaceAll(/\s+/gu, ' ')
    .trim()

export const REPORT: Thing = {
  id: '00000000-0000-4000-8000-0000000014a2',
  kind: 'report',
  title: 'Why new admins get stuck',
  by: 'Mara',
  size: SIZE,
  lines: [
    { id: 'stop', text: 'Where do new admins stop?' },
    { id: 'ask', text: 'What do they ask us?' },
    { id: 'fix', text: 'What should we fix first?' },
  ],
  leaves: LEAVES,
  parts: PARTS,
  free: ['gaps', 'short'],
  ways: [],
  reads: READS,
  first: {
    begins: 900,
    parts: 8200,
    looks: 12_600,
    each: 0,
    checks: 12_600,
    ready: 17_500,
    fails: 9500,
    answers: 9000,
  },
  picture: (leaf, mask) => {
    const { other, body } = pageOf(leaf, mask)
    return pictureOf(`report ${leaf} ${String(other)}`, SIZE, CSS, body)
  },
  text: (leaf, mask) => plain(pageOf(leaf, mask).body),
  opens: () => null,
  comes: [
    { n: 1, name: 'Lucía', place: 'stop', from: 2600, to: 15_000 },
    { n: 2, name: 'Tomás', place: 'fix', from: 5200, to: 20_000 },
  ],
  says: { name: 'Lucía', place: 'stop', text: 'How long do they try?', at: 9000 },
}
