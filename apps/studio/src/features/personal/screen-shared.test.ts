import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ANSWER_MS, screenTabs, type ScreenChannel } from './screen-shared.ts'

/** One browser's tabs, in the check's hands: what a tab posts reaches every other tab; time moves when told. */
function browser() {
  const tabs: { heard: ((e: { data: unknown }) => void)[]; gone: boolean }[] = []
  let timers: { at: number; fn: () => void }[] = []
  let now = 0
  const tab = (id: string, withChannel = true) => {
    const me = { heard: [] as ((e: { data: unknown }) => void)[], gone: false }
    const leave: (() => void)[] = []
    const back: (() => void)[] = []
    tabs.push(me)
    const channel: ScreenChannel = {
      postMessage: (data) => {
        if (me.gone) return
        for (const other of tabs) if (other !== me && !other.gone) for (const fn of other.heard) fn({ data })
      },
      addEventListener: (_type, fn) => {
        me.heard.push(fn)
      },
    }
    const screens = screenTabs({
      id,
      open: () => (withChannel ? channel : null),
      onLeave: (fn) => leave.push(fn),
      onBack: (fn) => back.push(fn),
      later: (fn, ms) => timers.push({ at: now + ms, fn }),
    })
    return {
      screens,
      leaves: () => leave.forEach((fn) => fn()),
      /** Gone without a word: a crash. */
      crashes: () => {
        me.gone = true
      },
      comesBack: () => back.forEach((fn) => fn()),
    }
  }
  const wait = (ms: number) => {
    now += ms
    const due = timers.filter((t) => t.at <= now)
    timers = timers.filter((t) => t.at > now)
    for (const t of due) t.fn()
  }
  return { tab, wait }
}

describe('which tabs of this browser share a screen (screen-shared.ts)', () => {
  it('a tab whose call shares a screen is heard by another until it stops', () => {
    const b = browser()
    const home = b.tab('home')
    const call = b.tab('call')
    assert.equal(home.screens.shared(), false)
    call.screens.share(true)
    assert.equal(home.screens.shared(), true)
    assert.equal(call.screens.shared(), true, 'its own share counts too')
    call.screens.share(false)
    assert.equal(home.screens.shared(), false)
    assert.equal(call.screens.shared(), false)
  })

  it('a tab that opens during a share asks, and hears it', () => {
    const b = browser()
    const call = b.tab('call')
    call.screens.share(true)
    const late = b.tab('late')
    assert.equal(late.screens.shared(), true)
    b.wait(ANSWER_MS)
    assert.equal(late.screens.shared(), true, 'the sharing tab answered: it stays')
  })

  it('a tab that goes away while it shares says it stopped', () => {
    const b = browser()
    const home = b.tab('home')
    const call = b.tab('call')
    home.screens.shared()
    call.screens.share(true)
    call.leaves()
    assert.equal(home.screens.shared(), false)
  })

  it('a sharing tab gone without a word is dropped once a tab back in sight gets no answer, never before', () => {
    const b = browser()
    const home = b.tab('home')
    const call = b.tab('call')
    home.screens.shared()
    call.screens.share(true)
    call.crashes()
    assert.equal(home.screens.shared(), true, 'nothing said yet: it still counts')
    home.comesBack()
    b.wait(ANSWER_MS - 1)
    assert.equal(home.screens.shared(), true, 'still waiting for answers: the space never shows for a moment')
    b.wait(1)
    assert.equal(home.screens.shared(), false)
  })

  it('a tab back in sight keeps a share that answers', () => {
    const b = browser()
    const home = b.tab('home')
    const call = b.tab('call')
    home.screens.shared()
    call.screens.share(true)
    home.comesBack()
    b.wait(ANSWER_MS)
    assert.equal(home.screens.shared(), true)
  })

  it('a sharing tab back from the back-forward cache says it shares again', () => {
    const b = browser()
    const home = b.tab('home')
    const call = b.tab('call')
    home.screens.shared()
    call.screens.share(true)
    call.leaves()
    assert.equal(home.screens.shared(), false)
    call.comesBack()
    assert.equal(home.screens.shared(), true)
  })

  it('tells its listeners when what it reads changes, and only then', () => {
    const b = browser()
    const home = b.tab('home')
    const call = b.tab('call')
    let told = 0
    home.screens.subscribe(() => told++)
    call.screens.share(true)
    call.screens.share(true)
    assert.equal(told, 1)
    call.screens.share(false)
    assert.equal(told, 2)
  })

  it('without a channel, only this tab’s own share is known', () => {
    const b = browser()
    const alone = b.tab('alone', false)
    const call = b.tab('call')
    call.screens.share(true)
    assert.equal(alone.screens.shared(), false)
    alone.screens.share(true)
    assert.equal(alone.screens.shared(), true)
  })
})
