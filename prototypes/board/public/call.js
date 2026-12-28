// The call: microphone and a view of the board go out, Sophia's voice and her requests come in.
import { ask } from '/ui.js'

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
let peer = null
let line = null // open while a call is on
let call = ''
let timers = []
export const talking = () => Boolean(line)
export const calling = () => Boolean(peer)

export async function start(on, eye) {
  on.state('connecting')
  try {
    const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
    const p = (peer = new RTCPeerConnection())
    p.ontrack = (e) => { document.getElementById('sound').srcObject = e.streams[0] }
    mic.getTracks().forEach((t) => p.addTrack(t, mic))
    const [view] = eye.captureStream(4).getVideoTracks()
    view.contentHint = 'detail' // sharp rather than smooth
    p.addTransceiver(view, { direction: 'sendonly' })
    const ch = p.createDataChannel('oai-events')
    ch.onmessage = (m) => hear(JSON.parse(m.data), on)
    ch.onopen = () => { line = ch; on.state('listening') }
    p.onconnectionstatechange = () => { if (['failed', 'closed'].includes(p.connectionState)) hangUp(on) }
    await p.setLocalDescription(await p.createOffer())
    if (p.iceGatheringState !== 'complete') await Promise.race([new Promise((r) => p.addEventListener('icegatheringstatechange', () => p.iceGatheringState === 'complete' && r())), wait(3000)])
    const r = await ask('voice', { sdp: p.localDescription.sdp })
    call = r.call
    await p.setRemoteDescription({ type: 'answer', sdp: r.sdp })
    // When nobody can say any more what the call costs, it ends.
    let unanswered = 0
    timers.push(setInterval(async () => {
      const a = await ask('allowed', { call }).catch(() => null)
      if (peer !== p) return
      unanswered = a ? 0 : unanswered + 1
      if (a?.ok || (!a && unanswered < 2)) return
      on.note(a?.known ? 'The spending limit was reached' : 'The local server does not answer, so the call ends')
      end(on)
    }, 5000))
  } catch (e) {
    const why = `The call did not start. ${e.name === 'NotAllowedError' ? 'The microphone is not allowed for this page.' : e.message}`
    if (peer) hangUp(on, why)
    else on.ended(why)
  }
}
function hear(e, on) {
  if (e.type === 'session.started') on.joined()
  else if (e.type === 'session.input_transcript.delta') on.words('Person', e)
  else if (e.type === 'session.output_transcript.delta') on.words('Sophia', e)
  else if (e.type === 'session.delegation.created') on.task(e.delegation.id)
  else if (e.type === 'session.closed') hangUp(on)
  else if (e.type === 'error') on.note(`The voice reported: ${e.error?.message ?? 'an error'}`)
}
/** Lets Sophia know something, quietly or to be said. */
export function tell(content, id = null, aloud = false) {
  if (line?.readyState === 'open') line.send(JSON.stringify({ type: aloud ? 'session.commentary.append' : 'session.thinking.append', content: content.slice(0, 1600), delegation_id: id }))
}
/** Changes how she goes on with what she is saying. */
export function steer(content) { if (line?.readyState === 'open') line.send(JSON.stringify({ type: 'session.instructions.append', content: content.slice(0, 1600), delegation_id: null })) }
export function end(on) {
  if (line?.readyState === 'open') line.send(JSON.stringify({ type: 'session.close' }))
  const mine = peer // someone may have joined again by then
  setTimeout(() => { if (peer === mine) hangUp(on) }, 1200)
}
function hangUp(on, why) {
  if (!peer) return
  const p = peer
  const talked = line
  peer = line = null
  timers.forEach(clearInterval)
  timers = []
  p.getSenders().forEach((s) => s.track?.stop())
  p.close()
  ask('ended', { call }).catch(() => {})
  on.ended(why ?? (talked ? '' : 'The call could not connect. Check the microphone and the network, then try again.'))
}
addEventListener('pagehide', () => { if (peer) navigator.sendBeacon('/api/ended', JSON.stringify({ call })) })
