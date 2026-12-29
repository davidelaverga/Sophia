// Which project one is in, or that it is all of them (docs/plans/navigation.md): the pill at the left of the bar. Pressed, it has every project, and one
// goes from one to another without going out: at the same section, where the other has it.
import { useEffect, useState, type RefObject } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Icon, Menu, MenuItem, MenuSep, usePopover } from '@sophia/ui'
import type { Identity } from '../../app/dev-identity.ts'
import { MenuPanel } from '../../app/panel/MenuPanel.tsx'
import type { Place } from '../../app/route.ts'
import { projectsQuery } from '../personal/usePersonal.ts'
import { ProjectRows, type RowsProps } from './ProjectRows.tsx'

/** More than these are found by their name, or in the list of all of them. */
const MOST = 7

export interface PickProps {
  identity: Identity
  /** The project one is in; null in all of them. */
  on: string | null
  onProject: (projectId: string) => void
  onAll: () => void
  /** On a phone the bar has no room for the places: they are here. */
  onGo: (place: Place) => void
}

/** Every project, the one that one is in first told; `close` puts the menu away. */
export function PickRows({ identity, on, onProject, onAll, onGo, close }: PickProps & { close: () => void }) {
  const { data } = useQuery(projectsQuery(identity))
  const all = data?.projects ?? []
  const then = (go: () => void) => () => {
    close()
    goes = true
    go()
  }
  return (
    <>
      <MenuItem checked={on === null} onClick={then(onAll)}>
        <span>All projects</span>
      </MenuItem>
      {all.slice(0, MOST).map((p) => (
        <MenuItem key={p.projectId} checked={p.projectId === on} onClick={then(() => onProject(p.projectId))}>
          <span>{p.title}</span>
        </MenuItem>
      ))}
      {all.length > MOST && (
        <MenuItem onClick={then(onAll)}>
          <span>{`${String(all.length - MOST)} more`}</span>
        </MenuItem>
      )}
      <div className="pick-places" role="none">
        <MenuSep />
        <MenuItem onClick={then(() => onGo('home'))}>
          <span>Home</span>
        </MenuItem>
        <MenuItem onClick={then(() => onGo('personal'))}>
          <span>Personal</span>
        </MenuItem>
      </div>
    </>
  )
}

/** One went from one project to another by it: whoever has the keyboard is still at it there, in the bar of the other. */
let goes = false
function useStaysAt(opener: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (goes && (document.activeElement === null || document.activeElement === document.body)) opener.current?.focus()
    goes = false
  }, [opener])
}

/** The pill, with what else its menu has under the projects. */
/** The menu goes as what was chosen comes. */
const chosen =
  ({ choose }: RowsProps, close: () => void): RowsProps['choose'] =>
  (is) =>
  () => {
    close()
    choose(is)()
  }

/** `rows`: what one may do with the one that one is in. */
export function ProjectPick({ name, rows, ...pick }: PickProps & { name: string; rows?: RowsProps | null }) {
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)
  // Its name is known from the list before the project itself is read.
  const { data } = useQuery(projectsQuery(pick.identity))
  const known = data?.projects.find((p) => p.projectId === pick.on)?.title
  const menu = usePopover(open, close)
  useStaysAt(menu.opener)
  return (
    <span ref={menu.wrap} className="project-name-menu bar-pick">
      <button
        ref={menu.opener}
        type="button"
        className="project-name-open"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((is) => !is)}
      >
        <span className="project-name-text">{known ?? name}</span>
        <Icon name="chevron" />
      </button>
      {open && (
        <Menu popover={menu} label="Projects" side="bottom" align="start" className="panel-menu pick-menu">
          <MenuPanel opener={menu.opener} />
          <PickRows {...pick} close={close} />
          {rows && (
            <>
              <MenuSep />
              <ProjectRows {...rows} choose={chosen(rows, close)} />
            </>
          )}
        </Menu>
      )}
    </span>
  )
}
