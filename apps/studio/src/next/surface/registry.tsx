// The adapter boundary to json-render (with catalog.ts, the only file that touches its API). It maps the catalog's twelve
// names to the components, answers json-render's own check of a spec, and renders one spec. Components know nothing of
// json-render: they take plain props and callbacks, and this file turns events into them.
// First, so that it is told how to read before the library is here (no-eval.ts).
import { catalog } from './catalog.ts'
import { defineRegistry, JSONUIProvider, Renderer } from '@json-render/react'
import type { Spec } from '@json-render/core'
import { Component, useMemo } from 'react'
import type { ComponentType, ErrorInfo, ReactNode } from 'react'
import { Aside } from './components/Aside.tsx'
import { Card } from './components/Card.tsx'
import { ChangeList } from './components/ChangeList.tsx'
import { FocusView } from './components/FocusView.tsx'
import { Media } from './components/Media.tsx'
import { People } from './components/People.tsx'
import { PillButton } from './components/PillButton.tsx'
import { PinNote } from './components/PinNote.tsx'
import { ScopeLine } from './components/ScopeLine.tsx'
import { Sentence } from './components/Sentence.tsx'
import { StageList } from './components/StageList.tsx'
import { Tile } from './components/Tile.tsx'
import { byAction } from './perform.ts'
import { useRuntime } from './runtime-context.ts'
import type { ActionName } from './actions.ts'
import type { SurfaceElement, SurfaceSpec } from './validate.ts'

/** What json-render needs of a spec: every element carries `children`, leaves included (0.24.0's own check says so). */
export function toRenderSpec(spec: SurfaceSpec): Spec {
  const elements = Object.fromEntries(
    Object.entries(spec.elements).map(([id, el]: [string, SurfaceElement]) => [
      id,
      { ...el, children: el.children ?? [] },
    ]),
  )
  return { root: spec.root, elements, ...(spec.state ? { state: spec.state } : {}) }
}

/** json-render's own validation of a spec, on top of ours: false means the host shows the plain list. */
export function jsonRenderAccepts(spec: SurfaceSpec): boolean {
  try {
    return catalog.validate(toRenderSpec(spec)).success
  } catch {
    return false
  }
}

/**
 * json-render 0.24.0 catches an exception in one element, logs it and draws nothing for it, so a card would lose a part
 * without saying so. Every component sits inside this trap, nearer than json-render's own, which reports it to the card
 * (`fail`), and the card falls back to its plain row: a part is never missing silently.
 */
class Trap extends Component<{ fail: (error: unknown) => void; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }
  override componentDidCatch(error: unknown, _info: ErrorInfo): void {
    this.props.fail(error)
  }
  override render(): ReactNode {
    return this.state.failed ? null : this.props.children
  }
}

function trapped<P extends object>(Inner: ComponentType<P>): ComponentType<P> {
  return function Trapped(props: P) {
    const { fail } = useRuntime()
    return (
      <Trap fail={fail}>
        <Inner {...props} />
      </Trap>
    )
  }
}

const Guarded = {
  Card: trapped(Card),
  Sentence: trapped(Sentence),
  ScopeLine: trapped(ScopeLine),
  Tile: trapped(Tile),
  Media: trapped(Media),
  PillButton: trapped(PillButton),
  FocusView: trapped(FocusView),
  StageList: trapped(StageList),
  ChangeList: trapped(ChangeList),
  PinNote: trapped(PinNote),
  Aside: trapped(Aside),
  People: trapped(People),
}

/** An event handler for the component when the spec bound an action to it, otherwise undefined. */
const whenBound = (on: (event: string) => { bound: boolean; emit: () => void }, event: string) => {
  const handle = on(event)
  return handle.bound ? handle.emit : undefined
}

// The catalog declares actions, so defineRegistry wants a handler for each; the host builds the real ones for each card
// (they need the card's id), so these are never called: JSONUIProvider is given the host's, not these.
const NO_ACTIONS = byAction(() => () => Promise.resolve())

export const { registry } = defineRegistry(catalog, {
  components: {
    Card: ({ props, slots, on }) => (
      <Guarded.Card
        {...props}
        body={slots?.['body']}
        evidence={slots?.['evidence']}
        actions={slots?.['actions']}
        onOpen={whenBound(on, 'open')}
      />
    ),
    Sentence: ({ props }) => <Guarded.Sentence {...props} />,
    ScopeLine: ({ props }) => <Guarded.ScopeLine {...props} />,
    Tile: ({ props, on }) => <Guarded.Tile {...props} onOpen={whenBound(on, 'open')} />,
    Media: ({ props }) => <Guarded.Media alt={props.alt} caption={props.caption} />,
    PillButton: ({ props, on }) => <Guarded.PillButton {...props} onPress={whenBound(on, 'press')} />,
    FocusView: function FocusViewOf({ props, slots, emit, on }) {
      const { close } = useRuntime()
      const bound = on('close').bound
      return (
        <Guarded.FocusView
          title={props.title}
          body={slots?.['body']}
          evidence={slots?.['evidence']}
          actions={slots?.['actions']}
          onClose={bound ? () => emit('close') : close}
        />
      )
    },
    StageList: ({ props }) => <Guarded.StageList {...props} />,
    ChangeList: ({ props, on }) => <Guarded.ChangeList {...props} onOpenChange={whenBound(on, 'openChange')} />,
    PinNote: ({ props, on }) => <Guarded.PinNote {...props} onSelect={whenBound(on, 'select')} />,
    Aside: ({ props }) => <Guarded.Aside {...props} />,
    People: ({ props }) => <Guarded.People {...props} />,
  },
  actions: NO_ACTIONS,
})

/** One card's spec, rendered, with the card's own handlers (each carries the card's id, so a spec never names a target). */
export function SpecView({ spec, handlers }: { spec: SurfaceSpec; handlers: Record<ActionName, () => Promise<void>> }) {
  const renderSpec = useMemo(() => toRenderSpec(spec), [spec])
  return (
    <JSONUIProvider registry={registry} initialState={spec.state ?? {}} handlers={handlers}>
      <Renderer spec={renderSpec} registry={registry} />
    </JSONUIProvider>
  )
}
