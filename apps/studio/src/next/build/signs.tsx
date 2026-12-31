// One small sign for each place a Build can be (VP-09), drawn in one line in the ink of what it sits in.
import type { ReactNode } from 'react'
import type { ReportStage } from './report-view.ts'

const SIGN = {
  width: 18,
  height: 18,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  focusable: false,
} as const

const SHAPES: Record<ReportStage, ReactNode> = {
  // An arrow about to leave: not handed over yet.
  none: <path d="M5 12h12M13 7l5 5-5 5" />,
  // Three blocks, one going on top: being built.
  building: <path d="M4 20h7v-6H4zM13 20h7v-6h-7zM8.5 12h7V6h-7z" />,
  // A dashed ring with a question's dot: said, not confirmed.
  unconfirmed: (
    <>
      <circle cx="12" cy="12" r="8.5" strokeDasharray="3 3.4" />
      <path d="M12 8v5M12 16.5h.01" />
    </>
  ),
  // An arrow turning back: it came back.
  returned: <path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" />,
  // A ring with a bar: the check did not pass.
  'check-failed': (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M8.5 12h7" />
    </>
  ),
  // A ring with a tick: back and checked.
  checked: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="m8 12.5 3 3 5-6" />
    </>
  ),
}

export function StageSign({ stage }: { stage: ReportStage }) {
  return (
    <span className="vb-sign" data-stage={stage}>
      <svg {...SIGN}>{SHAPES[stage]}</svg>
    </span>
  )
}
