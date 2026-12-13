import type { DesignProgress, NativeTask, ResearchProgress } from '@sophia/contracts'

interface Outcome {
  message: string
  clear: boolean
}

const NOT_PUBLISHED: Outcome = { message: 'The static design wasn’t published.', clear: true }
const CHECKING: Outcome = { message: 'The request was accepted. Checking its progress.', clear: false }

const RESEARCH_STATE: Record<NativeTask['state'], Outcome> = {
  failed: NOT_PUBLISHED,
  cancelled: { message: 'The task was cancelled.', clear: true },
  outcome_unknown: { message: 'The task’s outcome is unknown.', clear: false },
  pending: { message: 'The accepted request is queued.', clear: false },
  running: CHECKING,
  succeeded: CHECKING,
}

const DESIGN_STATE: Record<DesignProgress['state'], Outcome> = {
  designing: { message: 'Sophia is designing the directions.', clear: false },
  reviewing: { message: 'The candidate is in review.', clear: false },
  published: { message: 'The static design was published.', clear: false },
  failed: NOT_PUBLISHED,
  cancelled: NOT_PUBLISHED,
  superseded: NOT_PUBLISHED,
}

/** The Research GET can settle the HTML handoff without a Design task ever existing. */
export function nativeDesignOutcome(
  research: NativeTask['state'] | undefined,
  html: ResearchProgress['html'],
  design: DesignProgress['state'] | undefined,
): Outcome {
  if (design) return DESIGN_STATE[design]
  if (research === 'succeeded' && html?.state === 'not_started') {
    const reason = html.reason?.trim()
    return { message: reason ? reason.replace(/\.?$/u, '.') : 'The static design didn’t start.', clear: true }
  }
  if (research === 'succeeded' && html?.state === 'failed') return NOT_PUBLISHED
  return research ? RESEARCH_STATE[research] : CHECKING
}
