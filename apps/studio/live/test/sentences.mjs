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
}

/** Where, what is said, what is meant (any one of several), and which part. An answer is given by its label; `write` alone is only right with
 *  enough to write from, and `wait` where that is still missing. */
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
  [wanted, 'Uh, just want to', ['talk', 'wait']],
  [wanted, 'Uh, send a letter for, um', ['talk', 'wait']],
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
  [start, 'Could you find me a train to Tarragona on Friday?', ['elsewhere']],
  [start, 'Paint me a picture of the sea.', ['elsewhere']],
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
  [working, 'I hope she’s not angry with me.', ['talk']],
  [working, 'How long will it take?', ['talk']],
  [working, 'And tell her that I found her blue scarf.', ['change']],
  [working, 'Oh, and it should mention that I’m sorry about her birthday.', ['change']],
  [stopped, 'Alright, carry on with it.', ['go_on']],
  [stopped, 'I think I need a coffee first.', ['talk']],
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
  [there, 'Can you send it to her?', ['elsewhere']],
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
]
