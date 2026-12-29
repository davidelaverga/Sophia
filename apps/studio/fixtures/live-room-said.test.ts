import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isRoomSaid } from './live-room-said.ts'

test('it is taken into the project’s room by whoever says so', () => {
  for (const one of [
    'Show it to the team',
    'put this on the project’s board',
    'Let’s show it in the room',
    'take it to the project',
    'share this with everyone',
    'Show the team',
    'llévalo a la sala',
    'enséñalo al equipo',
  ])
    assert.equal(isRoomSaid(one), true, one)
  for (const one of [
    'Don’t show it to the team',
    'Show me my week',
    'Write to the team that I’m late',
    'How do I show it to the team?',
    'put it on the calendar',
    'What is the project about?',
    'Show me the way to the station',
  ])
    assert.equal(isRoomSaid(one), false, one)
})
