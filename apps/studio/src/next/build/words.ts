// What approval and the Build report say (VP-09). A run that is not the project's own is called what it is, in the
// same word wherever it shows.
import type { RunSource } from './report-view.ts'

export const SOURCE_TAG: Readonly<Record<RunSource, string | null>> = {
  live: null,
  replayed: 'Replayed from a recording',
  simulated: 'Simulated',
}
export const PART_NAME = 'Approval and Build'
export const NONE_APPROVED = 'No version is approved yet.'
export const approvedWords = (label: string): string => `${label} is approved.`
export const READING = 'Reading the Build record…'
export const UNREAD = 'The Build record could not be read. Nothing was changed.'
export const NOT_SERVED = (label: string): string =>
  `Build is not served here, so ${label} cannot be handed over from this page.`
export const NO_REPOSITORY = (label: string): string =>
  `Build has no repository yet. An owner connects one from the design's result page; then ${label} can be handed over.`
export const HANDOFF_UNKNOWN = (label: string): string =>
  `No reply yet, so ${label} may already be with Build. Try again: the same handoff is sent, never a second one.`
/** `changed`: the reply said the Build record moved on (a conflict). Any other refusal is said without a cause. */
export const handoffRefused = (changed: boolean): string =>
  changed
    ? 'The handoff was not taken: the Build record changed meanwhile. It has been read again.'
    : 'The handoff was not taken. Nothing was changed.'
export const GAP_NOTE =
  'Some updates did not arrive, so the whole record is being read again. Nothing is guessed meanwhile.'
export const MAP_NOTE =
  'Simulated: which elements moved comes from recorded element maps, because versions do not carry element ids yet.'
export const NO_CHANGES = 'This version carries no summary of what it changes.'
export const OPEN_REPORT = 'Open the Build report'
export const HOME_NAME = 'Build'
export const HOME_IN_CALL = 'The report opens in the room once your call has ended.'
