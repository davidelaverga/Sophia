// What the place that holds a person's projects is called in every bar and sentence. With the map on, the whole app is one
// room, and says it as Home does (next/home/mount-view.ts); without it, as it always has.
import { MAP } from './map.ts'

export const WORK_PLACE = MAP ? 'Projects' : 'Work'
