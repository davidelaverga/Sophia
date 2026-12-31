// The palette (docs/plans/commands.md): ⌘K, a dialog in the middle of the screen with the kit's search field over the
// commands the page offers now; typing narrows them, ↑ ↓ move, Enter runs, Escape closes and gives the focus back. With
// nothing typed, what waits on the viewer leads («For you»), then what was run last («Recent»;
// docs/plans/palette-knows.md).
import {
  lazy,
  Suspense,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type KeyboardEvent,
  type PointerEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { Search } from '@sophia/ui'
import { paletteRows, type Offered, type PaletteRow } from './commands.ts'
import { noteRun, readRecent } from './palette-recent.ts'
import { usePanel } from './panel/usePanel.ts'
import { keyLabel, onMac } from './shortcuts.ts'
import { useOffered } from './useCommands.ts'
import { SheetCall } from './call-in-reach.tsx'
import { useDialog } from './useDialog.ts'
import { useEverywhere } from './everywhere.ts'
import { NEXT } from './next.ts'
import { inPilot } from './yours.ts'
import type { EverythingProps } from '../features/search/Everything.tsx'

/** What there is in every project (docs/plans/navigation.md): its own chunk, here once one looks for something; without it the page's own is offered. The
 * build's own constant comes first, so that without the flag the bundler has no such chunk. */
const Everything =
  import.meta.env.VITE_SOPHIA_MAP === '1' && NEXT
    ? lazy(async (): Promise<{ default: ComponentType<EverythingProps> }> => {
        try {
          return { default: (await import('../features/search/Everything.tsx')).Everything }
        } catch {
          return { default: NotHere }
        }
      })
    : null
function NotHere({ onRead }: EverythingProps) {
  useEffect(() => onRead(false), [onRead])
  return null
}

interface Props {
  onClose: () => void
  /** Where the project has Search (`/`): Enter on nothing matching opens it. */
  onSearch?: (() => void) | undefined
}

/** What is typed, what it names, which row is active, and what the keys do. */
function usePalette({ onClose, onSearch }: Props) {
  // The palette's own command (Commands) is not offered inside it: run, it would close and reopen the same palette with
  // nothing changed (Codex on #238).
  const offered = useOffered()
  const all = useMemo(() => offered.filter((c) => c.id !== 'commands'), [offered])
  const [query, setQuery] = useState('')
  const [at, setAt] = useState(0)
  // What was run last, read once as the palette opens.
  const [recent] = useState(readRecent)
  const rows = useMemo(() => paletteRows(query, all, recent), [query, all, recent])
  const shown = rows.map((r) => r.command)
  const active = shown[Math.min(at, Math.max(shown.length - 1, 0))]
  const pick = (command: Offered) => {
    onClose()
    // «For you» names things that pass: only the rest is kept as run last.
    if (command.group !== 'you') noteRun(command.id)
    command.run()
  }
  const type = (text: string) => {
    setQuery(text)
    setAt(0)
  }
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.nativeEvent.isComposing) return // an IME's candidate keys are the field's, not the list's (Codex on #238)
    // Only the field's and the list's keys: a live call's switches over the field take their own Enter (Codex on #238).
    if (!(e.target instanceof Element) || !e.target.closest('.palette-field, [role="listbox"]')) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      // An empty list keeps the index at its first row, for one arriving meanwhile (Codex on #238).
      setAt((was) => Math.max(0, Math.min(was + (e.key === 'ArrowDown' ? 1 : -1), shown.length - 1)))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (active) pick(active)
      else if (onSearch && query.trim() !== '') {
        onClose()
        onSearch()
      }
    }
  }
  return { query, type, rows, shown, active, setAt, pick, onKey }
}

function Row({
  id,
  row: { command, label },
  same,
  active,
  onPick,
  onPoint,
}: {
  id: string
  row: PaletteRow
  /** Of the same kind as the one before it, which has said so. */
  same: boolean
  active: boolean
  onPick: () => void
  onPoint: () => void
}) {
  return (
    <li id={id} role="option" aria-selected={active} className="palette-row" onPointerMove={onPoint} onClick={onPick}>
      <span className="palette-group" data-same={same || undefined}>
        {label}
      </span>
      <span className="palette-words">{command.words}</span>
      {command.of !== undefined && <span className="palette-of">{command.of}</span>}
      {command.key !== undefined && <kbd>{keyLabel(command.key, onMac)}</kbd>}
    </li>
  )
}

