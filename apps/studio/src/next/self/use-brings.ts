// What one brings to the page (docs/plans/one-table.md): a file let go anywhere on it, or a picture that is pasted. Only where somebody takes it
// (director.ts), who says so where it is nothing that can be taken: a file that was let go is never let go in silence.
import { useEffect, type RefObject } from 'react'
import type { SelfSpaceProps } from '../../features/personal/face/self-props.ts'
import { directorNow } from './director.ts'

const isFile = (e: DragEvent) => e.dataTransfer?.types.includes('Files') === true

/** While something is held over the page it says that it can be let go there. */
export function useBrings(
  root: RefObject<HTMLElement | null>,
  { hidden, covered }: Pick<SelfSpaceProps, 'hidden' | 'covered'>,
): void {
  const off = hidden || covered
  useEffect(() => {
    const el = root.current
    if (!el || off || !directorNow()?.brings) return undefined
    const own = new AbortController()
    const over = (on: boolean) => el.toggleAttribute('data-brings', on)
    const on = <K extends keyof HTMLElementEventMap>(type: K, run: (e: HTMLElementEventMap[K]) => void) =>
      el.addEventListener(type, run, { signal: own.signal })
    on('dragover', (e) => {
      if (!isFile(e)) return
      e.preventDefault()
      over(true)
    })
    on('dragleave', (e) => {
      if (!(e.relatedTarget instanceof Node && el.contains(e.relatedTarget))) over(false)
    })
    on('drop', (e) => {
      if (!isFile(e)) return
      e.preventDefault()
      over(false)
      const file = e.dataTransfer?.files[0]
      if (file) directorNow()?.brings?.(file, { x: e.clientX, y: e.clientY })
    })
    on('paste', (e) => {
      const file = [...(e.clipboardData?.files ?? [])].find(({ type }) => type.startsWith('image/'))
      if (!file) return
      e.preventDefault()
      directorNow()?.brings?.(file, null)
    })
    return () => {
      own.abort()
      over(false)
    }
  }, [root, off])
}
