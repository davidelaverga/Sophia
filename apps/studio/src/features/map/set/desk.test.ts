// One's study on any stage (desk.ts): the day's board and the door whole on it, and some of the desk under them.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { AT_DESK, beforeDay, DAY, deskIn, onDesk } from './desk.ts'
import { onSet } from './place.ts'

const STAGES = [
  [1280, 614],
  [1440, 836],
  [1920, 1016],
  [1024, 640],
  [1366, 700],
  [1100, 900],
].map(([w = 0, h = 0]) => ({ x: 0, y: 64, w, h }))

describe('one’s study', () => {
  it('has the board, the door and some of the desk in sight', () => {
    for (const stage of STAGES) {
      const { day, door } = onDesk(deskIn(stage))
      const told = JSON.stringify(stage)
      assert.ok(day.x >= 0 && day.y >= 12 && day.x + day.w < door.x && day.w > stage.w * 0.4, told)
      assert.ok(door.x + door.w <= stage.w - 8 && door.y + door.h < stage.h, told)
      assert.ok(onSet(deskIn(stage), { x: 0, y: 0.87, z: 0.74 }, AT_DESK).y < stage.h * 0.86, told)
    }
  })

  it('has what is open on the board in the middle of the stage', () => {
    for (const stage of STAGES) {
      const place = deskIn(stage)
      const eye = beforeDay(place, { across: 0.76, down: 0.62, middle: 0.375, looks: 0.1 })
      const at = onSet(place, { x: 0, y: DAY.y, z: DAY.z }, eye)
      assert.ok(Math.abs(at.x - stage.w / 2) < 1 && Math.abs(at.y - stage.h * 0.375) < 4)
      assert.ok(at.metre * DAY.w <= stage.w * 0.78)
    }
  })
})
