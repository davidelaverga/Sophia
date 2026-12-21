// The served board for a reader outside the Work view: the pilot's Home answers a decision from it
// (next/home/DecisionChoices.tsx). It is the board's own reader and only this project's board, as the Work view's own
// read has it (ServedWork.tsx): anything else throws, so the read fails as a reply that breaks its contract does, never
// as a board with nothing on it.
import { readBoardView } from './board-view.ts'
import type { BoardView } from './board-view.ts'

export const projectBoard =
  (projectId: string) =>
  (value: unknown): BoardView => {
    const read = readBoardView(value)
    if (!read.ok) throw new Error(read.problems.join('; '))
    if (read.value.project_id !== projectId) throw new Error('$.project_id: another project’s board')
    return read.value
  }
