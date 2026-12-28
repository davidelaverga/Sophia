// The call: microphone and the view of the board go out, Sophia's voice and her requests come in.
import { post } from './board.js'
import { eye, look } from './eye.js'

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
let peer = null
let line = null // the open data channel while a call is on
let timers = []
let lastWord = -1e9
export const talking = () => Boolean(line)
export const calling = () => Boolean(peer)

/** `on` takes: words(who, event), task(id), note(text), state(text), ended(). */
export async function start(on) {
  const say = (text) => on.state(text)
  say('Connecting')
  try {
    const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
    peer = new RTCPeerConnection()
    peer.ontrack = (e) => { document.getElementById('sound').srcObject = e.streams[0] }
    mic.getTracks().forEach((t) => peer.addTrack(t, mic))
    look()
    const [view] = eye.captureStream(4).getVideoTracks()
    view.contentHint = 'detail' // sharp rather than smooth
    peer.addTransceiver(view, { direction: 'sendonly' })
    timers.push(setInterval(look, 250))
    const ch = peer.createDataChannel('oai-events')
    ch.onmessage = (m) => hear(JSON.parse(m.data), on)
    ch.onopen = () => { line = ch; say('Listening. Ask for a picture.') }
    peer.onconnectionstatechange = () => { if (['failed', 'closed'].includes(peer?.connectionState)) hangUp(on) }
    await peer.setLocalDescription(await peer.createOffer())
    if (peer.iceGatheringState !== 'complete') await Promise.race([new Promise((r) => peer.addEventListener('icegatheringstatechange', () => peer.iceGatheringState === 'complete' && r())), wait(3000)])
    const { sdp } = await post('/api/voice', { sdp: peer.localDescription.sdp })
    await peer.setRemoteDescription({ type: 'answer', sdp })
    on.note(/m=video [1-9]/.test(sdp) ? 'Sophia can see the board' : 'The voice did not accept the view of the board')
    timers.push(setInterval(async () => { if (!(await post('/api/allowed', {})).ok) { on.note('The spending limit was reached'); end(on) } }, 5000))
    timers.push(setInterval(() => sent(on), 15000))
  } catch (e) {
    on.note(`The call did not start: ${e.message}`)
    hangUp(on, `The call did not start. ${e.message}`)
  }
}
/** Notes now and then that the view really goes out, and how sharp. */
async function sent(on) {
  for (const s of (await peer?.getStats())?.values() ?? []) if (s.type === 'outbound-rtp' && s.kind === 'video') on.note('View sent', { frames: s.framesEncoded, width: s.frameWidth, bytes: s.bytesSent })
}
function hear(e, on) {
  if (e.type === 'session.started') on.note('The call started')
  else if (e.type === 'session.input_transcript.delta') { lastWord = performance.now(); on.words('Person', e) }
  else if (e.type === 'session.output_transcript.delta') { lastWord = performance.now(); on.words('Sophia', e) }
  else if (e.type === 'session.delegation.created') on.task(e.delegation.id)
  else if (e.type === 'session.closed') hangUp(on)
  else if (e.type === 'error') on.note(`The voice reported: ${e.error?.message ?? 'an error'}`)
}
/** Lets Sophia know something. Aloud waits for a pause, at most ten seconds. */
export async function tell(content, id = null, aloud = false) {
  for (let i = 0; aloud && i < 100 && performance.now() - lastWord < 1300; i++) await wait(100)
  if (line?.readyState === 'open') line.send(JSON.stringify({ type: aloud ? 'session.commentary.append' : 'session.thinking.append', content: content.slice(0, 1600), delegation_id: id }))
}
export function end(on) {
  if (line?.readyState === 'open') line.send(JSON.stringify({ type: 'session.close' }))
  setTimeout(() => hangUp(on), 1500)
}
function hangUp(on, why) {
  if (!peer) return why && on.ended(why) // already ended: nothing to save twice
  const p = peer
  const talked = line
  peer = null
  line = null
  timers.forEach(clearInterval)
  timers = []
  p.getSenders().forEach((s) => s.track?.stop())
  p.close()
  on.ended(why ?? (talked ? 'The call has ended.' : 'The call could not connect. Check the microphone and the network, then try again.'))
}
addEventListener('pagehide', () => { if (peer) navigator.sendBeacon('/api/ended', new Blob(['{}'], { type: 'application/json' })) })
