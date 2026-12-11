// One call at a time, as the signed-in Studio keeps it (SignedIn's useCall): which call runs, and what a project's
// report means for it. Pure, so the order of reports is tested; React holds the call and tells the rest. Opening another
// project ends nothing: the call goes on, and the project on screen shows it (call-stays-across-projects.md).

/** What a report from a project's room asks of the app. */
export interface Reported<C> {
  /** Another project's call, ended by this one starting, without a word: the person asked for the new one. */
  leave: C | null
  /** The call that ended, or null. */
  ended: C | null
}

/** The call that runs. */
export function oneCall<C extends { projectId: string }>() {
  let running: C | null = null
  return {
    /** `projectId`'s room holds `next`, or no call; null when that changes nothing. */
    report(projectId: string, next: C | null): Reported<C> | null {
      const prev = running
      if (!next) {
        if (prev?.projectId !== projectId) return null // a project without a call ends nobody's call
        running = null
        return { leave: null, ended: prev }
      }
      running = next
      return { leave: prev?.projectId === projectId ? null : prev, ended: null }
    },
  }
}
