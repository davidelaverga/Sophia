import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { cameraNext, setCameraNext } from './camera-next.ts'

const at = (pathname: string) => Object.assign(globalThis, { location: { pathname } })

describe('the camera asked for beside Join', () => {
  afterEach(() => {
    setCameraNext(false)
    Reflect.deleteProperty(globalThis, 'location')
  })
  it('is for the room it was asked for in, and for no other', () => {
    at('/p/one/studio')
    setCameraNext(true)
    assert.equal(cameraNext(), true)
    at('/p/two/studio')
    assert.equal(cameraNext(), false, 'another project’s join turns no camera on')
    at('/p/one/work')
    assert.equal(cameraNext(), true, 'back there, it is as it was left')
    setCameraNext(false)
    assert.equal(cameraNext(), false)
  })
})
