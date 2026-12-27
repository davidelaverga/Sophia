// The column beside the stage (VP-08): Sophia first, then the brief, the comments with what she proposes among them,
// and the words for her. The stage is the version's; this column is where the person and Sophia work on it.
import type { ReactNode } from 'react'
import type { ExploreVersion } from '../../api/managed-explore.ts'
import { BuildPart } from '../build/BuildPart.tsx'
import { CommentForm, CommentsHead, PinList, Regenerate, type Draft } from './Comments.tsx'
import { Proposed, type ProposedProps } from './coop/Offer.tsx'
import { Presence } from './coop/Presence.tsx'
import type { CoopState } from './coop/use-coop.ts'
import { sophiaLine } from './coop/words.ts'
import type { ElementBox } from './elements.ts'
import type { Numbered } from './pins.ts'
import type { Loop, LoopScope } from './source.ts'
import { Tell } from './Tell.tsx'
import { tellHeld } from './tell.ts'
import type { useComment } from './use-comment.ts'
import type { useRegenerate } from './use-regenerate.ts'

interface Props {
  account: string
  scope: LoopScope
  viewed: ExploreVersion
  projectId: string
  inCall: boolean
  loop: Loop
  boxes: readonly ElementBox[]
  all: readonly Numbered[]
  labelFor: (versionId: string) => string | null
  draft: Draft | null
  noMap: string | null
  comment: ReturnType<typeof useComment>
  coop: CoopState
  names: { label: string; next: string; made: string | null }
  /** What Sophia proposes, while she proposes it, with why it cannot be pinned now. */
  hers: ProposedProps | null
  /** A session is live: the stage has the design alone, and this column stands back until it ends. */
  live: boolean
  /** What is open of her activity, where no session is live: it leads the column. */
  top: ReactNode
  regen: ReturnType<typeof useRegenerate>
  result: string | null
  kept: boolean
  /** How many comments a new version would be made from. */
  count: number
  onDraft: (draft: Draft | null) => void
  onPin: () => void
  onAsk: () => void
}

/** The room's own way back to its people: its Converse tab, pressed as the person would. */
const toRoom = () => document.getElementById('lens-converse')?.click()

export function Side(props: Props) {
  const { coop, names, boxes, all, count, regen, live } = props
  const line = sophiaLine({ ...names, edit: coop.edit, asking: regen.asking, count, live })
  // What opening the chat (a page load) would lose, said instead of lost.
  const busy = tellHeld({
    saving: props.comment.sending,
    unanswered: props.comment.pending,
    asking: regen.asking,
    unpinned: (props.draft?.words.trim() ?? '') !== '',
    live: live || coop.edit.kind === 'editing',
    proposed: coop.proposal !== null,
  })
  return (
    <aside className="vt-side" aria-label="Sophia, brief and comments" hidden={live}>
      {props.top}
      <Presence coop={coop} line={line} away={live} inCall={props.inCall} onRoom={toRoom}>
        {props.hers && !live && <Proposed {...props.hers} />}
      </Presence>
      <BuildPart scope={props.scope} account={props.account} loop={props.loop} viewed={props.viewed} />
      <section className="vt-card">
        <h2 className="vt-head">Brief</h2>
        <p className="vt-brief">{props.loop.brief}</p>
      </section>
      <section className="vt-card">
        <CommentsHead kept={props.kept} mapped={boxes.length > 0} />
        <PinList pins={all} boxes={boxes} labelFor={props.labelFor} />
        <CommentForm
          {...{ boxes, draft: props.draft, noMap: props.noMap, label: names.label }}
          onDraft={props.onDraft}
          onPin={props.onPin}
          {...props.comment}
        />
        {/* It is asked for from what is pinned: where nothing can be, there is nothing to press. */}
        {(boxes.length > 0 || count > 0) && (
          <Regenerate
            label={names.label}
            result={props.result}
            count={count}
            asking={regen.asking}
            onAsk={props.onAsk}
          />
        )}
      </section>
      <Tell
        {...{ account: props.account, projectId: props.projectId, inCall: props.inCall }}
        label={names.label}
        held={busy}
      />
    </aside>
  )
}
