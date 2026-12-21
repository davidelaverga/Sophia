// A card whose press settled it says so before it goes (design 02: a press shows sending, then what happened, then the
// receipt). These are the two waits, in one place so the card and its host agree: the card dresses its going at SAID_MS
// (surface.css, `data-going`), and the host takes it from its list at GONE_MS, once the going has played.
/** How long a settled card stands with its result before it starts to go. Long enough to read four words. */
export const SAID_MS = 1400
/** When the host may take the card away: the result, then the going (the enter duration, 240 ms) with a little room. */
export const GONE_MS = SAID_MS + 320
