// How one speaks to her in a project (hers.ts has it at the foot): where someone tells the talk what goes on, by voice; and else by what this device hears
// and nobody else does (features/personal/dictation.ts), which is asked as if it was written. In the call one speaks to all of it.
import { useEffect } from 'react'
import { canSpeak, writesInField } from '../../features/map/hers.ts'
import { useDictation } from '../../features/personal/dictation.ts'
import { hers, rest } from '../self/acts.ts'
import { directorNow } from '../self/director.ts'
import { comesToRoom, leavesRoom } from '../self/elsewhere.ts'
import { now } from '../self/store.ts'
import { asksOf, letsGo } from './tells.ts'

function heard(words: string): void {
  if (now().her?.is === 'listen') rest()
  if (asksOf(words)) return
  leavesRoom()
  writesInField(words)
}
export function useSpeak(inCall: boolean, talks: boolean): void {
  const { available, listening, said, start, stop } = useDictation(heard, inCall)
  const director = directorNow()
  const isAloud = director?.inProject !== undefined
  useEffect(() => {
    if (!listening) return undefined
    letsGo()
    comesToRoom()
    hers('listen', 'is listening', { short: 'Your voice stays on this device.' })
    return () => {
      if (now().her?.is === 'listen') rest()
    }
  }, [listening])
  useEffect(() => {
    if (said === null) return
    comesToRoom()
    hers('stopped', '', { name: said, acts: [{ label: 'OK', quiet: true, run: rest }] })
  }, [said])
  useEffect(() => {
    if (inCall || talks) return undefined
    const talk = () => {
      letsGo()
      comesToRoom()
      director?.talks()
    }
    if (isAloud) canSpeak({ label: 'Talk to Sophia', on: false, run: talk })
    else if ((director === null || director.onlyTalks) && available)
      canSpeak({ label: listening ? 'Stop' : 'Speak instead', on: listening, run: listening ? stop : start })
    return () => canSpeak(null)
  }, [inCall, talks, isAloud, director, available, listening, start, stop])
}
