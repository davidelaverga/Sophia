// She said by herself that she will do something, and nothing was begun. What it was is made out here, and whether they had asked for it: what only
// looks is begun then, what changes something only if it was their wish, and anything else she takes back (fixtures/live-self.ts).

export const DOES = {
  look_up:
    'Look something up on the web: details of an event, opening hours, a price, what there is somewhere, whether something is so.',
  weather: 'Look at the forecast.',
  photos: 'Show what a place looks like, in photos.',
  route:
    'Show the way on the map, or look for places where they could stop on it. Not to use one of those that were found.',
  show: 'Open something that lies on the table already.',
  replan:
    'Change what is planned: put something in, such as an event or the place they chose for a stop, use it there, take something out, or move it.',
  enter: 'Put what is planned into their calendar.',
  nothing:
    'No work at all: she speaks of how she listens or talks, such as keeping something in mind, or of something nobody can do here.',
}
const THEIRS = {
  yes: 'Yes: the person asked for just that, or agreed to it.',
  no: 'No: it is her own idea, or they asked for something else, or it is not clear what exactly.',
}
const DONE = {
  yes: 'Yes: it stands on the table already just as she said it.',
  no: 'No: it does not stand there, or it still has to be looked up, shown or put in.',
}
/** Looking changes nothing; so sure one has to be of the rest. */
const LOOKS = new Set(['look_up', 'weather', 'photos', 'route', 'show'])
const SURE = { looks: 0.5, changes: 0.5, theirs: 0.6, done: 0.6 }

const likely = (is, value) => (is?.probabilities ?? []).find((one) => one.value === value)?.probability ?? 0
/** What to do about it: that, or nothing, or she takes it back. */
export function kept([does, theirs, done]) {
  const all = (does?.probabilities ?? []).toSorted((a, b) => b.probability - a.probability)
  const [first] = all
  if (!first || first.value === 'nothing' || likely(done, 'yes') >= SURE.done) return { does: 'nothing' }
  // Which way it is looked at may be open: that she wanted to look is what counts.
  if (LOOKS.has(first.value)) {
    const looks = all.filter(({ value }) => LOOKS.has(value)).reduce((sum, { probability }) => sum + probability, 0)
    return { does: looks >= SURE.looks ? first.value : 'takes_back' }
  }
  const isWished = first.probability >= SURE.changes && likely(theirs, 'yes') >= SURE.theirs
  return { does: isWished ? first.value : 'takes_back' }
}

const choice = (name, instructions, choices) => ({
  type: 'choice',
  name,
  instructions,
  choices: Object.entries(choices).map(([value, description]) => ({ value, description })),
})
export const worder = ({ decides, talk }) => ({
  /** What she promised, as it has to be begun now. */
  promised: async ({ lines, memory, promise }, signal) =>
    kept(
      await decides(
        'promise',
        [
          'Sophia helps one person by voice. She has just said that she will do something, but nothing was begun: nobody is at it.',
          `What lies on the table between them, as it stands now:\n${memory || 'nothing'}`,
          `The conversation:\n${talk(lines)}`,
          `What she said she would do: “${promise}”`,
        ].join('\n\n'),
        [
          choice('does', 'What did she say she would do?', DOES),
          choice('theirs', 'Did the person ask for that, or agree to it?', THEIRS),
          choice('done', 'Is what she said she would do done already, by what stands on the table?', DONE),
        ],
        signal,
      ),
    ),
})
