// The Brief's own words (docs/plans/where-it-takes-me.md): today's, and the pilot's, where whoever comes to it from their Home finds
// the words that brought them, and no word of how it is kept. Pure.
import type { MissionDecision, MissionEntry, MissionNotePolicy } from '@sophia/contracts'
import { WAY } from '../../app/way.ts'
import { AGREED_KIND, ENTRY_KIND, EPISTEMIC, notesLine, wording, type Line } from './mission-view.ts'

export interface BriefWords {
  /** What the project is for comes first, under its own name, and then what is proposed in its place. */
  first: string | null
  edit: string
  add: string
  accept: string
  reject: (kind: MissionDecision['kind'], instead: boolean) => string
  /** In the place of what was proposed, once it was answered. */
  answered: Readonly<Record<'accept' | 'reject', string>>
  agreed: Readonly<Record<MissionDecision['kind'], string>>
  notes: Readonly<Record<MissionEntry['kind'], string>>
  /** A note of one's own: what kind it is, and what is asked for. */
  kinds: Readonly<Record<MissionEntry['kind'], string>>
  field: string
  /** Under a note: how it came to be, and from whom. */
  noted: (entry: Pick<MissionEntry, 'textKind' | 'epistemic'>, who: string) => string
  /** To forget a note: the press, its answer, and what is said over the list of what goes with it. */
  forget: { press: string; sure: string; goes: string }
  /** Whether Sophia takes notes: null where the line itself says of what. */
  tag: string | null
  policy: (policy: MissionNotePolicy) => Line
}

export const TODAY: BriefWords = {
  first: null,
  edit: 'Edit brief',
  add: 'Add brief',
  accept: 'Accept',
  reject: () => 'Reject',
  answered: { accept: 'Accepted', reject: 'Rejected' },
  agreed: AGREED_KIND,
  notes: ENTRY_KIND,
  kinds: ENTRY_KIND,
  field: 'A note in your own words (optional)',
  noted: (entry, who) => `${EPISTEMIC[entry.epistemic]} · ${wording(entry)} · ${who}`,
  forget: { press: 'Forget', sure: 'Forget it', goes: 'Forgetting erases, for everyone:' },
  tag: 'Notes',
  policy: notesLine,
}

const POLICY: Readonly<Record<'off' | MissionNotePolicy['consent'], string>> = {
  off: 'Sophia doesn’t take notes in this project.',
  accepted: 'Sophia takes notes from what you say here.',
  declined: 'Sophia doesn’t take notes from what you say.',
  unset: 'Sophia takes notes only from whoever agrees to it.',
}

export const PILOT: BriefWords = {
  first: 'What this project is for',
  edit: 'Change it',
  add: 'Say what it’s for',
  accept: 'Accept it for everyone',
  reject: (kind, instead) =>
    kind !== 'mission' ? 'Don’t add it' : instead ? 'Keep the current one' : 'Don’t accept it',
  answered: {
    accept: 'Accepted. Everyone in the project sees it.',
    reject: 'Not accepted. Nothing in the brief changed.',
  },
  agreed: { mission: 'Brief', constraint: 'Limits for everyone', lesson: 'What the team has learned' },
  notes: { ...ENTRY_KIND, observation: 'Notes' },
  kinds: { ...ENTRY_KIND, observation: 'Note' },
  field: 'Write a note for the project',
  noted: ({ textKind, epistemic }, who) => {
    const whose = who === 'You' ? 'you' : who
    const said = textKind === 'sophia_paraphrase' ? `Sophia noted it from what ${whose} said` : `${who} wrote it`
    return epistemic === 'inferred' ? `${said}, as a guess` : said
  },
  forget: { press: 'Erase', sure: 'Erase it', goes: 'This erases, for everyone:' },
  tag: null,
  policy: (policy) => ({ ...notesLine(policy), text: POLICY[policy.capture === 'off' ? 'off' : policy.consent] }),
}

export const WORDS: BriefWords = WAY ? PILOT : TODAY
