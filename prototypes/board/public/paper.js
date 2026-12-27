// Documents on the board: a report, a package, and the flow of a prototype. All words are set as text, never as markup.
import { el, jpeg } from '/ui.js'

const inline = (t) => t.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((x) => (x.startsWith('**') ? el('b', null, x.slice(2, -2)) : x.startsWith('`') && x.length > 2 ? el('code', null, x.slice(1, -1)) : x))
const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())
/** The Markdown that a report uses: headings, paragraphs, lists and tables. */
export function markdown(t) {
  const out = []
  const lines = t.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].trim()
    if (!l || /^-{3,}$/.test(l)) continue
    const h = l.match(/^(#{1,4})\s+(.*)/)
    if (h) out.push(el(h[1].length > 2 ? 'h4' : 'h3', null, inline(h[2])))
    else if (l.startsWith('|') && /^\|?[\s:|-]+\|?$/.test(lines[i + 1] ?? '')) {
      const head = cells(l)
      const rows = []
      for (i += 2; i < lines.length && lines[i].trim().startsWith('|'); i++) rows.push(cells(lines[i]))
      i--
      out.push(el('table', null, el('thead', null, el('tr', null, head.map((c) => el('th', null, inline(c))))), el('tbody', null, rows.map((r) => el('tr', null, r.map((c) => el('td', null, inline(c))))))))
    } else if (/^([-*]|\d+[.)])\s+/.test(l)) {
      const of = /^\d/.test(l) ? 'ol' : 'ul'
      const all = []
      for (; i < lines.length && /^\s*([-*]|\d+[.)])\s+/.test(lines[i]); i++) all.push(lines[i].trim().replace(/^([-*]|\d+[.)])\s+/, ''))
      i--
      out.push(el(of, null, all.map((x) => el('li', null, inline(x)))))
    } else {
      const all = [l]
      while (lines[i + 1]?.trim() && !/^\s*(#|\||[-*]\s|\d+[.)]\s)/.test(lines[i + 1])) all.push(lines[++i].trim())
      out.push(el('p', null, inline(all.join(' '))))
    }
  }
  return out
}
const list = (a) => (a?.length ? el('ul', null, a.map((x) => el('li', null, x))) : el('p', null, 'Nothing.'))
export const report = (p) => el('article', { class: 'paper', tabindex: '0' },
  el('p', { class: 'note' }, 'Written by a stand-in for the research specialist. The real one is not connected to this test.'),
  el('h2', null, p.title || 'A report'), markdown(p.text ?? ''),
  p.read?.length > 0 && [el('h3', null, 'Read for it'), el('ul', null, p.read.map((x) => el('li', null, x.url ? el('a', { href: x.url, target: '_blank', rel: 'noopener noreferrer' }, x.title) : x.title)))])
export const pack = (p) => el('article', { class: 'paper', tabindex: '0' },
  el('p', { class: 'note' }, 'Nothing was sent. Read it, download the folder, and open it in Codex or Claude Code. The file TASK.md comes first.'),
  el('h2', null, p.pack.title), el('p', null, p.pack.goal),
  el('div', { class: 'two' },
    el('section', null, el('h3', null, 'What has to exist at the end'), list(p.pack.build)), el('section', null, el('h3', null, 'Decided by you'), list(p.pack.decisions)),
    el('section', null, el('h3', null, 'Only simulated so far'), list(p.pack.simulated)), el('section', null, el('h3', null, 'Checks before it counts as done'), list(p.pack.checks)),
    el('section', null, el('h3', null, 'Open questions'), list(p.pack.open)), el('section', null, el('h3', null, 'Where to begin'), el('p', null, p.pack.first), el('h3', null, 'In the folder'), el('p', { class: 'files' }, p.pack.files.join(', ')))))
const learned = (f, v) => f.learnings?.length > 0 && el('div', { class: 'learned' }, el('h3', null, 'What it shows'), el('ul', null, (v?.learned ?? f.learnings).filter(Boolean).map((l) => el('li', { 'data-kept': l.kept ?? '' }, l.learning, el('small', null, `${l.kept && l.kept !== 'yes' ? `${l.kept === 'no' ? 'Not there yet' : 'Only partly there'}: ${l.where}` : l.seen}${l.from && l.from !== 'talk' ? ` From ${l.from}.` : ''}`)))))
/** The flow of a prototype: what can happen, who has the control, and what was learned. It is there before the page is. */
export function flow(f, v = null) {
  const name = (id) => f.states.find((s) => s?.id === id)?.name ?? id
  const shot = (id) => v?.states?.find((s) => s.id === id)?.shot
  if (f.works === 'model') return el('div', { class: 'flow', tabindex: '0' }, f.goal && el('p', { class: 'goal' }, f.goal),
    el('ol', null, f.controls.filter(Boolean).map((c) => el('li', null, el('header', null, el('b', null, c.name), el('small', null, c.kind === 'do' ? 'press' : c.kind === 'value' ? `${c.min} to ${c.max} ${c.unit}` : c.options.join(', '))), el('p', null, c.does)))),
    v?.states?.length > 0 && [el('h3', null, 'What was tried in it'), el('ol', null, v.states.map((s) => el('li', null, el('img', { src: jpeg(s.shot), alt: '' }), el('header', null, el('b', null, s.name ?? s.id)))))],
    learned(f, v))
  return el('div', { class: 'flow', tabindex: '0' }, f.goal && el('p', { class: 'goal' }, f.goal),
    el('ol', null, f.states.filter(Boolean).map((s, i) => el('li', null, shot(s.id) && el('img', { src: jpeg(shot(s.id)), alt: '' }), el('header', null, el('b', null, `${i + 1}. ${s.name}`), el('small', null, s.control)), !shot(s.id) && el('p', null, s.sees), el('footer', null, s.actions.map((a) => el('span', null, el('b', null, a.label), ` ${name(a.to)}`)), s.after && el('span', null, `by itself: ${name(s.after)}`))))),
    learned(f, v),
    v?.ways?.length > 0 && el('div', { class: 'learned' }, el('h3', null, 'Ways that were tried'), el('ul', null, v.ways.map((w) => el('li', { 'data-kept': w.ok ? 'yes' : 'no' }, w.name, el('small', null, w.ok ? w.steps.map((s) => s.press).join(', ') : w.steps.find((s) => !s.ok)?.why ?? 'It stops early.'))))))
}
