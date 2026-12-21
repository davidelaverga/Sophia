// The candidate: one thing Sophia could show on Home, built by code from records (pilot contract 04 §1). This module
// holds the types only; it guarantees nothing about how candidates are built, ordered or drawn.
import type { NeedAt } from '../../api/needs.ts'
import type { View } from '../../app/route.ts'
import type { ActionName } from '../surface/actions.ts'

export type CandidateKind =
  | 'decision'
  | 'permission'
  | 'guest'
  | 'reply'
  | 'mention' // from A15/A37 needs
  | 'version-ready'
  | 'approval-wanted'
  | 'build-stage' // from the Finch journey
  | 'other' // a need of a kind this Studio does not know: shown plainly, opens its project front or Personal
  | 'room-live' // someone is in a project's room

/** 'pill' | 'sentence' | 'media' | 'action' (02 §1.3). Set by rules from the kind and its data. */
export type CardWeight = 'pill' | 'sentence' | 'media' | 'action'

/** The whole action vocabulary of the pilot (04 §3) has one home: the surface's action list. */
export type { ActionName } from '../surface/actions.ts'

export interface Candidate {
  /** Stable for the life of the record: `${kind}:${recordId}`. Never reused. */
  id: string
  kind: CandidateKind
  /** The record this came from; actions resolve their target from here, never from a spec. */
  ref: { projectId: string | null; recordId: string; view: View; at?: NeedAt }
  /** Who can see what this card says. */
  scope: { kind: 'private' } | { kind: 'project'; title: string; sharedWith: number }
  /** The sentence as parts, composed by sentence-view.ts from record fields only. */
  sentence: readonly { text: string; strong?: true }[]
  weight: CardWeight
  state: { tone: 'ok' | 'wait' | 'stop'; words: string } | null
  /** 0 to 2. `kind` says what the tile holds (a time left, when it was asked, someone's own words); a record otherwise. */
  evidence: readonly { label: string; sub: string; opens: ActionName; kind?: 'time' | 'asked' | 'quote' }[]
  /** Who is in the room, for a live room: names the project list gives, and how many more. */
  people?: { names: readonly string[]; more: number }
  /** 0 to 2. */
  actions: readonly { name: ActionName; label: string; primary: boolean }[]
  /** Facts the rules and the decide port may use. No free text from other people's messages. */
  signals: {
    expiresAt: string | null
    waitingSince: string | null
    blocksOthers: boolean
    mine: boolean
    /** The person's role in the candidate's project, where the record gives one. */
    role?: 'admin' | 'editor' | 'viewer' | null
    /** People are in the candidate's room now. */
    live?: boolean
    /** How many other people already answered it; null where no record says (none does today). */
    answeredByOthers?: number | null
  }
  source: 'live' | 'replayed' | 'simulated'
}
