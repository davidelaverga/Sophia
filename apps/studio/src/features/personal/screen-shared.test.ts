import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ANSWER_MS, screenTabs, type ScreenChannel } from './screen-shared.ts'

interface Tab {
  heard: ((e: { data: unknown }) => void)[]
  gone: boolean
  /** Its main thread is held up: what reaches it waits in `backlog` until it is free. */
  busy: boolean
  backlog: unknown[]
}

/**
 * One browser's tabs, in the check's hands: what a tab posts reaches every other tab; time moves when told. `queued`:
 * a post arrives only when the check delivers it, later than the read after it, as a real BroadcastChannel's does.
 * `locks: false`: a browser without Web Locks, which can't tell whether a silent tab is gone. `lateReads`: a read of the
 * locks answers only when the check gives it (`read`), with the locks as they were when it was asked, as
 * `locks.query()` does.
 */
function browser({ queued = false, locks = true, lateReads = false } = {}) {
  const tabs: Tab[] = []
  /** The share locks held, by tab: the browser lets a tab's go when the tab dies. */
  const held = new Set<string>()
  let timers: { at: number; fn: () => void }[] = []
  let posts: (() => void)[] = []
  let reads: (() => void)[] = []
  let now = 0
  const tab = (id: string, withChannel = true) => {
    const me: Tab = { heard: [], gone: false, busy: false, backlog: [] }
    const leave: (() => void)[] = []
    const back: (() => void)[] = []
    tabs.push(me)
    const reach = (data: unknown) => {
      for (const other of tabs) {
        if (other === me || other.gone) continue
        if (other.busy) other.backlog.push(data)
        else for (const fn of other.heard) fn({ data })
      }
    }
    const channel: ScreenChannel = {
      postMessage: (data) => {
        if (me.gone) return
        if (queued) posts.push(() => reach(data))
        else reach(data)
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
      hold: (on) => {
        if (!locks) return
        if (on) held.add(id)
        else held.delete(id)
      },
      holders: (answer) => {
        const asked = locks ? new Set([...held].filter((other) => other !== id)) : null
        if (lateReads) reads.push(() => answer(asked))
        else answer(asked)
      },
    })
    return {
      screens,
      leaves: () => leave.forEach((fn) => fn()),
      /** Gone without a word: a crash. The browser lets its lock go. */
      crashes: () => {
        me.gone = true
        held.delete(id)
      },
      /** Too busy to hear anything for a while, its share still running. */
      busy: () => {
        me.busy = true
      },
      /** Free again: what reached it meanwhile is heard now. */
      free: () => {
        me.busy = false
        const waiting = me.backlog
        me.backlog = []
        for (const data of waiting) for (const fn of me.heard) fn({ data })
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
  /** Every post made so far arrives (the posts they cause wait for the next delivery). */
  const deliver = () => {
    const due = posts
    posts = []
    for (const fn of due) fn()
  }
  /** Every read of the locks asked so far answers, with the locks as they were when it was asked. */
  const read = () => {
    const due = reads
    reads = []
    for (const fn of due) fn()
  }
  /** Tabs opened and their first question answered (or not) in time. */
  const settled = (...opened: { screens: { shared: () => boolean } }[]) => {
    for (const t of opened) t.screens.shared()
    wait(ANSWER_MS)
  }
  return { tab, wait, deliver, read, settled }
}

describe('which tabs of this browser share a screen (screen-shared.ts)', () => {
  it('a tab whose call shares a screen is heard by another until it stops', () => {
    const b = browser()
    const home = b.tab('home')
    const call = b.tab('call')
    b.settled(home, call)
    assert.equal(home.screens.shared(), false)
    call.screens.share(true)
    assert.equal(home.screens.shared(), true)
    assert.equal(call.screens.shared(), true, 'its own share counts too')
    call.screens.share(false)
    assert.equal(home.screens.shared(), false)
    assert.equal(call.screens.shared(), false)
  })

  it('where the browser keeps no locks, a tab that opens counts as shared until the tabs had time to answer', () => {
    const b = browser({ locks: false })
    const home = b.tab('home')
    assert.equal(home.screens.shared(), true, 'asking: a share may run that it has not heard of yet')
    b.wait(ANSWER_MS - 1)
    assert.equal(home.screens.shared(), true)
    b.wait(1)
    assert.equal(home.screens.shared(), false)
  })

  it('a tab that opens reads the locks at once: none held, the space shows without waiting for answers', () => {
    const b = browser()
    const call = b.tab('call')
    b.settled(call)
    const home = b.tab('home')
    assert.equal(home.screens.shared(), false, 'no tab holds a share lock: nothing to wait for')
    call.screens.share(true)
    assert.equal(home.screens.shared(), true, 'a share said later is still heard')
  })

  it('a tab that opens while another shares reads its lock at once, before any answer', () => {
    const b = browser({ queued: true })
    const call = b.tab('call')
    b.settled(call)
    call.screens.share(true)
    b.deliver()
    const late = b.tab('late')
    assert.equal(late.screens.shared(), true, 'its lock is held: shared from the first read')
    b.wait(ANSWER_MS)
    assert.equal(late.screens.shared(), true)
  })

  it('a tab that opens during a share asks, and hears it', () => {
    const b = browser()
    const call = b.tab('call')
    b.settled(call)
    call.screens.share(true)
    const late = b.tab('late')
    assert.equal(late.screens.shared(), true)
    b.wait(ANSWER_MS)
    assert.equal(late.screens.shared(), true, 'the sharing tab answered: it stays')
  })

  it('a tab that opens during a share keeps the space hidden while the answer is on its way (Codex P1 on #631)', () => {
    const b = browser({ queued: true, locks: false })
    const call = b.tab('call')
    b.settled(call)
    call.screens.share(true)
    b.deliver()
    const late = b.tab('late')
    assert.equal(late.screens.shared(), true, 'nothing heard yet: the first read keeps it hidden')
    b.deliver() // its question reaches the sharing tab, whose answer is posted
    assert.equal(late.screens.shared(), true, 'the answer is still on its way')
    b.deliver() // the answer arrives
    b.wait(ANSWER_MS)
    assert.equal(late.screens.shared(), true, 'the sharing tab answered: it stays')
  })

  it('a share said while the locks are read is kept: the read is older than the word (Codex P1 on #631)', () => {
    const b = browser({ lateReads: true })
    const call = b.tab('call')
    b.settled(call)
    b.read()
    const late = b.tab('late')
    b.settled(late) // its time to answer is up: the locks are read again, no share lock held yet
    call.screens.share(true)
    assert.equal(late.screens.shared(), true, 'heard at once')
    b.read() // both reads of the locks answer, from before the share
    assert.equal(late.screens.shared(), true, 'the reads are older than the word: the share stays')
    call.screens.share(false)
    assert.equal(late.screens.shared(), false, 'said stopped: the space may show')
  })

  it('a stop said while the locks are read stands: the read is older than the word (Codex P2 on #631)', () => {
    const b = browser({ lateReads: true })
    const home = b.tab('home')
    const call = b.tab('call')
    b.settled(home, call)
    b.read()
    call.screens.share(true)
    home.comesBack()
    b.wait(ANSWER_MS) // the locks are read while the call still holds its share lock
    call.screens.share(false)
    assert.equal(home.screens.shared(), false, 'heard at once')
    b.read()
    assert.equal(home.screens.shared(), false, 'the read is older than the stop: the space stays shown')
  })

  it('a tab that goes away while it shares says it stopped', () => {
    const b = browser()
    const home = b.tab('home')
    const call = b.tab('call')
    b.settled(home, call)
    call.screens.share(true)
    call.leaves()
    assert.equal(home.screens.shared(), false)
  })

  it('a sharing tab gone without a word is dropped once a tab back in sight gets no answer and its lock is gone', () => {
    const b = browser()
    const home = b.tab('home')
    const call = b.tab('call')
    b.settled(home, call)
    call.screens.share(true)
    call.crashes()
    assert.equal(home.screens.shared(), true, 'nothing said yet: it still counts')
    home.comesBack()
    b.wait(ANSWER_MS - 1)
    assert.equal(home.screens.shared(), true, 'still waiting for answers: the space never shows for a moment')
    b.wait(1)
    assert.equal(home.screens.shared(), false)
  })

  it('a sharing tab too busy to answer in time keeps the space hidden while it holds its lock (Codex P1 on #631)', () => {
    const b = browser()
    const home = b.tab('home')
    const call = b.tab('call')
    b.settled(home, call)
    call.screens.share(true)
    call.busy()
    home.comesBack()
    b.wait(ANSWER_MS)
    assert.equal(home.screens.shared(), true, 'silent, not gone: its screen is still captured')
    call.free()
    b.wait(ANSWER_MS)
    assert.equal(home.screens.shared(), true, 'its late answer keeps it')
    call.screens.share(false)
    assert.equal(home.screens.shared(), false, 'said stopped: the space may show')
  })

  it('a tab that opens while the sharing tab is too busy to answer keeps the space hidden, from its lock (Codex P1 on #631)', () => {
    const b = browser()
    const call = b.tab('call')
    b.settled(call)
    call.screens.share(true)
    call.busy()
    const late = b.tab('late')
    assert.equal(late.screens.shared(), true, 'never heard of, but its lock is held: it shares')
    b.wait(ANSWER_MS)
    assert.equal(late.screens.shared(), true, 'still held after the time to answer')
    call.free()
    assert.equal(late.screens.shared(), true, 'its late answer agrees')
    call.screens.share(false)
    assert.equal(late.screens.shared(), false, 'said stopped: the space may show')
  })

  it('where the browser can’t tell a silent tab is gone, the share it said is kept', () => {
    const b = browser({ locks: false })
    const home = b.tab('home')
    const call = b.tab('call')
    b.settled(home, call)
    call.screens.share(true)
    call.crashes()
    home.comesBack()
    b.wait(ANSWER_MS)
    assert.equal(home.screens.shared(), true, 'the privacy guard stays: a reload asks afresh')
    const reloaded = b.tab('home-again')
    b.settled(reloaded)
    assert.equal(reloaded.screens.shared(), false, 'nobody answers a fresh tab: no share is heard of')
  })

  it('a tab back in sight keeps a share that answers', () => {
    const b = browser()
    const home = b.tab('home')
    const call = b.tab('call')
    b.settled(home, call)
    call.screens.share(true)
    home.comesBack()
    b.wait(ANSWER_MS)
    assert.equal(home.screens.shared(), true)
  })

  it('a sharing tab back from the back-forward cache says it shares again', () => {
    const b = browser()
    const home = b.tab('home')
    const call = b.tab('call')
    b.settled(home, call)
    call.screens.share(true)
    call.leaves()
    assert.equal(home.screens.shared(), false)
    call.comesBack()
    assert.equal(home.screens.shared(), true)
  })

  it('tells its listeners when what it reads changes, and only then', () => {
    const b = browser({ locks: false })
    const home = b.tab('home')
    const call = b.tab('call')
    let told = 0
    home.screens.subscribe(() => told++)
    b.settled(home, call)
    assert.equal(told, 1, 'the first answers are in: the space may show')
    call.screens.share(true)
    call.screens.share(true)
    assert.equal(told, 2)
    call.screens.share(false)
    assert.equal(told, 3)
  })

  it('without a channel, only this tab’s own share is known', () => {
    const b = browser()
    const alone = b.tab('alone', false)
    const call = b.tab('call')
    b.settled(call)
    call.screens.share(true)
    assert.equal(alone.screens.shared(), false, 'nothing to ask: nothing waits')
    alone.screens.share(true)
    assert.equal(alone.screens.shared(), true)
  })
})
