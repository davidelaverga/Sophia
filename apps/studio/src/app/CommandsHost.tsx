// The commands' host (docs/plans/commands.md): the palette on ⌘K, the index of keys on ⌘/ (and on ? where no field
// takes stray typing), each a modal dialog over the page; and the light by a key. Mounted by the project shell and by
// the places' bar; the one in scope answers a control's ask.
import { useContext, useEffect, useState, useSyncExternalStore } from 'react'
import { useNight } from './night.ts'
import { chooseLight } from './turn-light.ts'
import { endKeysTip } from './keys-tip.ts'
import { KeysTip, TypeTip } from './KeysTip.tsx'
import { Palette } from './Palette.tsx'
import { ShortcutScope, useShortcuts } from './shortcuts.ts'
import { ShortcutIndex } from './ShortcutIndex.tsx'
import { MAP } from './map.ts'
import { grows } from './panel/worn.ts'
import { setTheme } from './theme.ts'
import { useCommands } from './useCommands.ts'

type Open = 'palette' | 'index'

/** The host in scope, if one is: what a visible control elsewhere (the account menu) asks to open. */
let host: ((what: Open) => void) | null = null

/** Opens the palette or the index from a control of the page; nothing where no host is in scope. */
export function askCommands(what: Open): void {
  host?.(what)
}

interface Props {
  /** Where the project has Search (`/`): the palette's Enter on nothing matching opens it. */
  onSearch?: (() => void) | undefined
  /** The tip that names a key is said here too. */
  tips?: boolean
}

/** What the page shows now: the root's own mark, which «Follow the system» moves without a choice changing. */
const lightShown = () => document.documentElement.dataset['theme'] === 'light'
const onRoot = (tell: () => void) => {
  const watch = new MutationObserver(tell)
  watch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  return () => watch.disconnect()
}

/**
 * The light by a key (docs/plans/places-commands.md): the page's other appearance, read from the root as it is shown
 * (so a system change under «Follow the system» is seen) and set as the menu's radios set it (Codex on #243).
 */
function useLightCommand() {
  const light = useSyncExternalStore(onRoot, lightShown, () => false)
  const pilot = useSyncExternalStore(onRoot, grows, () => false)
  const night = useNight()
  // The pilot has its own night (night.ts), over the same paper.
  if (pilot)
    return [
      {
        id: 'theme',
        words: night ? 'Switch to light' : 'Switch to dark',
        // «Good night» puts the light out, and «good morning» on.
        also: [
          'theme',
          'dark',
          'light',
          'mode',
          'appearance',
          ...(night ? ['good morning', 'lights on', 'day'] : ['good night', 'lights off']),
        ],
        group: 'do' as const,
        key: 'mod+shift+l',
        run: () => chooseLight(night ? 'light' : 'dark'),
      },
    ]
  const command = {
    id: 'theme',
    words: light ? 'Switch to the dark room' : 'Switch to the light page',
    also: ['theme', 'dark', 'light', 'mode'],
    group: 'do' as const,
    key: 'mod+shift+l',
    run: () => setTheme(lightShown() ? 'dark' : 'light'),
  }
  return [command]
}

export function CommandsHost({ onSearch, tips = true }: Props) {
  const [open, setOpen] = useState<Open | null>(null)
  const scoped = useContext(ShortcutScope)
  useEffect(() => {
    if (!scoped) return undefined
    host = setOpen
    return () => {
      if (host === setOpen) host = null
    }
  }, [scoped])
  const palette = () => setOpen('palette')
  const index = () => setOpen('index')
  const light = useLightCommand()
  useCommands([
    { id: 'commands', words: 'Commands', group: 'do', key: 'mod+k', run: palette },
    {
      id: 'keys',
      words: 'Keyboard shortcuts',
      group: 'do',
      key: 'mod+/',
      also: ['keys', 'help', 'hotkeys'],
      run: index,
    },
    ...light,
  ])
  // The same index on ?, where it can be typed as a key: not listed twice.
  useShortcuts({ '?': index })
  // The index open, by any way: the tip that names its key has done its work (keys-tip.md).
  useEffect(() => {
    if (open === 'index') endKeysTip()
  }, [open])
  const close = () => setOpen(null)
  return (
    <>
      {open === 'palette' && <Palette onClose={close} onSearch={onSearch} />}
      {open === 'index' && <ShortcutIndex onClose={close} />}
      {/* In the pilot nothing is said over the page to teach a key: the search has them all, and the account's menu
          (docs/plans/nothing-over-the-page.md). */}
      {/* The host in scope says them, the keys' first (type-anywhere-tip.md); one out of sight says nothing. */}
      {scoped && tips && !MAP && (
        <>
          <KeysTip />
          <TypeTip />
        </>
      )}
    </>
  )
}
