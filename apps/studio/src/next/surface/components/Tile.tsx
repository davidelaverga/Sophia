// One piece of evidence: a report, transcript, request or version, opening its record. A press when an action is bound
// to it; otherwise it is only told.
import { Card } from '@sophia/ui'

export interface TileProps {
  label: string
  sub: string
  kind: 'report' | 'transcript' | 'request' | 'version'
  onOpen?: (() => void) | undefined
}

export function Tile({ label, sub, kind, onOpen }: TileProps) {
  const inside = (
    <>
      <span className="vs-tile-label">{label}</span>
      <span className="vs-tile-sub">{sub}</span>
    </>
  )
  if (!onOpen) {
    return (
      <Card as="div" kind="tile" className="vs-tile" data-kind={kind} role="group">
        {inside}
      </Card>
    )
  }
  return (
    <Card as="button" kind="tile" className="vs-tile" data-kind={kind} onClick={onOpen}>
      {inside}
    </Card>
  )
}
