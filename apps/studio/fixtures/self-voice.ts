// A line of the simulated evening as it is said (self-lines.ts): its sound where that is on, and either way when each of its words comes, and
// how loud it is just then.
import { LINES, type Line, type LineId } from './self-lines.ts'

const FILES = import.meta.glob<string>('./voices/*.mp3', { eager: true, query: '?url', import: 'default' })
interface Playing {
  line: Line
  audio: HTMLAudioElement
  now: () => number
  end: (whole: boolean) => void
}
let playing: Playing | null = null
let sound = true
export const hasSound = (): boolean => sound
export function setSound(on: boolean): void {
  sound = on
  if (playing) playing.audio.volume = on ? 1 : 0
}

const RATE = 30
const level = (loud: string, at: number) => (Math.max(65, loud.charCodeAt(at) || 65) - 65) / 25
/** How loud whoever speaks is now: 0 with nobody speaking. */
export function loudness(): number {
  if (!playing) return 0
  const [{ loud }, at] = [playing.line, playing.now() * RATE]
  const before = Math.floor(at)
  return level(loud, before) + (level(loud, before + 1) - level(loud, before)) * (at - before)
}

/** By its own sound where it is heard, and by the clock where the page may not play any. */
function clockOf(audio: HTMLAudioElement, starts: number): () => number {
  const from = performance.now() - starts * 1000
  audio.currentTime = starts
  let heard = false
  audio.addEventListener('playing', () => (heard = true))
  audio.play().catch(() => (heard = false))
  return () => (heard && audio.currentTime > starts ? audio.currentTime : (performance.now() - from) / 1000)
}

export const hush = (): void => playing?.end(false)
/** Says it, or goes on with it from that word, telling each as it comes; resolves to whether it was said to its end. */
export function sayLine(id: LineId, onWord: (nth: number) => void, first = 0): Promise<boolean> {
  hush()
  const line: Line = LINES[id]
  const audio = new Audio(FILES[`./voices/${id}.mp3`])
  audio.volume = sound ? 1 : 0
  const now = clockOf(audio, line.at[first] ?? 0)
  return new Promise((done) => {
    let next = first
    const words = (until: number) => {
      while (next < line.at.length && (line.at[next] ?? 0) <= until) onWord(next++)
    }
    const tick = setInterval(() => {
      words(now() + 0.03)
      if (now() < line.dur - 0.05 && !audio.ended) return
      words(Infinity)
      mine.end(true)
    }, 24)
    const mine: Playing = {
      line,
      audio,
      now,
      end: (whole) => {
        clearInterval(tick)
        audio.pause()
        if (playing === mine) playing = null
        done(whole)
      },
    }
    playing = mine
  })
}
