// «Tell Sophia» on the Build stage (VP-08 candidate). A typed turn reaches Sophia only inside the room's live exchange,
// which the pilot does not open from here, so the words are not sent: they are put in the room's chat as a draft with
// no recipient (the tab's own draft store, as Room entry does), and the page opens again with the chat on them. There
// the person chooses who receives them. The version on screen and the pins do not travel with the words: no route
// carries them yet, and the note says so.
import { keepTabDrafts, readTabDrafts, type HeldAt } from '../../app/held-in-tab.ts'
import { carryPlan, chatOpenIn, wordsOf, type Stays } from '../room-entry/carry-draft.ts'

export const TELL_NOTE =
  'Your words open in the room’s chat as a draft: nothing is sent until you choose who receives them there. The version on screen and your pins do not travel with them yet.'

const WHY: Readonly<Record<Stays, string>> = {
  nothing: 'Write something first.',
  sending: 'A message is on its way. Try again in a moment.',
  'room-has-words':
    'The room’s chat already holds a draft of yours, so these words stay here. Send or clear that one first.',
  'in-call':
    'You are in the room’s call, and opening the chat from here would end it. Type in the room’s chat instead.',
  'too-long': 'That is longer than the room’s chat takes. Shorten it first.',
  'not-kept': 'This browser could not keep the words for the chat, so they stay here.',
}

interface Telling {
  account: string
  projectId: string
  words: string
  inCall: boolean
}

/** Puts the words in the room's chat as a draft and returns null, or says why they stay, changing nothing. */
export function tell({ account, projectId, words, inCall }: Telling): string | null {
  const room: HeldAt = { account, part: 'room', project: projectId }
  const plan = carryPlan({
    typed: words,
    roomHolds: wordsOf(readTabDrafts(room)).trim() !== '',
    inCall,
    sending: false,
  })
  if (plan.kind === 'stay') return WHY[plan.why]
  keepTabDrafts(room, plan.draft)
  return wordsOf(readTabDrafts(room)) === plan.draft.text ? null : WHY['not-kept']
}

/** The page again, with the room's chat open on the draft: the room reads its draft only as it opens. */
export function openChat(): void {
  const { pathname, search, hash } = window.location
  window.location.assign(chatOpenIn(pathname, search, hash))
}
