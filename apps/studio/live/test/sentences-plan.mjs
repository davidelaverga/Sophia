// What a person may say around a weekend, and what should be understood by it (sentences.live.mjs). Each: where they are, what they say,
// what is meant, the part of the text (undefined where it does not matter), and what else has to be so.
const you = (text) => ({ who: 'you', text })
const her = (text) => ({ who: 'sophia', text })
const letter = [
  { id: 'p1', parts: [{ t: 'Dear Inés,', from: null }] },
  { id: 'p2', parts: [{ t: 'We haven’t really talked since August.', from: 'm1' }] },
  { id: 'p3', parts: [{ t: 'Would you like to come to the sea with me in January?', from: null }] },
  { id: 'p4', parts: [{ t: 'With love,', from: null }] },
]
const plan = {
  title: 'A winter weekend in Camogli',
  text: `Friday 15: 9:00 Train to Camogli (simulated), 12:30 A slow Ligurian lunch, 16:30 Dusk on the beach, 19:30 La Trattoria del Pesce
Saturday 16: 8:30 Morning at the harbour, 10:15 Museo Marinaro, 12:45 Lunch in the old town, 14:30 An afternoon to yourselves, 19:45 A quiet dinner
Sunday 17: 9:00 A leisurely breakfast, 12:30 La Trattoria del Pesce, 14:30 Along the seafront, 16:30 Train home (simulated)`,
}
const list = { name: 'To pack', text: 'Warm jackets, Good shoes, Book the trattoria, Swimming things' }
const start = { lines: [her('Hi. What’s on your mind?')] }
const talking = {
  lines: [you('I haven’t been away with Inés for a year.'), her('That is a long time. What do you miss about it?')],
}
const offered = {
  lines: [...talking.lines, you('The sea, mostly.'), her('Shall I plan a weekend by the sea for you two?')],
}
const asked = {
  lines: [you('I’d like to plan a weekend away with Inés.'), her('Lovely. Where would you like to go?')],
  planning: 'where they want to go',
}
const from = {
  lines: [you('A weekend in Camogli in January.'), her('Where would you start from?')],
  planning: 'where they start from',
}
const seen = { lines: [her('Here is your weekend in Camogli. Does it feel right?')], plan, open: 'plan' }
const both = { lines: [her('Here is your weekend in Camogli.')], plan, letter, open: 'plan' }
const listed = { lines: [her('The list is there.')], plan, list, open: 'list' }
const every = { lines: [her('The letter, the weekend and the list are there.')], plan, letter, list, open: 'letter' }
const card = {
  ...both,
  open: 'letter',
  picture: { says: 'The bay in winter light', words: null, on: true, seen: false },
}

