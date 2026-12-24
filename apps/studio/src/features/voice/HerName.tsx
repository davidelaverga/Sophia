// Sophia's name under her light, as everyone at the table has theirs, and whether she hears anyone (docs/plans/room-says.md). It is the
// one thing nobody who was asked could tell: her light is lit all the same.
import { herState } from './dock-words.ts'
import type { SophiaView } from './sophia-view.ts'

export function HerName({ sophia }: { sophia: SophiaView }) {
  const { says, hears } = herState(sophia)
  return (
    <p className="her-name" data-hears={hears || undefined} role="status">
      <strong>Sophia</strong>
      <span>{`\u00a0· ${says}`}</span>
    </p>
  )
}
