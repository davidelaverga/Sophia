// Something Sophia made, opened where it stands on the board (docs/plans/made-on-the-board.md): one has come up to the board, and it is used
// there. It is isolated as everything she makes is: its address is on the content origin alone, and it is sandboxed with nothing
// allowed, so nothing in it runs, reads the Studio or calls it. On a phone it comes off the board and has the stage, as wide as that is: it is
// read there, and pressed with a thumb.
import { useState } from 'react'
import { API_BASE } from '../../../api/base.ts'
import { parsePreviewUrl } from '../../explore/preview-address.ts'
import { useOnBoard } from '../set/look.ts'
import { isNarrow, sheetPart } from './make-ink.ts'
import type { Size } from '../set/ink.ts'
import { matrixOf, onto } from './quad.ts'

/** The page it is, whatever the room it has. */
const PAGE = { width: 1280, height: 800 }
const contentOrigin = (import.meta as { env?: Partial<ImportMetaEnv> }).env?.VITE_SOPHIA_PREVIEW_ORIGIN ?? ''

/** Its address, where that is on the content origin and on no other; null otherwise, and only its picture is there. */
function framed(address: string | null): string | null {
  const [url, content] = [address === null ? null : parsePreviewUrl(address), parsePreviewUrl(contentOrigin)]
  const own = [window.location.origin, parsePreviewUrl(API_BASE || '/', window.location.origin)?.origin]
  return url && content && url.origin === content.origin && !own.includes(url.origin) ? url.href : null
}

interface Props {
  address: string | null
  title: string
  /** The board it is on, as one at their seat has it. */
  size: Size
}

export function OpenPage({ address, title, size }: Props) {
  const corners = useOnBoard(sheetPart(size))
  const [read, setRead] = useState(false)
  const src = framed(address)
  if (!corners || !src) return null
  const own = isNarrow(size)
  return (
    <iframe
      className="made-open"
      data-read={read || undefined}
      src={src}
      title={title}
      sandbox=""
      referrerPolicy="no-referrer"
      data-own={own || undefined}
      {...(own ? {} : { ...PAGE, style: { transform: matrixOf(onto(corners, PAGE.width, PAGE.height)) } })}
      onLoad={() => setRead(true)}
    />
  )
}
