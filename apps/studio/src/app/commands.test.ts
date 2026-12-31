import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { commandsNow, indexGroups, matchCommands, paletteRows, registerCommands, type Offered } from './commands.ts'

const noop = () => undefined
const cmd = (id: string, words: string, over: Partial<Offered> = {}): Offered => ({
  id,
  words,
  group: 'go',
  run: noop,
  ...over,
})

const ROOM: Offered[] = [
  cmd('home', 'Home', { key: 'h' }),
  cmd('work', 'Your projects', { key: 'w' }),
  cmd('tasks', 'Go to Tasks'),
  cmd('knowledge', 'Go to Knowledge'),
  cmd('brief', 'Open the brief', { group: 'view', key: 'b' }),
  cmd('mic', 'Microphone on', { group: 'room', key: 'mod+d' }),
  cmd('palette', 'Commands', { group: 'do', key: 'mod+k' }),
]

describe('other words people type (docs/plans/palette-also.md)', () => {
  const light = cmd('light', 'Switch to the light page', { group: 'do', also: ['theme', 'dark', 'mode'] })
  const keys = cmd('keys', 'Keyboard shortcuts', { group: 'do', also: ['keys', 'help'] })
  const help = cmd('help-centre', 'Help centre', { group: 'do' })
  const updates = cmd('updates', 'Go to Updates', { also: ['what changed', 'recap'] })
  const all = [light, keys, help, updates]
  const ids = (q: string) => matchCommands(q, all).map((c) => c.id)
  it('a word only in `also` finds its command', () => {
    assert.deepEqual(ids('dark'), ['light'])
    assert.deepEqual(ids('them'), ['light'])
  })
  it('two words, each its own or in `also`', () => {
    assert.deepEqual(ids('what changed'), ['updates'])
    assert.deepEqual(ids('go recap'), ['updates'])
  })
  it('a command’s own word outranks another’s `also`', () => {
    assert.deepEqual(ids('help'), ['help-centre', 'keys'])
  })
  it('`also` is never said: the index lists the words alone', () => {
    assert.deepEqual(
      indexGroups([{ ...keys, key: 'mod+/' }], false).flatMap((g) => g.rows.map((r) => r.words)),
      ['Keyboard shortcuts'],
    )
  })
})

describe('the registry', () => {
  it('keeps the parts in the order they came, drops what a part cannot run, and forgets a part that leaves', () => {
    const first = registerCommands([cmd('a', 'A'), { id: 'x', words: 'X', group: 'go', run: undefined }])
    const second = registerCommands([cmd('b', 'B')])
    assert.deepEqual(
      commandsNow().map((c) => c.id),
      ['a', 'b'],
    )
    first()
    assert.deepEqual(
      commandsNow().map((c) => c.id),
      ['b'],
    )
    second()
    assert.deepEqual(commandsNow(), [])
  })
})

describe('matching', () => {
  const ids = (q: string) => matchCommands(q, ROOM).map((c) => c.id)
  it('nothing asked: all of them, as they came', () => {
    assert.deepEqual(
      ids(''),
      ROOM.map((c) => c.id),
    )
    assert.deepEqual(
      ids('  '),
      ROOM.map((c) => c.id),
    )
  })
  it('a word starts a word of the command; from the first word first, then a later word, then the group', () => {
    assert.deepEqual(ids('tas'), ['tasks'])
    assert.deepEqual(ids('go'), ['tasks', 'knowledge', 'home', 'work']) // "Go to …" first; then the group "Go"
    assert.deepEqual(ids('kn'), ['knowledge'])
    assert.deepEqual(ids('the'), ['brief', 'mic']) // a later word ("Open the brief") before a group's ("The room")
    assert.deepEqual(ids('room'), ['mic']) // the group's word alone still finds the room's commands
  })
  it('two words both have to start something; accents and case fold', () => {
    assert.deepEqual(ids('go kno'), ['knowledge'])
    assert.deepEqual(ids('go brief'), [])
    assert.deepEqual(ids('MICRÓ'), ['mic'])
  })
  it('nothing matching: none', () => {
    assert.deepEqual(ids('zzz'), [])
  })
  it('of what is found by its name, the first six of a kind, and by the project it is in; the rest is whole', () => {
    const task = (n: number) => ({
      ...cmd(`t${String(n)}`, `Call ${String(n)}`),
      group: 'task' as const,
      of: 'Spring launch',
      typed: true,
    })
    const many = [...ROOM, ...Array.from({ length: 9 }, (_, n) => task(n))]
    assert.equal(paletteRows('call', many, []).length, 6)
    assert.equal(paletteRows('spring', many, []).length, 6)
    assert.deepEqual(
      paletteRows('spring 8', many, []).map((r) => r.command.id),
      ['t8'],
    )
    // With nothing typed none of them is there.
    assert.equal(paletteRows('', many, []).length, ROOM.length)
  })
})

