// The project's board as a card on Home reads it: the record behind a decision or a permission. It is the board the
// project's own screens read, from the same place in the cache, so a card, its larger view and the model under them are
// one read and never say two things.
import { useQuery } from '@tanstack/react-query'
import type { WorkDecisionAnswer } from '@sophia/contracts'
import type { Disposition } from '../../features/work/planning/answers.ts'
import type { BoardView } from '../../features/work/planning/board-view.ts'
import { boardKey } from '../../features/work/planning/project-board.ts'

export interface DecisionDeps {
  /** Who is signed in (the token's subject), and the account's name in the query cache. */
  viewerId: string | null
  name: string
  readBoard: (projectId: string, signal: AbortSignal) => Promise<BoardView>
  /** Sends one answer and reads its receipt; a reply that never came is `unknown`. */
  answer: (projectId: string, body: WorkDecisionAnswer) => Promise<Disposition>
}

export const useNeedBoard = (projectId: string | null, deps: DecisionDeps) =>
  useQuery({
    queryKey: boardKey(projectId ?? '', deps.name),
    queryFn: ({ signal }) => deps.readBoard(projectId ?? '', signal),
    enabled: projectId !== null,
  })
