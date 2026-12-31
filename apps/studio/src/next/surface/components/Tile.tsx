// One piece of evidence: a report, transcript, request or version, a time that matters, or someone's own words,
// opening its record. A press when an action is bound to it, and then it says so: it answers the pointer and carries a
// small arrow, since a press on it leaves Home for the record. Otherwise it is only told.
import { Card, Icon } from '@sophia/ui'

export interface TileProps {
  label: string
  sub: string
  kind: 'report' | 'transcript' | 'request' | 'version' | 'time' | 'asked' | 'quote'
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
      <span className="vs-tile-go" aria-hidden>
        <Icon name="forward" size={14} />
      </span>
    </Card>
  )
}
