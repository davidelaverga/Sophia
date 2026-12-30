// A place that has nothing on the model, where the section before left what it had (Home, while Personal is locked): the room is open and
// what stood in it is gone.
import { useEffect } from 'react'
import { noRoom, useWorld } from './world.ts'

const NOTHING = { solids: [], arcs: [], light: null, busy: false, named: false, words: () => [] }

export default function Cleared(): null {
  const world = useWorld()
  useEffect(() => {
    if (!world || world === 'none') return
    noRoom()
    world.scene.show(NOTHING)
  }, [world])
  return null
}
