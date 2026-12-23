// The call: microphone and the view of the page go out, Sophia's voice and her requests come in.
export async function post<T = any>(path: string, body: unknown): Promise<T> {
  const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const j = await r.json().catch(() => ({ error: 'No answer from the local server.' }))
  if (!r.ok) throw new Error(j.error)
  return j
}
type On = { words(who: 'Person' | 'Sophia', e: { delta: string; start_ms: number; end_ms: number }): void; task(id: string): void; note(what: string, extra?: object): void; state(text: string): void; ended(why: string): void; joined(): void }

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
let peer: RTCPeerConnection | null = null
let line: RTCDataChannel | null = null // open while a call is on
let timers: ReturnType<typeof setInterval>[] = []
export const talking = () => Boolean(line)
export const calling = () => Boolean(peer)

export async function start(on: On, eye: HTMLCanvasElement) {
  on.state('Connecting')
  try {
    const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
    const p = (peer = new RTCPeerConnection())
    p.ontrack = (e) => { (document.getElementById('sound') as HTMLAudioElement).srcObject = e.streams[0]! }
    mic.getTracks().forEach((t) => p.addTrack(t, mic))
    const [view] = eye.captureStream(4).getVideoTracks()
    view!.contentHint = 'detail' // sharp rather than smooth
    p.addTransceiver(view!, { direction: 'sendonly' })
    const ch = p.createDataChannel('oai-events')
    ch.onmessage = (m) => hear(JSON.parse(m.data), on)
    ch.onopen = () => { line = ch; on.state('Listening') }
    p.onconnectionstatechange = () => { if (['failed', 'closed'].includes(p.connectionState)) hangUp(on) }
    await p.setLocalDescription(await p.createOffer())
    if (p.iceGatheringState !== 'complete') await Promise.race([new Promise<void>((r) => p.addEventListener('icegatheringstatechange', () => p.iceGatheringState === 'complete' && r())), wait(3000)])
    const { sdp } = await post('/api/voice', { sdp: p.localDescription!.sdp })
    await p.setRemoteDescription({ type: 'answer', sdp })
    on.note(/m=video [1-9]/.test(sdp) ? 'Sophia can see the page' : 'The voice did not accept the view of the page')
    timers.push(setInterval(async () => { if (!(await post('/api/allowed', {})).ok) { on.note('The spending limit was reached'); end(on) } }, 5000))
  } catch (e) {
    on.note(`The call did not start: ${(e as Error).message}`)
    if (peer) hangUp(on, `The call did not start. ${(e as Error).message}`)
    else on.ended(`The call did not start. ${(e as Error).message}`)
  }
}
function hear(e: any, on: On) {
  if (e.type === 'session.started') { on.note('The call started'); on.joined() }
  else if (e.type === 'session.input_transcript.delta') on.words('Person', e)
  else if (e.type === 'session.output_transcript.delta') on.words('Sophia', e)
  else if (e.type === 'session.delegation.created') on.task(e.delegation.id)
  else if (e.type === 'session.closed') hangUp(on)
  else if (e.type === 'error') on.note(`The voice reported: ${e.error?.message ?? 'an error'}`)
}
/** Steers her while she is speaking: the only kind of message that can break into a sentence. */
export function steer(content: string) {
  if (line?.readyState === 'open') line.send(JSON.stringify({ type: 'session.instructions.append', content: content.slice(0, 1600), delegation_id: null }))
}
/** Lets Sophia know something, quietly or to be said. */
export function tell(content: string, id: string | null = null, aloud = false) {
  if (line?.readyState === 'open') line.send(JSON.stringify({ type: aloud ? 'session.commentary.append' : 'session.thinking.append', content: content.slice(0, 1600), delegation_id: id }))
}
export function end(on: On) {
  if (line?.readyState === 'open') line.send(JSON.stringify({ type: 'session.close' }))
  setTimeout(() => hangUp(on), 1500)
}
function hangUp(on: On, why?: string) {
  if (!peer) return // already ended: nothing to save twice
  const p = peer
  const talked = line
  peer = line = null
  timers.forEach(clearInterval)
  timers = []
  p.getSenders().forEach((s) => s.track?.stop())
  p.close()
  on.ended(why ?? (talked ? 'The call has ended.' : 'The call could not connect. Check the microphone and the network, then try again.'))
}
addEventListener('pagehide', () => { if (peer) navigator.sendBeacon('/api/ended', new Blob(['{}'], { type: 'application/json' })) })
