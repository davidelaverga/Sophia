// Whoever comes in for the first time is welcomed by the room's own board (docs/plans/nothing-over-the-page.md): who brought them and what it is for, before
// all the rest it knows. It is so while they are in the room this once; what is under way is one press away.
import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getMission } from '../../../api/mission.ts'
import { endWelcome, readWelcome, welcomeFor, welcomeWords } from '../../access/welcome.ts'
import { missionKey } from '../../mission/mission-view.ts'
import type { Project } from './use-knows.ts'

/** Gone from the room for more than a moment, they have seen it. */
const GONE = 400

export function useWelcomed({ projectId, identity, snapshot }: Project) {
  const [welcome, setWelcome] = useState(() => welcomeFor(readWelcome(), projectId, Date.now()))
  const { data } = useQuery({
    queryKey: missionKey(projectId),
    queryFn: () => getMission(identity.token, projectId),
    enabled: welcome !== null,
  })
  const is = welcome !== null
  useEffect(() => {
    if (!is) return undefined
    clearTimeout(leaving)
    return () => {
      leaving = setTimeout(endWelcome, GONE)
    }
  }, [is])
  if (!welcome) return null
  const mission = data?.mission
  const words = welcomeWords(welcome, {
    title: snapshot.title,
    purpose: mission ? (mission.purpose ?? mission.statement) : null,
    goals: snapshot.goals.length,
  })
  const rest = () => {
    endWelcome()
    setWelcome(null)
  }
  return { head: words.title, note: `${words.who} ${words.forWhat ?? `${words.goals}.`}`, rest }
}
let leaving: ReturnType<typeof setTimeout> | undefined
