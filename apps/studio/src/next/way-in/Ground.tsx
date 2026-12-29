// What the way in stands on, and every page there is before anyone is in or beside it (Standing.tsx, Paper.tsx): Home's own ground, with her name
// where Home's bar has it.
// Home's own sheets, in the order Home has them: what is here first is first there too.
import '../theme/violet.css'
import '../theme/field.css'
import '../theme/orb.css'
import '../home/home.css'
import '../theme/board.css'
import '../home/board-page.css'
import '../theme/night.css'
import '../home/dock.css'
import type { ReactNode, RefObject } from 'react'
import { Mark } from '../../app/Mark.tsx'
import { GROUND } from '../../features/home/pieces.ts'
import './way-in.css'

export function Ground({
  children,
  page,
  evening,
}: {
  children: ReactNode
  page: RefObject<HTMLElement | null>
  evening: boolean
}) {
  return (
    <main ref={page} data-next className={`${GROUND} wi`} data-boards data-evening={evening || undefined} data-content>
      <div className="vh-page" data-board>
        <div className="vh-top">
          <div className="vp-top">
            <span className="vp-brand">
              <Mark size={24} />
              <span className="vp-brand-word">Sophia</span>
            </span>
          </div>
        </div>
        {children}
      </div>
    </main>
  )
}
