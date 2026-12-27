// From where each section looks at the one model (docs/plans/project-map.md): the same table, from another side of it, so
// going from one to the next is walking round it. The map has none: there the eye follows how near a person goes.
import { rad, type Pose } from '../camera.ts'

const from = (turn: number, up: number): Pose => ({ turn: rad(turn), up: rad(up), held: 1 })

export const POSES = {
  /** Low, as a person sits at it. */
  home: from(-6, 17),
  /** The room itself: straight on, lower still, her light over the table. */
  studio: from(0, 12),
  /** Beside their list, from high enough to see all of each: how far it is, and what stands on it. */
  goals: from(-16, 37),
  work: from(10, 30),
  knowledge: from(-13, 30),
  updates: from(15, 29),
  conversations: from(26, 20),
  resources: from(-13, 30),
  /** Your projects: from higher, as things one chooses among. */
  projects: from(-15, 30),
  /** Nothing of a team's stands there: only the floor and her light. */
  personal: from(0, 9),
} as const satisfies Record<string, Pose>

/** How much taller than on the map the model stands where it is seen from low. */
export const TALL = 1.7