export const planned = [
  [start, 'I’d like to plan a weekend by the sea with Inés in January.', ['plan']],
  [start, 'Can you plan a day in Rome for me and my mother next Saturday?', ['plan']],
  [start, 'Help me organize three days in Lisbon with the team.', ['plan']],
  [start, 'I’m so tired, I need to get away.', ['talk']],
  [start, 'Last weekend we went to the sea and it rained all day.', ['talk']],
  [talking, 'I miss doing nothing together.', ['talk']],
  [offered, 'Yes, please.', ['plan']],
  [offered, 'Yes, that would be lovely.', ['plan']],
  [offered, 'No, not now.', ['no']],
  [asked, 'Somewhere by the sea.', ['plan']],
  [asked, 'Camogli maybe.', ['plan']],
  [asked, 'I don’t know, you choose.', ['plan']],
  [asked, 'Surprise us.', ['plan']],
  [asked, 'Actually, forget it.', ['no', 'talk', 'stop']],
  [from, 'From Milan, by train.', ['plan']],
  [from, 'We take the car.', ['plan']],
  [seen, 'Move the museum to Sunday morning.', ['replan']],
  [seen, 'Can we have dinner a bit later on Friday?', ['replan']],
  [seen, 'Take the museum out.', ['replan']],
  [seen, 'I don’t like museums.', ['replan', 'talk']],
  [seen, 'Inés doesn’t eat fish.', ['replan', 'talk']],
  [seen, 'Could you add something for the rain?', ['replan']],
  [seen, 'The train leaves at ten thirty actually.', ['replan']],
  [seen, 'It’s a bit too full on Saturday.', ['replan']],
  [seen, 'Make Sunday calmer.', ['replan']],
  [seen, 'Could we stay until Monday?', ['replan']],
  [seen, 'We’d rather go the weekend after.', ['replan']],
  [seen, 'I’d prefer lunch at one.', ['replan']],
  [seen, 'It looks beautiful, thank you.', ['talk']],
  [seen, 'Wow, that’s a nice plan.', ['talk']],
  [seen, 'Undo that.', ['undo']],
  [seen, 'Put it back how it was.', ['undo']],
  [seen, 'Now make me a list of what to pack.', ['list']],
  [seen, 'What should we book in advance? Make a list.', ['list']],
  [seen, 'Can you send it to Inés?', ['mail']],
  [seen, 'I want this in my calendar.', ['mail']],
  [seen, 'Package the plan in an email.', ['mail']],
  [seen, 'Is the abbey open on Mondays?', ['look_up']],
  [seen, 'How much is the train ticket?', ['look_up']],
  [seen, 'Can you check whether the trattoria takes dogs?', ['look_up']],
  [
    seen,
    'Now I’d like to write her a letter about it. Tell her that I miss her and that I want her to come.',
    ['write'],
  ],
  [seen, 'Book the restaurant for us.', ['elsewhere']],
  [seen, 'Close it for now.', ['close']],
  [seen, 'Make a painting of the harbour.', ['picture']],
  [start, 'What’s the weather in Genoa tomorrow?', ['look_up']],
  [start, 'Who won the Champions League last year?', ['look_up', 'talk']],
  [start, 'What do you think about long distance relationships?', ['talk']],
  [start, 'Make me a list of what I need for a birthday party.', ['list']],
  [both, 'Move the lunch on Friday to one o’clock.', ['replan']],
  [both, 'Take the harbour out.', ['replan']],
  [both, 'Make the letter shorter.', ['change']],
  [both, 'Take the sentence about August out.', ['take_out', 'change']],
  [both, 'Put the dates into the letter.', ['change']],
  [both, 'Show me the letter.', ['show'], undefined, { about: 'letter' }],
  [both, 'Show me the plan again.', ['show'], undefined, { about: 'plan' }],
  [both, 'Undo the last change in the plan.', ['undo'], undefined, { about: 'plan' }],
  [both, 'Send her the letter and the plan together.', ['mail']],
  [both, 'Send only the letter.', ['mail'], undefined, { about: 'letter' }],
  [both, 'Package everything in one email.', ['mail'], undefined, { about: 'all' }],
  [listed, 'Add sunscreen.', ['list']],
  [listed, 'We don’t need the swimming things.', ['list']],
  [listed, 'I’ve booked the trattoria.', ['list', 'talk']],
  [listed, 'Tick off the shoes.', ['list']],
  [listed, 'Take the jackets off the list.', ['list']],
  [listed, 'Move the lunch on Saturday to Sunday.', ['replan']],
  [every, 'Add a towel to the list.', ['list']],
  [every, 'Make it warmer.', ['change']],
  [every, 'The dinner on Saturday should be at nine.', ['replan']],
  [every, 'Show me the list.', ['show'], undefined, { about: 'list' }],
  [card, 'Add some snow to the picture.', ['picture', 'change'], undefined],
  [card, 'Write Camogli on the picture in red.', ['words']],
  [card, 'Move the harbour to Sunday.', ['replan']],
  [seen, 'I think that on Saturday we could, um, maybe', null, undefined, { finished: false }],
  [seen, 'Move the dinner to', null, undefined, { finished: false }],
]