describe('the index', () => {
  it('lists the keyed commands by group in order, the keys as the platform writes them', () => {
    const groups = indexGroups(ROOM, false)
    assert.deepEqual(
      groups.map((g) => [g.label, g.rows.map((r) => `${r.words} ${r.keys}`)]),
      [
        ['Go', ['Home H', 'Your projects W']],
        ['This view', ['Open the brief B']],
        ['The room', ['Microphone on Ctrl+D']],
        ['Do', ['Commands Ctrl+K']],
      ],
    )
    assert.equal(indexGroups(ROOM, true).at(-1)?.rows[0]?.keys, '⌘K')
  })
  it('leaves out a group with no keys', () => {
    assert.deepEqual(indexGroups([cmd('tasks', 'Go to Tasks')], false), [])
  })
})

describe('the palette’s rows', () => {
  const YOU = [
    cmd('you-decide-d1', 'Decide “Ship the retry?”', { group: 'you' }),
    cmd('you-task-t1', '“Implement the PDF retry” waits for you', { group: 'you' }),
  ]
  const all = [...ROOM, ...YOU]
  const rows = (query: string, recent: readonly string[]) =>
    paletteRows(query, all, recent).map((r) => `${r.label} · ${r.command.words}`)
  it('nothing typed: «For you» first, then the recent ones offered now, newest first, then the rest by group without them', () => {
    assert.deepEqual(rows('', ['knowledge', 'gone', 'mic', 'brief', 'tasks']), [
      'For you · Decide “Ship the retry?”',
      'For you · “Implement the PDF retry” waits for you',
      'Recent · Go to Knowledge',
      'Recent · Microphone on',
      'Recent · Open the brief',
      'Go · Home',
      'Go · Your projects',
      'Go · Go to Tasks',
      'Do · Commands',
    ])
  })
  it('punctuation alone is a query that matches nothing, not the blank layout (Codex on #264)', () => {
    assert.deepEqual(rows('?!', ['knowledge']), [])
    assert.deepEqual(rows('🙂', []), [])
    assert.equal(rows('   ', [])[0], 'For you · Decide “Ship the retry?”')
  })
  it('nothing used yet, nothing for you: the groups’ order, as before', () => {
    assert.deepEqual(
      paletteRows('', ROOM, []).map((r) => r.command.id),
      matchCommands('', ROOM).map((c) => c.id),
    )
    assert.equal(paletteRows('', ROOM, [])[0]?.label, 'Go')
  })
  it('typed: ranked by the words as before, each row with its own group; what was used last does not outrank', () => {
    assert.deepEqual(rows('go', ['knowledge']), [
      'Go · Go to Tasks',
      'Go · Go to Knowledge',
      'Go · Home',
      'Go · Your projects',
    ])
  })
})

describe('a query in any script (Codex on #238)', () => {
  it('is a query: words of any script match their own, punctuation alone matches nothing, blank lists all', () => {
    const named = [...ROOM, cmd('ru', 'Открыть бриф'), cmd('zh', '打开 简报')]
    assert.deepEqual(
      matchCommands('откр', named).map((c) => c.id),
      ['ru'],
    )
    assert.deepEqual(
      matchCommands('打开', named).map((c) => c.id),
      ['zh'],
    )
    assert.deepEqual(matchCommands('?!', named), [])
    assert.deepEqual(matchCommands('🙂', named), [])
    assert.equal(matchCommands('   ', named).length, named.length)
  })
})

describe('a command offered only once typed (find-projects.md)', () => {
  const projects = [
    cmd('project:a', 'Open Launch plan', { typed: true }),
    cmd('project:b', 'Open Research notes', { typed: true }),
  ]

  it('stays out of the blank palette, so dozens of projects never crowd it', () => {
    const rows = paletteRows('', [...ROOM, ...projects], [])
    assert.equal(
      rows.some((r) => r.command.id.startsWith('project:')),
      false,
    )
  })

  it('is found by what is typed, and shows under Recent once run', () => {
    assert.deepEqual(
      paletteRows('launch', [...ROOM, ...projects], []).map((r) => r.command.id),
      ['project:a'],
    )
    const recent = paletteRows('', [...ROOM, ...projects], ['project:b'])
    assert.equal(recent.find((r) => r.label === 'Recent')?.command.id, 'project:b')
  })
})
