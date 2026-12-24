// Something Sophia made, used where it stands on the board (docs/plans/made-on-the-board.md): one has come up to the board, and it is there as
// what it is. A page is opened; a prototype is gone through, a screen at a time; a report is leafed through (Book.tsx). A page and a screen are
// isolated as everything she makes is: their address is on the content origin alone, and they are sandboxed with nothing allowed, so
// nothing in them runs, reads the Studio or calls it. What leads from one screen to the next is the Studio's own press, over the place
// where the screen has it: so the board knows where one is. On a phone it comes off the board and has the stage.
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { API_BASE } from '../../../api/base.ts'
import { parsePreviewUrl } from '../../explore/preview-address.ts'
import type { Size } from '../set/ink.ts'
import { useOnBoard } from '../set/look.ts'
import { Book, Pages } from './Book.tsx'
import type { Doing } from './doing.ts'
import { isNarrow, laidOn, partOf, round, sheetOn, type Rect } from './laid.ts'
import type { Kind, Leaf, Making } from './making.ts'
import { matrixOf, onto } from './quad.ts'

const contentOrigin = (import.meta as { env?: Partial<ImportMetaEnv> }).env?.VITE_SOPHIA_PREVIEW_ORIGIN ?? ''

/** Its address, where that is on the content origin and on no other; null otherwise, and only its picture is there. */
function framed(address: string | null): string | null {
  const [url, content] = [address === null ? null : parsePreviewUrl(address), parsePreviewUrl(contentOrigin)]
  const own = [window.location.origin, parsePreviewUrl(API_BASE || '/', window.location.origin)?.origin]
  return url && content && url.origin === content.origin && !own.includes(url.origin) ? url.href : null
}

interface Props {
  made: Making
  doing: Doing
  /** The board it is on, as one at their seat has it. */
  size: Size
  turn: (leaf: number) => void
}

/** One leaf, live; it is there once it can be read. */
function Live({ leaf, title, children }: { leaf: Leaf; title: string; children?: ReactNode }) {
  const [read, setRead] = useState(false)
  const src = framed(leaf.opens)
  if (!src) return null
  return (
    <div className="made-live" data-read={read || undefined}>
      <iframe src={src} title={title} sandbox="" referrerPolicy="no-referrer" onLoad={() => setRead(true)} />
      {read && children}
    </div>
  )
}

const part = (n: number) => `${String(n * 100)}%`
/** Where it is pressed to come to another screen: named as the screen has it. */
function Ways({ made: { ways, leaves }, leaf, turn }: Pick<Props, 'made' | 'turn'> & { leaf: Leaf }) {
  return ways
    .filter((w) => w.from === leaf.id)
    .map(({ id, to, label, x, y, w, h }) => {
      const at = leaves?.findIndex((l) => l.id === to) ?? -1
      const style = { left: part(x), top: part(y), width: part(w), height: part(h) }
      return at < 0 ? null : (
        <button key={id} type="button" className="made-way" aria-label={label} style={style} onClick={() => turn(at)} />
      )
    })
}

interface Inside {
  kind: Kind
  children: ReactNode
}
/** On the board: over the place it has there, leaning as that does. It is read on the way there, and seen once the eye has come. */
function OnBoard({ at, size, own, kind, children }: { at: Rect; size: Size; own: Size } & Inside) {
  const seen = useOnBoard(partOf(at, size))
  if (!seen) return null
  const { corners, there } = seen
  const style: CSSProperties = { width: own.w, height: own.h, transform: matrixOf(onto(corners, own.w, own.h)) }
  return (
    <div className="made-open" data-kind={kind} data-coming={!there || undefined} style={style}>
      {children}
    </div>
  )
}

/** Off it, on a phone: a page is as wide as that is, and a screen as large as fits. */
function OffBoard({ kind, own, children }: { own: Size } & Inside) {
  const box = useRef<HTMLDivElement>(null)
  const [k, setK] = useState(0)
  const { w, h } = own
  useLayoutEffect(() => {
    const is = box.current?.getBoundingClientRect()
    if (is) setK(Math.min(is.width / w, is.height / h))
  }, [w, h])
  const fits: CSSProperties = { width: w, height: h, transform: `translate(-50%, -50%) scale(${String(k)})` }
  return (
    <div ref={box} className="made-open" data-kind={kind} data-own>
      {kind !== 'prototype' ? (
        children
      ) : (
        <div className="made-fits" style={fits}>
          {children}
        </div>
      )}
    </div>
  )
}

export function Opened({ made, doing, size, turn }: Props) {
  const { kind, leaves, size: one } = made
  const [narrow, all] = [isNarrow(size), leaves ?? []]
  const leaf = all[Math.min(doing.leaf, all.length - 1)]
  if (!leaf) return null
  const book = narrow ? <Pages leaves={all} /> : <Book leaves={all} at={doing.leaf} turn={turn} />
  const live = (
    <Live key={leaf.opens} leaf={leaf} title={all.length > 1 ? `${made.title}: ${leaf.label}` : made.title}>
      <Ways {...{ made, leaf, turn }} />
    </Live>
  )
  const [is, own] = kind === 'report' ? [book, { w: one.w * 2, h: one.h }] : [live, one]
  if (narrow) return <OffBoard {...{ kind, own }}>{is}</OffBoard>
  const open = laidOn(made, doing, size).filter((l) => l.open)
  const at = round(open.map((l) => l.at)) ?? sheetOn(size, true)
  return <OnBoard {...{ kind, own, at, size }}>{is}</OnBoard>
}
