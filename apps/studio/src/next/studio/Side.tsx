// The column beside the stage (VP-08): Sophia first, then the brief, the comments with what she proposes among them,
// and the words for her. The stage is the version's; this column is where the person and Sophia work on it.
import type { LightMode } from '../../features/light/engine.ts'
import { CommentForm, CommentsHead, PinList, Regenerate, type Draft } from './Comments.tsx'
import { Proposed } from './coop/Offer.tsx'
import { Presence } from './coop/Presence.tsx'
import type { Held } from './coop/proposal.ts'
import type { CoopState } from './coop/use-coop.ts'
import { sophiaLine } from './coop/words.ts'
import { elementName, type ElementBox } from './elements.ts'
import type { Numbered } from './pins.ts'
import type { Loop } from './source.ts'
import { Tell } from './Tell.tsx'
import { tellHeld } from './tell.ts'
import type { useComment } from './use-comment.ts'
import type { useRegenerate } from './use-regenerate.ts'

interface Props {
  account: string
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
  /** Why what Sophia proposes cannot be pinned now, or null. */
  held: Held | null
  regen: ReturnType<typeof useRegenerate>
  result: string | null
  kept: boolean
  /** How many comments a new version would be made from. */
  count: number
  onDraft: (draft: Draft | null) => void
  onPin: () => void
  onConfirm: () => void
  onAsk: () => void
}

/** Her light's mode from what she is doing: at work while she edits, speaking just after a line, listening between. */
function modeOf(coop: CoopState): LightMode {
  if (coop.session.phase !== 'live') return 'rest'
  if (coop.edit.kind === 'editing') return 'work'
  return coop.session.quietMs < 4000 && coop.caption ? 'speak' : 'listen'
}

/** The room's own way back to its people: its Converse tab, pressed as the person would. */
const toRoom = () => document.getElementById('lens-converse')?.click()

export function Side(props: Props) {
  const { coop, names, boxes, all, count, regen } = props
  const live = coop.session.phase === 'live' || coop.session.phase === 'paused'
  const line = sophiaLine({ ...names, edit: coop.edit, asking: regen.asking, count, live })
  const { proposal } = coop
  // What opening the chat (a page load) would lose, said instead of lost.
  const busy = tellHeld({
    saving: props.comment.sending,
    unanswered: props.comment.pending,
    asking: regen.asking,
    unpinned: (props.draft?.words.trim() ?? '') !== '',
    live: live || coop.edit.kind === 'editing',
    proposed: proposal !== null,
  })
  return (
    <aside className="vt-side" aria-label="Sophia, brief and comments">
      <Presence coop={coop} line={line} mode={modeOf(coop)} inCall={props.inCall} onRoom={toRoom}>
        {proposal && (
          <Proposed
            proposal={proposal}
            index={all.length + 1}
            element={elementName(boxes, proposal.elementId)}
            label={props.labelFor(proposal.versionId) ?? 'a version no longer here'}
            held={props.held}
            sending={props.comment.sending}
            onConfirm={props.onConfirm}
            onDismiss={coop.dismiss}
          />
        )}
      </Presence>
      <section className="vt-card">
        <h2 className="vt-head">Brief</h2>
        <p className="vt-brief">{props.loop.brief}</p>
      </section>
      <section className="vt-card">
        <CommentsHead kept={props.kept} />
        <PinList pins={all} boxes={boxes} labelFor={props.labelFor} />
        <CommentForm
          {...{ boxes, draft: props.draft, noMap: props.noMap, label: names.label }}
          onDraft={props.onDraft}
          onPin={props.onPin}
          {...props.comment}
        />
        <Regenerate label={names.label} result={props.result} count={count} asking={regen.asking} onAsk={props.onAsk} />
      </section>
      <Tell
        {...{ account: props.account, projectId: props.projectId, inCall: props.inCall }}
        label={names.label}
        held={busy}
      />
    </aside>
  )
}
