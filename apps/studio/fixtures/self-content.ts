// What the simulated Sophia makes with Mara in her own space (docs/plans/personal-face-to-face.md): a letter to her sister, their weekend, the
// sea it is by, and the list for the flat from another day. What Mara said herself says in which of her lines. All of it is made up.
import type { LetterContent } from '../src/next/self/things/letter.ts'
import type { ChecklistContent } from '../src/next/self/things/list.ts'
import type { SeaContent } from '../src/next/self/things/sea.ts'
import type { WeekendContent } from '../src/next/self/things/weekend.ts'

export const NAMES = { flat: 'For the flat', letter: 'Letter to Inés', weekend: 'The weekend', sea: 'The sea' } as const

export const LETTER: LetterContent = {
  id: 'letter',
  name: NAMES.letter,
  file: 'Letter to Inés.txt',
  card: 'A card for Inés.png',
  paragraphs: [
    { id: 'hi', parts: [{ t: 'Inés,' }] },
    {
      id: 'sorry',
      parts: [
        { t: 'I cancelled on you twice, and then it felt too late to call.', from: 'm2' },
        { t: 'It wasn’t, and I’m sorry I let it become winter.' },
      ],
      shorter: [{ t: 'I cancelled on you twice.', from: 'm2' }, { t: 'I’m sorry.' }],
      warmer: [
        { t: 'I cancelled on you twice, and then it felt too late to call.', from: 'm2' },
        { t: 'You didn’t deserve the silence that came after, and I’m sorry.' },
      ],
    },
    {
      id: 'miss',
      parts: [
        { t: 'I miss the way you laugh at your own jokes before you finish them.', from: 'm3' },
        { t: 'Nobody else does that.' },
      ],
      shorter: [{ t: 'I miss the way you laugh at your own jokes.', from: 'm3' }],
      warmer: [
        { t: 'I miss the way you laugh at your own jokes before you finish them.', from: 'm3' },
        { t: 'I’ve missed it every week since August.', from: 'm1' },
      ],
    },
    {
      id: 'come',
      idea: true,
      parts: [
        {
          t: 'Come to the sea with me. One weekend in January, just the two of us. I’ll book the train, and I won’t cancel.',
        },
      ],
      shorter: [{ t: 'Come to the sea with me in January. I won’t cancel.' }],
      warmer: [
        {
          t: 'Come to the sea with me. One weekend in January, just the two of us, with nothing we have to do. This time I’ll be there first.',
        },
      ],
    },
    { id: 'bye', parts: [{ t: 'Mara' }] },
  ],
}

export const DAYS = ['Friday 15', 'Saturday 16', 'Sunday 17'] as const
export const HOURS = { from: 9, to: 22 } as const
export const WEEKEND: WeekendContent = {
  id: 'weekend',
  name: NAMES.weekend,
  file: 'The weekend.txt',
  of: 'Port Alba, with Inés. January 15 to 17',
  days: DAYS,
  hours: HOURS,
  blocks: [
    { id: 'train', day: 0, from: 10, len: 2, name: 'Train to Port Alba', kind: 'train', way: 'there' },
    { id: 'lunch', day: 0, from: 12.5, len: 1.5, name: 'Lunch by the harbour' },
    { id: 'walk', day: 0, from: 16, len: 2, name: 'Walk to the lighthouse', tint: 'mint' },
    { id: 'dinner', day: 0, from: 20, len: 1.5, name: 'Dinner, Casa Lola' },
    {
      id: 'market',
      day: 1,
      from: 9.5,
      len: 1.5,
      name: 'The market',
      note: 'Saturdays, until 14:00',
      opens: { day: 1, until: 14 },
      tint: 'cream',
    },
    { id: 'free', day: 1, from: 12, len: 5, name: 'A free afternoon', kind: 'free' },
    { id: 'cook', day: 1, from: 19, len: 2, name: 'Cook together' },
    { id: 'slow', day: 2, from: 10, len: 1.5, name: 'A slow breakfast', tint: 'mint' },
    { id: 'home', day: 2, from: 13, len: 2, name: 'Train home', kind: 'train', way: 'back' },
  ],
}

export const SEA: SeaContent = {
  id: 'sea',
  name: NAMES.sea,
  file: 'The sea.png',
  says: 'The bay of Port Alba, two people on the beach',
  hour: 18.4,
}

export const FLAT: ChecklistContent = {
  id: 'flat',
  name: NAMES.flat,
  file: 'For the flat.txt',
  what: 'What you told her on December 22',
  made: new Date(2026, 11, 22, 21, 10),
  items: [
    { t: 'Pick up the keys', done: true },
    { t: 'Change the address', done: true },
    { t: 'Curtains for the bedroom', done: false },
    { t: 'A lamp that isn’t on the ceiling', done: false },
    { t: 'Ask Inés about the blue table', done: false },
  ],
}
