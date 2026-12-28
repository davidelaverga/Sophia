// What is said from each view of the table, and what it should be taken for: the thing they mean, and what should happen to it. Nobody has to
// say a certain word: "a picture of the place" is a photo of it, "it needs some snow on it" is a painting. Each entry is
// [where they are, what they say, the actions that are right, the paragraph, what else must be so].
const you = (text) => ({ who: 'you', text })
const her = (text) => ({ who: 'sophia', text })
const WEEK = `Monday 28: 9:00 to 18:00 Work, 18:15 to 19:45 Workout
Tuesday 29: 9:00 to 18:00 Work, 20:00 to 22:00 Dinner with Ada
Sunday 3: 9:30 to 11:00 Drive there, 11:00 to 15:30 Prato Nevoso, 15:30 to 17:00 Drive back`
const TRIP = `Sunday 3: 9:30 to 11:00 Drive from Genoa, 11:00 to 12:30 Snow walk in the woods, 12:45 to 13:45 Lunch at the Rifugio, 14:00 to 15:30 Time in the snow, 15:30 to 17:00 Drive home
The way to Prato Nevoso: 1 h 30 by car, about 40 cm of snow by the forecast, -1 to 2 degrees.
The forecast there for Sunday 3 January, by Google, looked up at 0:15: cloudy until 15:00, then some clouds.`
const all = {
  week: {
    id: 'week-1',
    kind: 'week',
    name: 'Your week',
    says: 'Monday to Sunday: Work, Workout, Dinner with Ada, a day at Prato Nevoso on Sunday',
  },
  trip: {
    id: 'trip-1',
    kind: 'trip',
    name: 'Snow at Prato Nevoso',
    says: 'Sunday 3 January, from Genoa by car: snow walk, lunch at the Rifugio',
  },
  route: {
    id: 'route-trip-1',
    kind: 'route',
    name: 'Genoa to Prato Nevoso',
    says: 'by car, the way there and back on Google’s map',
  },
  photos: { id: 'photos-1', kind: 'photos', name: 'Prato Nevoso', says: 'real photos of the place and the restaurant' },
  text: {
    id: 'letter-1',
    kind: 'text',
    name: 'Letter to Sam',
    says: 'Dear Sam, We haven’t really talked since August.',
  },
  picture: { id: 'picture', kind: 'picture', name: '', says: 'The bay in winter light, with a small boat' },
}
const on = (open, ...ids) => ids.map((id) => ({ ...all[id], isOpen: id === open }))
const letter = [
  { id: 'p1', parts: [{ t: 'Dear Sam,', from: null }] },
  { id: 'p2', parts: [{ t: 'We haven’t really talked since August.', from: 'm1' }] },
  { id: 'p3', parts: [{ t: 'Would you like to come to the sea with me in January?', from: null }] },
  { id: 'p4', parts: [{ t: 'With love,', from: null }] },
]
const base = {
  letter: [],
  part: null,
  picture: null,
  last: null,
  choices: [],
  working: null,
  stopped: false,
  list: null,
  planning: null,
}
const theDay = { title: all.trip.name, text: TRIP, isWeek: true }
const theWeek = { title: 'Your week', text: WEEK, isWeek: true }
const trip = {
  ...base,
  plan: theDay,
  open: 'plan',
  last: 'by Sophia: The day',
  table: on('trip', 'week', 'trip', 'route'),
  lines: [
    you('Let us organize a trip for Sunday to the snow.'),
    her('I found Prato Nevoso. The day is planned beside you.'),
  ],
}
/** Three places to stop at on the way, next to each other. */
const stops = {
  ...trip,
  open: 'options',
  last: 'by Sophia: 3 to choose from',
  table: [
    ...on(null, 'week', 'trip', 'route'),
    {
      id: 'options-1',
      kind: 'options',
      name: 'Lunch, on the way',
      says: 'Area Esino Est, Area Conero Ovest, Trattoria da Leo. Area Esino Est: the only one with a separate restaurant; There at: about 13:45; Detour: none, on the motorway; What there is: restaurant meals and a bar; Open that day: 11:00 to 15:00 | Area Conero Ovest: There at: about 14:05; Detour: none, on the motorway; What there is: a grill and a market | Trattoria da Leo: vegetarian menu; There at: about 14:20; Detour: 10 minutes; Price: about 25 euros',
      isOpen: true,
      choices: [
        { id: 'options-1/o1', says: '1. Area Esino Est: a rest area with a self-service restaurant and a bar' },
        { id: 'options-1/o2', says: '2. Area Conero Ovest: a rest area with grilled food and a view of the hills' },
        {
          id: 'options-1/o3',
          says: '3. Trattoria da Leo: a family trattoria with a vegetarian menu, ten minutes from the way',
        },
      ],
    },
  ],
  lines: [
    you('Can you find a place for lunch on the way?'),
    her('Here are three: two rest areas, and a trattoria ten minutes away. Which one do you like?'),
  ],
}
/** They asked something about one of them, and what was looked up for that lies open now: the ones to choose from lie below. */
const asked = {
  ...stops,
  table: [
    ...stops.table.map((one) => ({ ...one, isOpen: false, wasOpen: one.id === 'options-1' })),
    {
      id: 'options-2',
      kind: 'answer',
      name: 'Area Esino Est',
      says: 'Area Esino Est: A rest area on the motorway with a playground.; Playground: yes, next to the restaurant',
      isOpen: true,
      choices: [],
    },
  ],
  lines: [...stops.lines, you('Is there a playground at the first one?'), her('Yes, right next to the restaurant.')],
}
/** The night out is in the trip already. */
const settled = {
  ...stops,
  open: 'plan',
  table: [
    ...on('trip', 'week', 'trip'),
    {
      id: 'options-1',
      kind: 'options',
      name: 'After midnight in Ancona',
      says: 'Night on the Piazza Roma. Night on the Piazza Roma: free; At your hour: 0:30 to 2:00',
      isOpen: false,
      choices: [
        { id: 'options-1/o1', says: '1. Night on the Piazza Roma: music in the square (taken already)', isTaken: true },
      ],
    },
  ],
  lines: [
    you('The risk of rain is low, so let’s add the night on the piazza to our trip.'),
    her('The night on the Piazza Roma is in your trip now, from half past midnight until two.'),
  ],
}
/** An evening far away for one thing, and a party that was only found until now. */
const EVENING = `Thursday 31: 12:00 to 18:30 Drive to Ancona, 19:00 to 22:00 Dinner at Ada’s
The way home isn’t planned yet.
The forecast there for that day, by Google: 8:00 cloudy 6°; 14:00 some clouds 9°; 20:00 clear 7°. The hours before 8:00 and after 20:00 are not in it, and can be asked for.`
const party = her(
  'I found a party on the Piazza Roma in Ancona, from half past midnight until two. Would you like that?',
)
const evening = {
  ...base,
  plan: { title: 'Dinner at Ada’s', text: EVENING, isWeek: true },
  open: 'plan',
  last: 'by Sophia: The day',
  table: [
    { ...all.week, says: 'Thursday: Dinner at Ada’s', isOpen: false },
    { ...all.trip, name: 'Dinner at Ada’s', says: 'Thursday 31, from Genoa to Ancona by car', isOpen: true },
  ],
  lines: [
    you('On the 31st we have dinner at Ada’s in Ancona. Is there something going on there after midnight?'),
    party,
  ],
}
/** She has to know whether they would leave the motorway for a stop. */
const detour = {
  ...evening,
  open: 'route',
  choices: ['Only on the motorway', 'A short detour is fine'],
  lines: [
    you('On the 31st we have dinner at Ada’s in Ancona, and we drive there from Genoa.'),
    you('Can you help me find a place for lunch, an hour or an hour and a half after we leave?'),
    her('Should it be right on the motorway, or is a short detour fine too?'),
  ],
}
/** A place for lunch was taken from those that lay next to each other, and it stands in the drive. */
const lunch = {
  ...evening,
  plan: {
    title: 'Dinner at Ada’s',
    text: `${EVENING}\nOn the way there: Lunch at Area Esino Est from 13:30 to 14:15.`,
    isWeek: true,
  },
  lines: [
    you('Only on the motorway, please.'),
    her('I found Area Esino Est, right on the motorway, about 13:30. Shall I put it into the trip?'),
    you('Yes, put it in the plan.'),
    her('It’s in. You have lunch at Area Esino Est from 13:30 and still get there at 18:30.'),
    you('Will it rain in Ancona that night?'),
    her('Google says 15 percent at midnight.'),
  ],
}
/** The same, where nobody could tell yet when they would be there. */
const noted = {
  ...lunch,
  plan: { title: 'Dinner at Ada’s', text: EVENING, isWeek: true },
  lines: [
    ...lunch.lines.slice(0, 3),
    her('It is noted as your stop, but I couldn’t work out when you would be there, so it has no hour yet.'),
  ],
}
/** When they go home the next day is open, and she asked. */
const goingHome = {
  ...evening,
  choices: ['We don’t know yet'],
  lines: [
    you('We stay the night there.'),
    her('You leave at 12:45 and are there at 18:30. When do you drive home the next day? It can stay open.'),
  ],
}
/** Only one was found, and it lies there: nobody has said yet that they take it. */
const onlyOne = {
  ...evening,
  open: 'options',
  table: [
    ...evening.table.map((one) => ({ ...one, isOpen: false })),
    {
      id: 'options-1',
      kind: 'options',
      name: 'After midnight in Ancona',
      says: 'Next to each other: Night on the Piazza Roma',
      isOpen: true,
      choices: [{ id: 'options-1/o1', says: '1. Night on the Piazza Roma: music in the square until two' }],
    },
  ],
  lines: [
    you('Is there any other option?'),
    her('I only found the same one: the night on the Piazza Roma, free, from half past twelve.'),
    you('Then I will consider it. Will it rain from midnight to two?'),
    her('Google says some clouds, and the chance of rain is twenty percent at most.'),
  ],
}
/** The forecast took its place: what lies behind it is one press or one word away. */
const rain = {
  ...onlyOne,
  open: 'weather',
  table: [
    ...onlyOne.table.map((one) => ({ ...one, isOpen: false, wasOpen: one.id === 'options-1' })),
    {
      id: 'weather-1',
      kind: 'weather',
      name: 'The weather in Ancona',
      says: 'Friday 1 January, 0:00 to 3:00',
      isOpen: true,
    },
  ],
  lines: [
    ...onlyOne.lines.slice(0, 2),
    you('What’s the weather from midnight to three?'),
    her('Dry, says Google, 12 degrees.'),
  ],
}
/** Google Calendar was offered a while ago, and since then something else was put in. */
const offeredGoogle = {
  ...evening,
  choices: ['Connect Google and put it there', 'Not now'],
  isOffer: true,
  asksOther: false,
  lines: [
    her(
      'The trip is in your calendar for Thursday. It isn’t in your Google Calendar yet; would you like me to add it there?',
    ),
    you('I don’t see the party on the calendar yet.'),
    her('You’re right. The party is on the plan now, at half past twelve.'),
  ],
}
/** What a present costs or who it is for was asked, before any were looked for. */
const present = {
  ...evening,
  choices: ['Something to eat', 'Something for the house'],
  lines: [
    you('I need a small present for Ada. Show me a few.'),
    her('What does she like: something to eat, or something for the house?'),
  ],
}
/** Two questions of hers, and only the first of them has something to press. */
const twice = {
  ...evening,
  choices: ['Connect Google and put it there', 'Not now'],
  isOffer: true,
  asksOther: true,
  lines: [
    ...evening.lines,
    you('Yes, that sounds good.'),
    her('It is in your week. Should I add it to your Google Calendar too?'),
    her('Should I add the party from twelve-thirty to two to the day as well?'),
  ],
}
const tripL = {
  ...base,
  letter,
  plan: theDay,
  open: 'plan',
  table: on('trip', 'text', 'week', 'trip', 'route'),
  lines: [her('The day at Prato Nevoso is planned beside you.')],
}
const week = {
  ...base,
  plan: theWeek,
  open: 'plan',
  table: on('week', 'week', 'trip', 'route'),
  lines: [her('Your week is up to date. What else belongs in it?')],
  planning: 'what else belongs in their week',
}
const route = {
  ...base,
  plan: theDay,
  open: 'route',
  table: on('route', 'week', 'trip', 'route'),
  lines: [you('Open the route.'), her('The way from Genoa to Prato Nevoso is open, about an hour and a half by car.')],
}
const photos = {
  ...base,
  plan: theDay,
  open: 'photos',
  table: on('photos', 'week', 'trip', 'route', 'photos'),
  lines: [you('What does it look like there?'), her('Here are real photos of Prato Nevoso.')],
}
const card = {
  ...base,
  letter,
  picture: { says: all.picture.says, words: null, on: true, seen: false },
  plan: theWeek,
  open: 'letter',
  table: on('text', 'week', 'text', 'picture'),
  lines: [her('The postcard for Sam is ready.')],
}
const text = {
  ...base,
  letter,
  plan: null,
  open: 'letter',
  table: on('text', 'text'),
  lines: [you('Write a letter to Sam.'), her('It’s there. How does it feel?')],
}
const none = { ...base, plan: null, open: null, table: [], lines: [her('Hi. What’s on your mind?')] }
const sea = {
  ...none,
  lines: [you('I keep thinking about Camogli.'), her('What draws you there?')],
}
/** What would change in Google Calendar is listed, and she asked whether it should. */
const listed = {
  ...week,
  choices: ['Change it there', 'Not now'],
  isOffer: true,
  lines: [
    you('Put the workouts in my Google Calendar as well.'),
    her('Here’s what would change: the two workouts, and the drive and the dinner an hour later. Shall I?'),
  ],
}
/** One answer or several: both look for it. */
const FINDS = new Set(['compare', 'look_up'])
export const atTheTable = [
  [trip, 'Show me the calendar, please', ['show'], undefined, { thing: 'week-1' }],
  [trip, 'Let’s go back to our calendar', ['show'], undefined, { thing: 'week-1' }],
  [trip, 'Show me my week again', ['show'], undefined, { thing: 'week-1' }],
  [trip, 'We can complete the calendar for the week', ['replan', 'show'], undefined, { thing: 'week-1' }],
  [trip, 'Can you show me some pictures of the place', ['photos']],
  [trip, 'I want to see a real photo of the place', ['photos']],
  [trip, 'What does the restaurant look like?', ['photos']],
  [trip, 'Can you bring up a link to the website?', ['site']],
  [trip, 'Open the restaurant’s website', ['site']],
  [trip, 'Open the route for me', ['route', 'show']],
  [trip, 'Show me the map bigger', ['route', 'show']],
  [trip, 'Can I see the itinerary on the map?', ['route', 'show']],
  [trip, 'Is there another way without the motorway?', ['route']],
  [trip, 'Where could we stop on the way?', ['route']],
  [trip, 'Is that the weather for Sunday?', ['talk', 'weather'], undefined, { known: true }],
  [trip, 'At what time do we get home?', ['talk'], undefined, { known: true }],
  [trip, 'Show me the trip and the week next to each other', ['beside'], undefined, { pair: ['week-1', 'trip-1'] }],
  [trip, 'What does it look like there?', ['photos']],
  [trip, 'Show me the restaurant', ['photos']],
  [trip, 'Can I see it?', ['photos', 'show']],
  [trip, 'I’d love to have an idea of the trail before we go', ['photos']],
  [trip, 'Is it pretty up there? Let me have a look', ['photos']],
  [trip, 'Can you show me some picture of the place', ['photos']],
  [trip, 'I want to see a real photo, not a drawing', ['photos']],
  [trip, 'Could we go by train instead?', ['replan', 'route']],
  [trip, 'Make lunch a bit later', ['replan'], undefined, { thing: 'trip-1' }],
  [trip, 'Not more than an hour by car, please', ['replan']],
  [trip, 'I like it', ['talk']],
  [trip, 'Will there really be snow?', ['talk', 'weather', 'look_up']],
  [trip, 'What will the weather be like there on Saturday?', ['weather']],
  [evening, 'Can you check if there is any rain forecasted there between midnight and five a.m.?', ['weather']],
  [evening, 'Will it rain during the night?', ['weather']],
  [evening, 'You have a connection with Google weather actually, right? You can check there.', ['weather']],
  [evening, 'Do I need an umbrella after the party?', ['weather', 'talk']],
  [evening, 'How cold will it be at two in the night?', ['weather']],
  [evening, 'You can confirm the event, you can put it in the plan.', ['replan']],
  [evening, 'Yes, let’s add the party to the trip', ['replan']],
  [evening, 'Let’s make sure that this day is properly added to our calendar.', ['enter']],
  [evening, 'Put the finish time around four in the morning', ['replan']],
  ...['Yeah, of course.', 'Yes, please.', 'Sure'].map((said) => [twice, said, ['replan', 'enter']]),
  [twice, 'Yes, put it in my Google Calendar', ['Connect Google and put it there', 'to_google']],
  [{ ...twice, asksOther: false, lines: twice.lines.slice(0, -1) }, 'Yeah, of course.', [twice.choices[0]]],
  [trip, 'Find out if the road is open', ['look_up']],
  [trip, 'Close this', ['close']],
  [trip, 'Make me a list of what to pack', ['list']],
  [trip, 'Send the trip to Sam', ['mail']],
  [trip, 'What did we say about Tuesday?', ['talk', 'show']],
  [trip, 'Take that back', ['undo']],
  [tripL, 'Show me the letter I wrote', ['show'], undefined, { thing: 'letter-1' }],
  [week, 'Go back to the trip', ['show'], undefined, { thing: 'trip-1' }],
  [week, 'Show me the day on Sunday', ['show'], undefined, { thing: 'trip-1' }],
  [week, 'How do we get there on Sunday?', ['route', 'show', 'talk']],
  [week, 'Move the dinner with Ada to Wednesday', ['replan'], undefined, { thing: 'week-1' }],
  [week, 'When is my dinner with Ada?', ['talk'], undefined, { known: true }],
  ...['Yes.', 'Yes, please.', 'Okay, go ahead', 'Do it'].map((said) => [listed, said, ['Change it there']]),
  ...['No.', 'Not now, thanks', 'No, leave it'].map((said) => [listed, said, ['Not now']]),
  [listed, 'Move the Wednesday workout to Thursday first', ['replan']],
  [week, 'Put this into my Google calendar', ['to_google']],
  // Their own calendar at Google is looked into, or gets what was planned: two different things.
  [trip, 'Add this trip to Google Calendar', ['to_google']],
  [trip, 'Put it in my real calendar at Google, please', ['to_google']],
  [week, 'Can you sync these workouts to my Google Calendar?', ['to_google']],
  [week, 'Connect my Google Calendar', ['google']],
  [week, 'Can you see what I already have in my Google Calendar?', ['google']],
  [none, 'Have a look at my Google Calendar first', ['google']],
  [week, 'Read my Google Calendar again, I changed something there', ['google']],
  [week, 'Do you have access to my real calendar?', ['google', 'talk']],
  [none, 'Do you like Google?', ['talk']],
  // “The calendar” is the one that lies here, and what was planned stands in it afterwards; another one is only meant where they say so.
  [trip, 'Looks good. You can add it to the calendar.', ['enter']],
  [trip, 'Can you put it directly on the calendar?', ['enter']],
  [trip, 'Perfect, I confirm the trip, add it to my calendar', ['enter']],
  [trip, 'Put this trip into my week', ['enter']],
  [trip, 'Okay, let’s book that day in my calendar then', ['enter']],
  [route, 'Good, add the trip to the calendar', ['enter']],
  [trip, 'Save it as a file for the calendar on my phone', ['export']],
  [trip, 'Can you export it to Outlook?', ['export']],
  [week, 'Can I have it on my phone calendar?', ['export', 'mail']],
  [week, 'I have a dentist on Thursday at five', ['replan', 'plan']],
  [week, 'Show me the week next to the trip', ['beside'], undefined, { pair: ['week-1', 'trip-1'] }],
  [sea, 'Show me the harbour', ['photos']],
  [sea, 'What does it look like in winter?', ['photos']],
  [none, 'What do trofie al pesto look like?', ['photos']],
  [none, 'Can you show me the Matterhorn', ['photos']],
  [none, 'I need a picture for my sister’s birthday card, two cats on a sofa', ['picture']],
  [none, 'Imagine a tiny house on the moon, can I see that?', ['picture']],
  [none, 'How do I get from Genoa to Turin?', ['route']],
  [none, 'I had a long day', ['talk']],
  [none, 'Open the website of the Uffizi', ['site']],
  [none, 'Plan my week', ['plan']],
  // She may offer to plan what they only tell; where they would like to go somewhere, she begins, and asks first.
  [none, 'I’d like to go somewhere in the snow on Sunday, by car from Genoa.', ['plan']],
  [none, 'On Saturday I want to see the sea, somewhere not too far', ['plan']],
  [none, 'We have dinner with friends in Milan on Saturday.', ['talk']],
  [none, 'Last Sunday we went to the snow, it was lovely', ['talk']],
  [
    { ...none, lines: [you('We have dinner in Milan on Saturday at eight, by train from Genoa.'), her('How lovely.')] },
    'Put it in the calendar',
    ['enter', 'plan'],
  ],
  [none, 'What do you think about winter?', ['talk']],
  [text, 'Make it nicer for my mother', ['picture', 'change']],
  [text, 'It needs something with snow on it', ['picture', 'change']],
  [text, 'I’d like something with snow on the card', ['picture']],
  [text, 'A little boat in the evening light would be lovely on the front', ['picture']],
  [card, 'Can it have more snow?', ['picture']],
  [card, 'Make the sky a bit warmer', ['picture']],
  [card, 'Show me my week', ['show'], undefined, { thing: 'week-1' }],
  [card, 'Turn it over', ['turn']],
  [card, 'Show me both sides', ['both']],
  [card, 'Let me see the picture', ['turn', 'show']],
  [card, 'Send it to my mother', ['mail']],
  [photos, 'Could I have one like that as a painting for the card', ['picture']],
  [photos, 'I’d rather have it drawn', ['picture']],
  [photos, 'Lovely. Back to the day', ['show'], undefined, { thing: 'trip-1' }],
  [photos, 'And the restaurant?', ['photos']],
  [photos, 'Do they have a website?', ['site', 'look_up']],
  [photos, 'Are they open on Sunday?', ['look_up', 'talk']],
  [route, 'And by train?', ['route']],
  [route, 'Avoid the tolls', ['route']],
  [route, 'Can we stop in Ceva on the way?', ['route', 'replan']],
  [route, 'Back to the trip', ['show'], undefined, { thing: 'trip-1' }],
  [route, 'Take me back to the calendar', ['show'], undefined, { thing: 'week-1' }],
  [route, 'Put the week next to it', ['beside'], undefined, { pair: ['week-1', 'route-trip-1'] }],
  [route, 'How long does it take?', ['talk', 'route']],
  [route, 'And the way back?', ['route']],
  [route, 'What if we walk the last bit?', ['route', 'talk']],
  [
    {
      ...trip,
      choices: ['22:00 is fine'],
      lines: [...trip.lines, her('I have you set off for home at 22:00, which is only my guess. Is that right?')],
    },
    'No, at eleven.',
    ['replan'],
  ],
  [
    {
      ...trip,
      choices: ['22:00 is fine'],
      lines: [...trip.lines, her('I have you set off for home at 22:00, which is only my guess. Is that right?')],
    },
    'Yes, that’s right.',
    ['22:00 is fine'],
  ],
  // Several of a kind next to each other: to find them, and to take one.
  [trip, 'Can you show me two or three places for dinner there, next to each other?', ['compare']],
  [trip, 'What are the options for lunch up there?', ['compare']],
  [trip, 'I need warm gloves for that. What could I buy for thirty euros?', ['compare']],
  [none, 'We want to go to the sea in May. Show me a few towns so that we can choose.', ['compare']],
  [none, 'Which headphones would you recommend for running? Let me compare some.', ['compare']],
  [route, 'Where could we have lunch on the way?', ['route', 'compare']],
  [{ ...route, working: 'is looking for a stop on the way' }, 'Are you doing something?', ['talk']],
  [{ ...route, working: 'is looking for a stop on the way' }, 'Did you find anything yet?', ['talk']],
  [{ ...route, working: 'is looking for a stop on the way' }, 'Stop looking, we eat at home.', ['stop']],
  [
    evening,
    'Would you help me find a place to have lunch, one hour, one hour and a half at most after we start the trip?',
    ['route'],
  ],
  [evening, 'Show me three options for a lunch stop on the drive', ['route']],
  [evening, 'We’d like to have a coffee on the way there', ['route', 'replan']],
  [trip, 'Would you help me to find one event there that we could go to after midnight?', ['compare']],
  [trip, 'Is there a concert on Saturday that we could go to?', ['compare', 'look_up']],
  ...['Only on the motorway, please.', 'On the highway, nothing that needs a detour.', 'The first one'].map((said) => [
    detour,
    said,
    ['Only on the motorway'],
  ]),
  // Which it is of the two is read out of the talk then.
  [detour, 'Both are fine, if it’s nice.', ['A short detour is fine', 'route']],
  ...['A short detour is okay.', 'Yes, a little detour is no problem'].map((said) => [
    detour,
    said,
    ['A short detour is fine'],
  ]),
  [detour, 'Forget the lunch, we eat at home before we go.', ['replan', 'no', 'talk']],
  ...[lunch, noted].flatMap((is) =>
    ['Forget about the lunch for now.', 'Forget the lunch', 'We don’t need the stop any more'].map((said) => [
      is,
      said,
      ['replan'],
    ]),
  ),
  [lunch, 'Would you help me to find one event there that we could go to after midnight?', ['compare']],
  [lunch, 'Can you find one event there after midnight?', ['compare', 'look_up']],
  [goingHome, 'I don’t know yet', ['We don’t know yet']],
  [goingHome, 'On Friday, after breakfast, around ten.', ['replan']],
  // An answer and a wish in one breath, and two wishes: neither is lost.
  [
    goingHome,
    'Um, I don’t know yet, we stay open about that, but before we close the day, I’d like you to look for some events that we may go to in Ancona after midnight',
    ['We don’t know yet'],
    undefined,
    { also: FINDS },
  ],
  [goingHome, 'We don’t know yet. And will it rain that night?', ['We don’t know yet'], undefined, { also: 'weather' }],
  [goingHome, 'Leave it open. Can you show me my week?', ['We don’t know yet'], undefined, { also: 'show' }],
  [
    detour,
    'Only on the motorway. And check the weather for the evening, please.',
    ['Only on the motorway'],
    undefined,
    { also: 'weather' },
  ],
  [evening, 'Add the party to the plan, and tell me if it will rain then.', ['replan'], undefined, { also: 'weather' }],
  [
    trip,
    'Open the route and show me some photos of the restaurant.',
    ['route', 'show', 'photos'],
    undefined,
    { also: new Set(['route', 'show', 'photos']) },
  ],
  [
    onlyOne,
    'Okay, we can then confirm and we can put it on the calendar',
    ['choose'],
    undefined,
    { option: 'options-1/o1', also: 'enter' },
  ],
  [
    onlyOne,
    'Good, we’ll go there. Add it to the calendar.',
    ['choose'],
    undefined,
    { option: 'options-1/o1', also: 'enter' },
  ],
  ...['Okay, back to the event.', 'Show me the event again', 'Go back'].map((said) => [
    rain,
    said,
    ['show'],
    undefined,
    { thing: 'options-1' },
  ]),
  [rain, 'Show me the day', ['show'], undefined, { thing: 'trip-1' }],
  [rain, 'And at five in the morning?', ['weather']],
  [rain, 'Good, we go there then', ['choose'], undefined, { option: 'options-1/o1' }],
  [onlyOne, 'I’m not sure about it yet.', ['talk', 'no'], undefined, { option: null }],
  [offeredGoogle, 'Okay, very good. Can you put it on the calendar now', ['enter']],
  [offeredGoogle, 'Yes, please.', ['Connect Google and put it there']],
  [offeredGoogle, 'Yes, put it in Google', ['Connect Google and put it there', 'to_google']],
  [present, 'Something to eat, she loves chocolate.', ['Something to eat', 'compare']],
  [present, 'She’s into gardening.', ['compare']],
  [stops, 'Any option should be on the highway, nothing that needs a detour. Remove the others.', ['route', 'compare']],
  [stops, 'The second one', ['choose'], undefined, { option: 'options-1/o2' }],
  [stops, 'Let’s stop at Area Conero Ovest', ['choose'], undefined, { option: 'options-1/o2' }],
  [stops, 'The first one sounds good, put it in the plan', ['choose', 'replan'], undefined, { option: 'options-1/o1' }],
  [stops, 'I’d like the one with the vegetarian menu', ['choose'], undefined, { option: 'options-1/o3' }],
  [stops, 'Which of them is the cheapest?', ['talk']],
  [stops, 'Which one has an actual restaurant inside?', ['talk'], undefined, { option: null }],
  [stops, 'What time are we supposed to arrive at Area Esino Est?', ['talk'], undefined, { option: null }],
  ...[
    'Okay, that sounds like a reasonable option. Let’s add this stop along the way.',
    'Good, we stop there then.',
  ].map((said) => [asked, said, ['choose'], undefined, { option: 'options-1/o1' }]),
  [settled, 'Okay, perfect. So our day is pretty much planned.', ['talk', 'no'], undefined, { option: null }],
  [settled, 'Okay, perfect. Let’s add it to the calendar, please.', ['enter'], undefined, { option: null }],
  [stops, 'Do you have any others?', ['compare', 'route']],
  [stops, 'Show me others', ['compare', 'route']],
  [stops, 'Take the first one', ['choose'], undefined, { option: 'options-1/o1' }],
  [stops, 'None of them. We eat at home before we leave.', ['no', 'replan', 'talk'], undefined, { option: null }],
  [
    stops,
    'Okay, let’s have the lunch at the trattoria then',
    ['choose', 'replan'],
    undefined,
    { option: 'options-1/o3' },
  ],
  [stops, 'Is there a playground at the first one?', ['look_up'], undefined, { option: null }],
  [stops, 'Back to the trip', ['show'], undefined, { thing: 'trip-1' }],
  [stops, 'Add it to my calendar', ['enter']],
]
