// A sheet: the Studio's panel over the page, for what needs the whole attention for a moment (passkeys, your data,
// unlocking the personal space, how privacy works, a task, a resource, inviting). The frame is the kit's (SheetFrame:
// the veil, the panel, its head with Close, its body); this wires the Studio around it: it is modal (useDialog: the
// focus moves in and back, Tab stays inside, Escape closes), and while a call is live the call's switches sit under
// its head (SheetCall), since the sheet covers the room's own. A sheet with a head of its own (a resource) gives
// `head` and `label`; one with tabs or keys of its own gives `top`, `onKeyDown` and its `panelRef`. On a phone it
// rises from the bottom (theme.css). Where the pilot's look is on, it is one surface that grows out of what was pressed and
// goes back into it, and one goes on and back in it (panel/usePanel.ts).
import { useContext, useRef, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { SheetFrame } from '@sophia/ui'
import { SheetCall } from './call-in-reach.tsx'
import { usePanel } from './panel/usePanel.ts'
import { ShortcutScope } from './shortcuts.ts'
import { useDialog } from './useDialog.ts'

interface Props {
  /** The title's id, which names the dialog (when the head is the title). */
  id?: string
  title?: string
  /** A head of the sheet's own instead of the title, and then its name. */
  head?: ReactNode
  label?: string
  onClose: () => void
  /** Where the focus goes on closing when what opened the sheet is gone (useDialog). */
  returnTo?: () => HTMLElement | null
  /** Presses in the head before Close. */
  actions?: ReactNode
  /** Under the head, after the call's switches: a strip of tabs. */
  top?: ReactNode
  className?: string
  headClassName?: string
  /** The panel, when the sheet takes keys or focus of its own (page turns); else the sheet keeps one. */
  panelRef?: RefObject<HTMLDivElement | null>
  onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void
  data?: Record<string, string | undefined>
  children: ReactNode
}

export function Sheet(props: Props) {
  const { onClose, returnTo, panelRef, top, children, ...frame } = props
  const own = useRef<HTMLDivElement>(null)
  const panel = panelRef ?? own
  const surface = usePanel(panel, onClose, returnTo)
  const inSight = useContext(ShortcutScope)
  useDialog(panel, onClose, returnTo)
  const sheet = (
    <SheetFrame
      {...frame}
      panelRef={panel}
      onClose={onClose}
      onBack={surface.back}
      // Left open in a project that is kept out of sight for its call, it is out of sight with it.
      away={surface.grows && !inSight}
      under={
        surface.grows && (
          <svg ref={surface.paper} className="panel-paper" aria-hidden>
            <path />
          </svg>
        )
      }
      top={
        <>
          <SheetCall />
          {top}
        </>
      }
    >
      {children}
    </SheetFrame>
  )
  // Over all of the page, wherever in it what opened it is: under a bar, or in what moves, it would be held there.
  return surface.grows ? createPortal(sheet, document.body) : sheet
}
