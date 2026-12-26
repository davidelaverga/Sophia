// What follows what in the simulated evening, for the parts of it that each lead to another (self-letter.ts, self-weekend.ts, self-sea.ts):
// told by the story (self-story.ts), so that none of them reads another in a circle.
const nothing = () => undefined
export const goesOn: Record<'weekend' | 'sea' | 'keep' | 'train', () => void> = {
  weekend: nothing,
  sea: nothing,
  keep: nothing,
  train: nothing,
}
