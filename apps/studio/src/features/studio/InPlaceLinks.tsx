// Links of the Studio's own in a message, followed in place (docs/plans/studio-links-in-place.md): within this project a
// link shows its view, names in the address what its fragment names (the view that holds it opens it, useAddressed) and
// opens its report in the viewer, and the call stays; a report open that it doesn't name closes. One to another project
// opens it here, where the app can (`onOpenProject`), and the call goes on in its head. LinkedText reads it; anything
// else opens in a new tab.
import { useCallback, type ReactNode } from 'react'
import { followHere, InPlace, inStudio, isThisProject, type InStudio } from '../../app/in-place.ts'
import type { View } from '../../app/route.ts'
import { useDocumentViewer } from '../artifacts/DocumentViewer.tsx'
import { ADDRESS_NAMED } from '../resources/useAddressed.ts'

interface Props {
  projectId: string
  view: View
  onShow: (view: View) => void
  /** Opens another project at where a link names; absent, its links keep their new tab. */
  onOpenProject?: ((at: InStudio) => void) | undefined
  children: ReactNode
}

export function InPlaceLinks({ projectId, view, onShow, onOpenProject, children }: Props) {
  const viewer = useDocumentViewer()
  const followOf = useCallback(
    (href: string) => {
      const at = inStudio(href, window.location.origin)
      if (!at) return null
      if (!isThisProject(at, projectId)) return onOpenProject ? () => onOpenProject(at) : null
      return () =>
        followHere(at, {
          view,
          show: onShow,
          path: () => window.location.pathname,
          shown: viewer?.shown ?? null,
          open: (r) => viewer?.open({ artifactId: r.artifactId, versionId: r.versionId, format: r.format }),
          leave: (push) => viewer?.leave(push),
          // After the view's own push, which carries no fragment, as a link followed (project-go.tsx).
          name: (hash) => {
            const { pathname, search } = window.location
            window.history.replaceState(window.history.state, '', `${pathname}${search}${hash}`)
            window.dispatchEvent(new Event(ADDRESS_NAMED))
          },
        })
    },
    [projectId, view, onShow, onOpenProject, viewer],
  )
  return <InPlace.Provider value={followOf}>{children}</InPlace.Provider>
}
