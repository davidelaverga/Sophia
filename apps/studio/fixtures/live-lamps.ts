// «Good night» puts the light out in all of the app, and «good morning» puts it on (docs/plans/night.md): it is done at once, with no model asked.
import { note } from '../src/next/self/acts.ts'
import { nightNow } from '../src/app/night.ts'
import { chooseLight } from '../src/app/turn-light.ts'
import { saysIt } from './live-letter.ts'
import { lightAsked } from './live-lamps-said.ts'

/** Whether that was it. */
export function turnsLight(says: string): boolean {
  const to = lightAsked(says)
  if (!to) return false
  const isSo = nightNow() === (to === 'dark')
  chooseLight(to)
  note(to === 'dark' ? 'Put the light out' : 'Put the light on')
  const greets = /good/iu.test(says)
  const words = greets
    ? to === 'dark'
      ? 'Good night.'
      : 'Good morning.'
    : isSo
      ? 'It already is.'
      : to === 'dark'
        ? 'There, softer.'
        : 'There, brighter.'
  saysIt(
    `You have just ${to === 'dark' ? 'put the light out' : 'put the light on'} in the page, as they asked. Say only: “${words}”`,
    words,
  )
  return true
}