const NOTHING = inPilot('Nothing by that name.', 'Nothing does that.')
const INSTEAD = inPilot('Enter searches inside this project.', 'Enter searches the project instead.')

/** The rows; when nothing matches, the list stays (the field controls it) and a status says so (Codex on #238). */
interface RowsProps {
  id: string
  p: ReturnType<typeof usePalette>
  canSearch: boolean
  /** What there is in every project is still on its way. */
  reading: boolean
}
function Rows({ id, p, canSearch, reading }: RowsProps) {
  const none = p.shown.length === 0
  return (
    <>
      <p className={none ? 'palette-none' : 'sr-only'} role="status">
        {none && (reading ? 'Looking in your projects…' : canSearch ? `${NOTHING} ${INSTEAD}` : NOTHING)}
      </p>
      <List id={id} p={p} />
    </>
  )
}

/** The listbox the field controls, mounted even while empty. */
function List({ id, p }: { id: string; p: ReturnType<typeof usePalette> }) {
  return (
    <ul id={id} className="palette-list" role="listbox" aria-label="Commands" hidden={p.rows.length === 0}>
      {p.rows.map((row, i) => (
        <Row
          key={row.command.id}
          // By its place, not the command's id: an id from the service may hold spaces, which an element's id may not
          // (Codex P2 on #264).
          id={`${id}-${String(i)}`}
          row={row}
          same={p.rows[i - 1]?.label === row.label}
          active={row.command === p.active}
          onPick={() => p.pick(row.command)}
          onPoint={() => p.setAt(i)}
        />
      ))}
    </ul>
  )
}

/** Where the page is asked: the field at its foot, or Sophia on one's Home. */
const askedAt = () =>
  [...document.querySelectorAll('.map-field-box, .hb-her')].find((el) => el.checkVisibility()) ?? null

export function Palette(props: Props) {
  const panel = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const surface = usePanel(panel, props.onClose, undefined, askedAt)
  useDialog(panel, props.onClose)
  // The field, not the panel, takes the focus: typing is what the palette is for.
  useEffect(() => field.current?.focus(), [])
  const p = usePalette(props)
  const listId = useId()
  const everywhere = useEverywhere()
  const [reading, setReading] = useState(Everything !== null && everywhere !== null)
  // The row the keys chose stays in the list's view, the focus staying in the field.
  // One id for the active row, by its place, for the scroll and the field's `aria-activedescendant` alike (Codex on #283).
  const activeId = p.active ? `${listId}-${String(p.rows.findIndex((r) => r.command === p.active))}` : null
  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' })
  }, [activeId])
  const onVeil = (e: PointerEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) props.onClose()
  }
  const palette = (
    <div className="sheet-backdrop palette-veil" data-grows={surface.grows || undefined} onPointerDown={onVeil}>
      {surface.grows && (
        <svg ref={surface.paper} className="panel-paper" aria-hidden>
          <path />
        </svg>
      )}
      <div
        ref={panel}
        className="palette"
        role="dialog"
        aria-modal="true"
        aria-label="Commands"
        tabIndex={-1}
        onKeyDown={p.onKey}
      >
        {/* A live call's switches stay in reach under the veil, as in every sheet (call-in-reach.tsx). */}
        <SheetCall />
        <Search
          ref={field}
          className="palette-field"
          role="combobox"
          aria-label="Command"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={activeId ?? undefined}
          autoComplete="off"
          placeholder={inPilot('Find a project, a report, a task…', 'Type a command or a view…')}
          value={p.query}
          onChange={(e) => p.type(e.target.value)}
        />
        {Everything && everywhere && (
          <Suspense fallback={null}>
            <Everything {...everywhere} onRead={setReading} />
          </Suspense>
        )}
        <Rows id={listId} p={p} canSearch={props.onSearch !== undefined} reading={reading} />
      </div>
    </div>
  )
  return surface.grows ? createPortal(palette, document.body) : palette
}
