// Stand-in for the live voice: what the person says is typed in by the test; hers is a tone, with words.
;(() => {
  const V = (window.V = { sent: [], t0: 0, line: null, busy: Promise.resolve(), cut: 0, auto: true, peer: null })
  const ac = () => (V.ac ??= new AudioContext())
  const stream = (on) => {
    const d = ac().createMediaStreamDestination(),
      o = ac().createOscillator(),
      g = ac().createGain()
    g.gain.value = on ? 0.2 : 0
    o.connect(g).connect(d)
    o.start()
    return { s: d.stream, g }
  }
  navigator.mediaDevices.getUserMedia = async () => {
    if (V.noMic) throw new DOMException('x', V.noMic)
    V.mic = stream(false)
    return V.mic.s
  }
  const at = () => performance.now() - V.t0
  const emit = (e) => V.line?.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(e) }))
  const wait = (ms) => new Promise((r) => setTimeout(r, ms))
  class Line extends EventTarget {
    readyState = 'connecting'
    send(x) {
      const e = JSON.parse(x)
      V.sent.push(e)
      V.takes(e)
    }
  }
  class Peer extends EventTarget {
    iceGatheringState = 'complete'
    connectionState = 'new'
    senders = []
    localDescription = { sdp: 'v=0' }
    constructor() {
      super()
      V.peer = this
    }
    createDataChannel() {
      return (V.line = new Line())
    }
    addTrack(track) {
      this.senders.push({
        track,
        async replaceTrack(t) {
          this.track = t
        },
      })
    }
    getSenders() {
      return this.senders
    }
    async createOffer() {
      return {}
    }
    async setLocalDescription() {}
    close() {}
    async setRemoteDescription() {
      this.connectionState = 'connected'
      V.hers = stream(false)
      const e = new Event('track')
      e.streams = [V.hers.s]
      this.dispatchEvent(e)
      setTimeout(() => {
        V.line.readyState = 'open'
        V.t0 = performance.now()
        emit({ type: 'session.started' })
      }, 200)
    }
  }
  window.RTCPeerConnection = Peer
  V.says = (text) =>
    (V.busy = V.busy.then(async () => {
      const c = V.cut,
        ws = text.split(' '),
        from = at() + 250
      ws.forEach((w, i) =>
        emit({
          type: 'session.output_transcript.delta',
          delta: (i ? ' ' : '') + w,
          start_ms: from + i * 260,
          end_ms: from + i * 260 + 220,
        }),
      )
      await wait(250)
      V.hers.g.gain.value = 0.2
      const end = performance.now() + ws.length * 260
      while (performance.now() < end && V.cut === c) await wait(20)
      V.hers.g.gain.value = 0
      await wait(700)
    }))
  V.takes = (e) => {
    if (e.type === 'session.output_audio.fixture.play') {
      if (V.goesOnUp) return
      V.cut++
      setTimeout(() => emit({ type: 'session.output_audio.fixture.played' }), 300)
    }
    if (e.type === 'session.commentary.append' && V.auto) {
      const m = /namely: (“[^”]*”)/.exec(e.content)
      void V.says(
        m
          ? 'Here it is. One part is my own idea: ' + m[1] + ' Shall it stay?'
          : 'Told: ' + e.content.split('\n')[0].split(' ').slice(0, 9).join(' ') + '.',
      )
    }
  }
  V.hears = async (text, delegate) => {
    let i = 0
    for (const w of text.split(' ')) {
      emit({ type: 'session.input_transcript.delta', delta: (i++ ? ' ' : '') + w, start_ms: at(), end_ms: at() + 150 })
      await wait(90)
    }
    if (delegate) emit({ type: 'session.delegation.created', delegation: { id: 'd' + Math.round(at()) } })
  }
})()
