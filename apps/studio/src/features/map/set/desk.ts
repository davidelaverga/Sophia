// One's own study (docs/plans/studio-room.md, tools/room-set/study.py): the desk one sits at, the wall over it that has one's
// day, and the door that stands open to the room everybody meets in. In the room's own metres, as place.ts has them. Pure.
import { rad } from '../camera.ts'
import { HERS, inPicture, LENS, onSet, type Eye, type Place3, type SetPlace } from './place.ts'

/** Sitting at it. */
export const AT_DESK: Eye = { x: 0, y: -1.75, z: 1.66, turn: 0, down: rad(8.5) }
/** The wall's own board: its face, its middle, and how large it is. */
export const DAY = { y: 5.095, z: 2.08, w: 5.9, h: 2.2 }
export const DOOR = { x: 4.1, y: 5.17, half: 0.75, top: 2.6 }
/** In the door, about to go through it. */
export const IN_DOOR: Eye = { x: DOOR.x, y: DOOR.y - 1.15, z: 1.62, turn: 0, down: rad(4) }

/** How near the edge of the stage the door may come, of its width; the air over the board; and how large it is at the most. */
const FITS = { side: 0.468, over: 20, most: 1.3 }
/** The far edge of the desk is never lower than this, of the stage: there is always some of it. */
const DESK = { y: 0.87, z: 0.74, at: 0.84 }

/** The study as a stage has it: the board whole under the app's bar, and the door whole beside it. */
export function deskIn(stage: SetPlace['stage']): SetPlace {
  const lens = LENS.wide
  const across = inPicture(AT_DESK, lens, { x: DOOR.x + DOOR.half + 0.1, y: DAY.y, z: DAY.z }).u - 0.5
  const [top, desk] = [DAY.z + DAY.h / 2, DESK].map((at) =>
    typeof at === 'number'
      ? inPicture(AT_DESK, lens, { x: 0, y: DAY.y, z: at }).v
      : inPicture(AT_DESK, lens, { x: 0, y: at.y, z: at.z }).v,
  )
  const tall = (stage.h * DESK.at - FITS.over) / ((desk ?? 1) - (top ?? 0))
  const h = Math.min((stage.w * FITS.side) / across / lens.across, stage.h * FITS.most, tall)
  const w = h * lens.across
  return { which: 'wide', w, h, left: stage.w / 2 - w / 2, top: FITS.over - (top ?? 0) * h, stage }
}

/** Straight before the board, as near as what is open on it can be read from. */
export function beforeDay(
  place: SetPlace,
  reads: { across: number; down: number; middle: number; looks: number },
): Eye {
  const { w, h } = place.stage
  const want = Math.min((w * reads.across) / DAY.w, (h * reads.down) / DAY.h)
  const face: Place3 = { x: 0, y: DAY.y, z: DAY.z }
  const is = onSet(place, face, AT_DESK)
  let eye: Eye = { ...AT_DESK, y: DAY.y - (is.far * is.metre) / want, down: reads.looks }
  // Up or down until it is where it is read.
  for (let i = 0; i < 3; i += 1) {
    const at = onSet(place, face, eye)
    eye = { ...eye, z: eye.z + (h * reads.middle - at.y) / at.metre }
  }
  return eye
}

/** What the page has of it, in the stage's own pixels: the board, her light, and the door. */
export function onDesk(place: SetPlace) {
  const at = (x: number, z: number, y = DAY.y) => onSet(place, { x, y, z }, AT_DESK)
  const [corner, other] = [at(-DAY.w / 2, DAY.z + DAY.h / 2), at(DAY.w / 2, DAY.z - DAY.h / 2)]
  const [left, right] = [at(DOOR.x - DOOR.half, 0, DOOR.y), at(DOOR.x + DOOR.half, DOOR.top, DOOR.y)]
  return {
    day: { x: corner.x, y: corner.y, w: other.x - corner.x, h: other.y - corner.y },
    her: onSet(place, HERS, AT_DESK),
    door: { x: left.x, y: right.y, w: right.x - left.x, h: left.y - right.y },
  }
}
