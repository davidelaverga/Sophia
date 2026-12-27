// What the page and the device keep of whoever is in, and that nobody else may find there. Signing out doesn't load the page again, nor does
// signing in: what a part of it keeps in memory is of the account that is in, and each part says here how its own goes. It goes before
// anything is drawn for another (App.tsx), however they came: here, by a link, or in another tab.
const all = new Set<() => void>()

/** Told once, as the part loads: puts it back as it was with nobody. It tells nobody of it: all that shows it goes with the account. */
export function goesWithAccount(forget: () => void): void {
  all.add(forget)
}

let owner: string | null = null
/** Whoever is in, before what this device keeps as each has it: two people who share one don’t find each other's. */
export const ofOwner = (): string => (owner === null ? '' : `${owner}.`)
export function ownedBy(account: string | null): void {
  if (account === owner) return
  const was = owner
  owner = account
  if (was !== null) for (const forget of all) forget()
}

/** What the pilot keeps on the device in words of a person's or their team's: each by an account, after its name. */
const WORDS = ['sophia.next.studio.pins.v1.', 'sophia.home.met.v1.'] as const
type Store = Pick<Storage, 'length' | 'key' | 'removeItem'>

/** Only whoever is in has theirs here; signed out, nobody has. */
export function wordsOnlyOf(account: string | null, given?: Store): void {
  try {
    const store = given ?? localStorage
    for (let i = store.length - 1; i >= 0; i -= 1) {
      const key = store.key(i) ?? ''
      const of = WORDS.find((name) => key.startsWith(name))
      if (of && (account === null || !key.slice(of.length).startsWith(account))) store.removeItem(key)
    }
  } catch {
    // Storage unavailable: nothing was kept.
  }
}
