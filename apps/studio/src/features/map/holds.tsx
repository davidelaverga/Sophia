// Whose what lies on the table is (order-round.ts): a name on the wood under it, for whoever isn't seen on their seat. Who is
// has it under them (people.tsx). The pointer on a name lights what they have; a screen reader has it from each task.
import type { Hold } from './map-layout.ts'
import { placed } from './words.ts'

export function Holds({ holds, onWho }: { holds: readonly Hold[] | undefined; onWho: (id: string | null) => void }) {
  if (!holds) return null
  return (
    <div className="map-holds" aria-hidden>
      {holds
        .filter((h) => !h.seated)
        .map((h) => (
          <span
            key={h.id}
            className="map-hold"
            data-who={h.id === 'you' || h.id === 'sophia' ? h.id : undefined}
            data-ends={h.ends || undefined}
            {...placed(h, 0)}
            onPointerEnter={() => onWho(h.id)}
            onPointerLeave={() => onWho(null)}
          >
            {h.name}
          </span>
        ))}
    </div>
  )
}
