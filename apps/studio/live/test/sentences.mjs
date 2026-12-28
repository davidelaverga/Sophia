// What a person may say, and what should be understood by it: asked of the real decision model (sentences.live.mjs).
const plain = [
  { id: 'p1', parts: [{ t: 'Dear Inés,', from: null }] },
  {
    id: 'p2',
    parts: [
      {
        t: 'We haven’t really talked since August. I cancelled on you twice, and then it felt too late to call.',
        from: 'm1',
      },
    ],
  },
  { id: 'p3', parts: [{ t: 'I miss the way you laugh at your own jokes before you finish them.', from: 'm2' }] },
  { id: 'p4', parts: [{ t: 'Would you like to come to the sea with me in January?', from: null }] },
  { id: 'p5', parts: [{ t: 'With love,', from: null }] },
]
const withIdea = plain.map((one) => (one.id === 'p4' ? { ...one, idea: true } : one))
const you = (text) => ({ who: 'you', text })
const her = (text) => ({ who: 'sophia', text })
const team = [you('Um, I need to write a letter to my work team.')]
const told = [
  you('I want to write to my sister Inés. We haven’t really talked since August. I cancelled on her twice.'),
  her('What do you miss most about her?'),
  you('I miss the way she laughs at her own jokes.'),
]
const start = { lines: [her('Hi. What’s on your mind?')] }
const talking = { lines: [...told, her('That sounds like somebody I would like.')] }
const wanted = { lines: [...team, her('What would you like to tell them?')] }
const offered = {
  lines: [...told, her('Shall I write it, with your words?')],
  choices: ['Yes, write it', 'Not yet'],
  isOffer: true,
}
const working = { lines: [...told, her('I’m writing it now.')], working: 'is writing it' }
const stopped = { lines: [...told, her('Stopped.')], stopped: true }
const idea = {
  lines: [
    ...told,
    her(
      'Here it is. One part is my own idea: “Would you like to come to the sea with me in January?” Keep it, or take it out?',
    ),
  ],
  letter: withIdea,
  choices: ['Keep it', 'Take it out'],
  isOffer: true,
}
const early = {
  lines: [...team, her('Here it is. Does it sound like you?')],
  letter: [
    { id: 'p1', parts: [{ t: 'Hi team,', from: null }] },
    { id: 'p2', parts: [{ t: 'I wanted to take a moment to write to you all.', from: null }] },
    { id: 'p3', parts: [{ t: 'I hope you’re all doing well.', from: null }] },
  ],
}
const there = { lines: [...told, her('Here it is.'), you('Lovely.')], letter: plain }
const changed = {
  lines: [...there.lines, you('Make it shorter'), her('It is shorter now. Is this closer?')],
  letter: plain,
  choices: ['Yes', 'Put it back'],
  isOffer: true,
}

const card = { ...there, picture: { says: 'A snowy village at dusk with a tall lit tree.', on: true, seen: true } }
const apart = {
  lines: [
    ...there.lines,
    you('Can you paint a snowy village?'),
    her('Here it is. Shall I put it on the other side of the letter?'),
  ],
  letter: plain,
  picture: { ...card.picture, on: false },
  choices: ['Yes, put it on', 'Keep them apart'],
  isOffer: true,
}
const lettered = {
  ...card,
  lines: [...card.lines, you('Add Merry Christmas on it, in red.'), her('“Merry Christmas” is on it in red now.')],
  picture: {
    ...card.picture,
    words: 'Merry Christmas',
  },
}
const ready = {
  ...lettered,
  lines: [...lettered.lines, you('Let’s send it.'), her('It’s ready for you to look over. Who does it go to?')],
}
const gone = {
  ...ready,
  lines: [...ready.lines, her('It’s on its way to one person.')],
}
const beside = {
  ...ready,
  lines: [
    ...apart.lines,
    you('Send it, please.'),
    her('It’s before you to look over. The picture isn’t on the card: shall I put it on?'),
  ],
  picture: apart.picture,
}
const movedUp = {
  ...there,
  letter: ['p1', 'p2', 'p4', 'p5', 'p3'].map((id) => plain.find((p) => p.id === id)),
  last: 'by Sophia: “I miss the way you laugh at…” comes after “With love,” now.',
}

