import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { asked, type Has } from './asked.ts'

const HAS: Has = {
  tasks: ['Send Ana the two contracts', 'Check the booking form on a phone', 'Check the photos'],
  projects: ['Clinic launch', 'Autumn campaign', 'Winter campaign', 'Diseño de la reserva'],
  marked: true,
}
const is = (text: string, has = HAS) => asked(text, has)

describe('what is written asks for something Home has', () => {
  it('to mark a task as done, by enough of its name', () => {
    const name = 'Send Ana the two contracts'
    for (const text of [
      'Mark the two contracts as done.',
      'mark send ana the two contracts done',
      'I finished the contracts',
    ])
      assert.deepEqual(is(text), { does: 'marks', name }, text)
    assert.deepEqual(is('Can you tick off the booking form, please?'), {
      does: 'marks',
      name: 'Check the booking form on a phone',
    })
  })
  it('to open a project, with or without its accents', () => {
    assert.deepEqual(is('Open Clinic launch'), { does: 'opens', name: 'Clinic launch' })
    assert.deepEqual(is('Sophia, take me to the clinic launch now'), { does: 'opens', name: 'Clinic launch' })
    assert.deepEqual(is('open diseno'), { does: 'opens', name: 'Diseño de la reserva' })
  })
  it('as it is said aloud, with all that comes round it', () => {
    assert.deepEqual(is('Now open the clinic launch.'), { does: 'opens', name: 'Clinic launch' })
    assert.deepEqual(is('Okay, so, um, just show me my day then'), { does: 'shows', piece: 'today' })
    assert.deepEqual(is('Great, thank you. And could you mark the two contracts as done, please?'), {
      does: 'marks',
      name: 'Send Ana the two contracts',
    })
    assert.equal(is('No, don’t open the clinic launch'), null)
  })
  it('and asks which where more than one is meant, or none was named', () => {
    assert.deepEqual(is('Open the campaign'), {
      does: 'which',
      of: 'project',
      names: ['Autumn campaign', 'Winter campaign'],
    })
    assert.deepEqual(is('Open a project'), { does: 'which', of: 'project', names: HAS.projects })
    assert.deepEqual(is('mark check as done'), {
      does: 'which',
      of: 'task',
      names: ['Check the booking form on a phone', 'Check the photos'],
    })
  })
  it('to undo it, while there is something to undo', () => {
    assert.deepEqual(is('Undo that, please.'), { does: 'undoes' })
    assert.equal(is('Undo that, please.', { ...HAS, marked: false }), null)
  })
  it('to see the day, the notes or the projects', () => {
    for (const text of ['What’s my schedule today?', 'Show me my day', 'my day', 'What are my meetings?'])
      assert.deepEqual(is(text), { does: 'shows', piece: 'today' }, text)
    assert.deepEqual(is('Read me my notes'), { does: 'shows', piece: 'notes' })
    assert.deepEqual(is('show my projects'), { does: 'shows', piece: 'projects' })
    assert.deepEqual(is('Now open my notes.'), { does: 'shows', piece: 'notes' })
  })
  it('and nothing that is for her to answer, whatever words of theirs it has', () => {
    for (const text of [
      'Open up about why the clinic launch worries me',
      'How do I mark the contracts as done without Ana noticing?',
      'I want to write to my sister',
      'The clinic launch is today',
      'What should I do today?',
      'Mark is done with me',
      'open',
      'go to bed',
      'I did it',
      '',
    ])
      assert.equal(is(text), null, text)
  })
})
