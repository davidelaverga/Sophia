// The Build report as stages. Unknown has its own shape and reads "not confirmed": it never looks done.
import { stageLabel, STAGE_WORDS } from './stage-view.ts'
import type { StageFacts } from './stage-view.ts'

export interface StageListProps {
  stages: readonly StageFacts[]
}

export function StageList({ stages }: StageListProps) {
  return (
    <ol className="vs-stages" aria-label="Build stages">
      {stages.map((stage) => (
        <li key={stage.name} className="vs-stage" data-state={stage.state} aria-label={stageLabel(stage)}>
          <span className="vs-stage-mark" aria-hidden />
          <span className="vs-stage-name">{stage.name}</span>
          <span className="vs-stage-word">{STAGE_WORDS[stage.state]}</span>
          {stage.at !== null && <span className="vs-stage-at">{stage.at}</span>}
        </li>
      ))}
    </ol>
  )
}
