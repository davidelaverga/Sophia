// Mounted by features/studio/ProjectShell.tsx beside today's room while the pilot is on (VP-08). The Studio loop is the
// room's `build` lens: while that lens is the one shown, the loop is drawn on the room's stage, in the pilot's own root.
// The room keeps its lens bar, its dock (the way into the room) and its chat; the pilot edits none of them.
import { useLayoutEffect } from 'react'
import { createPortal } from 'react-dom'
import { accountOf } from '../../app/auth-callback.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { VISION } from '../../app/vision.ts'
import { NextStudio } from './NextStudio.tsx'
import { useBuildStage } from './use-build-stage.ts'
import { NO_SESSION } from './words.ts'
import '../theme/violet.css'
import './studio-room.css'

interface Props {
  projectId: string
  identity: Identity
  /** The member's id, once the membership is known: a comment is saved as theirs. */
  actorId: string | undefined
  /** The design session the address names, if it names one. */
  sessionId: string | undefined
}

/** The design session to show: the address's own, else the one a link names (`?loop=`), else none. */
const sessionOf = (named: string | undefined): string | null =>
  named ?? new URLSearchParams(window.location.search).get('loop')

/** The root's mark while the loop is offered: the room's sheet for it (studio-room.css) answers to it. */
const OFFERED = 'data-next-studio'

export default function NextStudioMount({ projectId, identity, actorId, sessionId }: Props) {
  const stage = useBuildStage()
  // Without the vision's lenses the room offers two, Converse and Build: said on the root, so the sheet can say it.
  useLayoutEffect(() => {
    document.documentElement.setAttribute(OFFERED, VISION ? 'all' : 'two')
    return () => document.documentElement.removeAttribute(OFFERED)
  }, [])
  if (!stage) return null
  const session = sessionOf(sessionId)
  const scope = { projectId, sessionId: session ?? '', token: identity.token, actorId: actorId ?? '' }
  return createPortal(
    <div data-next className="vt-root" role="region" aria-label="Build: versions and comments">
      {session ? (
        <NextStudio key={session} scope={scope} account={accountOf(identity)} />
      ) : (
        <p className="vt-empty">{NO_SESSION}</p>
      )}
    </div>,
    stage,
  )
}
