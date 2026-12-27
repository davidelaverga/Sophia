// Someone in a panel: the figure they made, their picture, or their initial in their own light, as on Home (Person.tsx).
import { lazy, Suspense, type CSSProperties } from 'react'
import { accountOf } from '../auth-callback.ts'
import { Avatar } from '../Avatar.tsx'
import type { Identity } from '../dev-identity.ts'
import { MAP } from '../map.ts'
import { NEXT } from '../next.ts'

const Face =
  import.meta.env.VITE_SOPHIA_MAP === '1' && NEXT
    ? lazy(() => import('../../features/figure/Face.tsx').then((m) => ({ default: m.StillFace })))
    : null

type Shown = Pick<Identity, 'name' | 'displayName' | 'avatarUrl'>

interface Props {
  id: string
  shown: Shown
  size: number
  /** Whoever goes from one page of a panel to the next (travels.ts). */
  travels?: string
}

export function Someone({ id, shown, size, travels }: Props) {
  const plain = <Avatar identity={shown} />
  const style: CSSProperties & Record<'--someone', string> = { '--someone': `${size}px` }
  return (
    <span className="panel-someone" style={style} data-travels={travels} aria-hidden>
      {MAP && Face ? (
        <Suspense fallback={plain}>
          <Face id={id}>{plain}</Face>
        </Suspense>
      ) : (
        plain
      )}
    </span>
  )
}

/** Whoever is signed in. */
export const Me = ({ identity, size }: { identity: Identity; size: number }) => (
  <Someone id={accountOf(identity)} shown={identity} size={size} travels="me" />
)