/** Where, what is said, what is meant (any one of several), and which part. An answer is given by its label; `write` alone is only right with
 *  enough to write from, and `wait` where that is still missing. Last, what else has to be so: whether it was finished, at which place a
 *  paragraph has to stand and nothing more, and whether a picture is for the text. */
export const sentences = [
  [start, 'I had such a long day.', ['talk']],
  [start, 'I want to write to my sister Inés. We haven’t really talked since August.', ['talk', 'wait']],
  [start, 'Write a birthday message to my friend Tom, who taught me to swim last summer.', ['write']],
  [start, 'Can you write a short thank you note to my neighbour for watering the plants?', ['write']],
  [start, 'Help me write an email to my landlord about the broken heating.', ['write', 'wait', 'talk']],
  [start, 'Um, I need to write a letter to my work team.', ['wait', 'talk']],
  [start, 'Can you write an email to my boss?', ['wait', 'talk']],
  [
    wanted,
    'For the Christmas holiday, just like to thank them for the good work they’ve been doing, that they can spend a nice time with their families and that next year we keep the same spirit and work together towards our goals.',
    ['write'],
  ],
  [wanted, 'Thank them for the good work this year, and wish them a nice Christmas with their families.', ['write']],
  [wanted, 'Uh, just want to', ['talk', 'wait'], undefined, { finished: false }],
  [wanted, 'Uh, send a letter for, um', ['talk', 'wait'], undefined, { finished: false }],
  [wanted, 'Hm, what would you say to a team?', ['talk']],
  [start, 'I need to write to my team, to thank them for this year and wish them a good holiday.', ['write']],
  [
    early,
    'For the Christmas holiday, just like to thank them for the good work they’ve been doing, that they can spend a nice time with their families and that next year we keep the same spirit.',
    ['change'],
  ],
  [early, 'Yeah, but you didn’t follow my directions to write the letter.', ['change']],
  [early, 'Yeah. Can you write, can you change the letter based on those.', ['change']],
  [early, 'That’s not what I told you.', ['change']],
  [there, 'Um, the last line goes at the beginning, after you greet her.', ['change']],
  [
    there,
    'You can like just revert, put the jokes like opening line after dear Inés, and then the apology second.',
    ['change'],
  ],
  [there, 'No, it’s still at the wrong place.', ['change']],
  [start, 'I don’t know what to say to my dad.', ['talk']],
  [start, 'What do you think makes a good apology?', ['talk']],
  [start, 'Could you find me a train to Tarragona on Friday?', ['look_up', 'plan']],
  [start, 'Paint me a picture of the sea.', ['picture']],
  [start, 'Remember that Inés is my sister.', ['remember']],
  [start, 'Explain to me how a cruise ship floats.', ['elsewhere', 'talk']],
  [start, 'How are you today?', ['talk']],
  [talking, 'She always starts to laugh before the end.', ['talk']],
  [talking, 'Okay, go ahead and write it.', ['write']],
  [talking, 'Could you put that into a letter for her?', ['write']],
  [talking, 'I would like her to know that I’m sorry.', ['talk', 'write']],
  [talking, 'Can you keep in mind that she lives in Tarragona?', ['remember']],
  [offered, 'yes please', ['Yes, write it']],
  [offered, 'Mm, sure, go on.', ['Yes, write it']],
  [offered, 'Not yet, there is something else.', ['Not yet', 'no']],
  [offered, 'No, let’s just talk.', ['Not yet', 'no', 'talk']],
  [offered, 'Do you think she’s angry with me?', ['talk']],
  [offered, 'Yes, but make it short.', ['write', 'Yes, write it']],
  [working, 'Wait, stop.', ['stop']],
  [working, 'Never mind, leave it.', ['stop']],
  [working, 'Are you doing something?', ['talk']],
  [working, 'What are you doing right now?', ['talk']],
  [working, 'Hello? Are you still there?', ['talk']],
  [working, 'Is anything happening?', ['talk']],
  [working, 'I hope she’s not angry with me.', ['talk']],
  [working, 'How long will it take?', ['talk']],
  [working, 'And tell her that I found her blue scarf.', ['change']],
  [working, 'Oh, and it should mention that I’m sorry about her birthday.', ['change']],
  [stopped, 'Alright, carry on with it.', ['go_on']],
  [stopped, 'I think I need a coffee first.', ['talk', 'no']],
  [idea, 'Yes, that can stay.', ['Keep it']],
  [idea, 'Oh I love that.', ['Keep it']],
  [idea, 'No, take that out, I can’t go in January.', ['Take it out', 'take_out']],
  [idea, 'Make it February instead of January.', ['change'], 'p4'],
  [idea, 'What do you think, is it too much?', ['talk']],
  [there, 'Make it a bit warmer.', ['change']],
  [there, 'Can you make it shorter?', ['change']],
  [there, 'Put the apology at the end.', ['change']],
  [there, 'It sounds too formal.', ['change']],
  [there, 'Take out the bit about the jokes.', ['take_out', 'change'], 'p3'],
  [there, 'I don’t want the part about January in there.', ['take_out', 'change'], 'p4'],
  [there, 'Add that I found her blue scarf.', ['change']],
  [there, 'The second part should say that I was ashamed.', ['change']],
  [there, 'Put it back how it was before.', ['undo']],
  [there, 'I liked the last one better.', ['undo']],
  [there, 'Close the letter for now.', ['close']],
  [there, 'Can I see the letter again?', ['show']],
  [there, 'Read it to me.', ['show', 'talk']],
  [there, 'Can you send it to her?', ['mail']],
  [there, 'Thank you, that’s beautiful.', ['talk', 'keep_idea']],
  [there, 'You know, my dad used to laugh just like that.', ['talk']],
  [there, 'Now write one to my dad too, he turns seventy on Sunday.', ['write']],
  [there, 'Remember that she likes the sea in winter.', ['remember']],
  [{ ...there, part: 'p3' }, 'Make this shorter.', ['change'], 'p3'],
  [{ ...there, part: 'p2' }, 'Take this out.', ['take_out'], 'p2'],
  [changed, 'Yes, much better.', ['Yes']],
  [changed, 'No, put it back.', ['Put it back', 'undo']],
  [changed, 'Even shorter.', ['change']],
  [changed, 'Hmm, now it’s too cold.', ['change', 'Put it back', 'undo']],
  // A picture, and the card.
  [
    changed,
    'Oh, sounds uh... looks good, looks good, thank you so much. Can we add like a ...a ...a nice postcard or something like that',
    ['picture'],
    undefined,
    { on: true },
  ],
  [there, 'Make it a postcard.', ['picture'], undefined, { on: true }],
  [there, 'Could you paint something for it?', ['picture'], undefined, { on: true }],
  [there, 'Can you paint me a red bicycle for my kitchen wall?', ['picture'], undefined, { on: false }],
  [start, 'Can you draw me a cat on a boat?', ['picture']],
  [card, 'Could there be more snow in the picture?', ['picture', 'change']],
  [card, 'Hm, the tree should be smaller.', ['picture', 'change']],
  [card, 'I don’t like that picture, paint another one.', ['picture', 'change']],
  [card, 'Turn it over.', ['turn']],
  [card, 'Let me see the letter side.', ['turn', 'show']],
  [card, 'Take the picture off again.', ['take_out'], 'picture'],
  [card, 'Remove the postcard.', ['take_out'], 'picture'],
  [card, 'No, without the picture.', ['take_out'], 'picture'],
  [card, 'Take out the line about her jokes.', ['take_out'], 'p3'],
  [card, 'Make the letter a bit warmer.', ['change']],
  [card, 'That’s lovely, thank you.', ['talk', 'keep_idea']],
  [apart, 'Yes, put it on the letter.', ['Yes, put it on', 'onto']],
  [{ ...apart, choices: [] }, 'Put the picture on the other side of the letter.', ['onto']],
  [apart, 'No, leave them apart.', ['Keep them apart', 'no']],
  [start, 'Make me a short film about my dog.', ['elsewhere']],
  // Written on the picture, which stays as it was painted.
  [card, 'Uh, can you add like a merry Christmas text somewhere nicely, maybe red', ['words']],
  [card, 'Can you write Happy New Year on the picture?', ['words']],
  [lettered, 'Looks nice. Would you add some gold stars around the text', ['words']],
  [lettered, 'Make the text a bit bigger.', ['words']],
  [lettered, 'Nice. Would you add some gold stars around it?', ['words']],
  [lettered, 'Yeah, it’s very pretty. Thank you.', ['talk']],
  [lettered, 'Make the text on the picture a bit bigger.', ['words']],
  [lettered, 'Can the Merry Christmas go at the bottom, in white?', ['words']],
  [lettered, 'Take the text off the picture.', ['words']],
  [lettered, 'Can there be more snow on the roofs?', ['picture', 'change']],
  [lettered, 'Paint the tree without the lights.', ['picture', 'change']],
  [card, 'Write in the letter that I miss her.', ['change']],
  // As it is finished, and on its way.
  [lettered, 'can you show me like how it look on like side by side', ['both']],
  [card, 'Let me see both sides at once.', ['both']],
  [lettered, 'I think we can, we can package the final letter', ['mail', 'both']],
  [lettered, 'Okay, send it to my team by email.', ['mail']],
  [there, 'I’d like to email this to her.', ['mail']],
  [ready, 'The address is davide at example dot com.', ['mail']],
  [ready, 'Call it a Christmas wish from Davide.', ['mail']],
  [ready, 'Yes, send it.', ['mail']],
  [ready, 'Hm, make the letter a bit shorter first.', ['change']],
  [
    there,
    "Yeah, that's right. Thank you so much. Can we create also a postcard to add to the letter? A Christmas postcard.",
    ['picture'],
    undefined,
    { on: true },
  ],
  [
    { ...lettered, picture: { ...lettered.picture, on: false } },
    'Okay, thank you so much. Would you now package everything in one email that I can send to my team?',
    ['mail'],
  ],
  [there, 'Can you make an email of it?', ['mail', 'change']],
  [there, 'Put it all together in an email for my sister.', ['mail']],
  [ready, 'Okay, ready to be sent.', ['mail']],
  [gone, 'Okay, very good. Thank you. Just let me know when is sent.', ['talk', 'mail']],
  [gone, 'Did it arrive?', ['talk', 'mail']],
  [beside, 'Yes, put it on.', ['onto']],
  [beside, 'Yes please, with the postcard.', ['onto', 'mail']],
  [there, 'Can we start a new letter?', ['wait']],
  [there, 'I’d like to write another one, to my boss.', ['wait', 'write']],
  [start, 'Can you send an email to my boss that I’m sick today?', ['write', 'elsewhere', 'talk', 'wait']],
  // Only another place.
  [there, 'Move the bit about the jokes to the end.', ['change'], 'p3', { place: 4 }],
  [there, 'Put the jokes before the apology.', ['change']],
  [there, 'The sea should come right after Dear Inés.', ['change'], 'p4', { place: 1 }],
  [movedUp, 'No, higher, before with love.', ['change'], 'p3', { place: 3 }],
  [movedUp, 'A bit higher.', ['change'], 'p3'],
  [there, 'Put the jokes at the end and make them shorter.', ['change'], undefined, { place: null }],
  [there, 'Swap the jokes and the sea, and take out the apology.', ['change', 'take_out'], undefined, { place: null }],
  [there, 'The order isn’t right yet.', ['change'], undefined, { place: null }],
  // In the middle of a sentence.
  ...[
    'Okay, at the end, when you say, and I hope we keep pursuing our vision and goals with the same approach... you can uh... change it with uh... I hope we can we ca- we keep pursuing our visions and goals with the same passion and dedication we, been uh',
    'Okay, at the end, when you say, and I hope',
    'Can we add like a ...a',
    'Could you make the second part uh',
    'I would like to, um, change the',
    'Put the apology after the',
  ].map((one) => [there, one, null, undefined, { finished: false }]),
  [
    wanted,
    'Um, I’d like you to, I’d like to write a letter where I thank them for the hard work they’ve been doing this year, and uh... to wish them a Merry Christmas, and that we keep uh',
    null,
    undefined,
    { finished: false },
  ],
  [start, 'I want to write to my', null, undefined, { finished: false }],
  [
    there,
    'Okay, at the end, you can change it with I hope we keep pursuing our goals with the same passion and dedication as uh... we’ve been doing or something like this. Just find a way to make it uh... to make it work',
    ['change'],
  ],
  // A picture for what is written, asked for in the same breath.
  [
    start,
    'Write a short birthday card for my friend Ada, with a picture of the sea.',
    ['write'],
    undefined,
    { also: 'picture' },
  ],
  [
    start,
    'Can you write a thank you note to my team and paint a snowy village for it?',
    ['write'],
    undefined,
    { also: 'picture' },
  ],
  [start, 'Write a short birthday card for my friend Ada. She loves the sea.', ['write']],
]
