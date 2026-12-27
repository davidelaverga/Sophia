// What Sophia sees: the board drawn on one canvas, a few times a second. Only the board, never the rest of the screen.
import { board, canvas } from './board.js'

export const boardEye = canvas(1280, 720)
const g = boardEye.getContext('2d')
const font = (size, weight = 600) => `${weight} ${size}px system-ui, sans-serif`

function tag(text, x, y, size, back) {
  g.font = font(size)
  const w = g.measureText(text).width + size
  g.fillStyle = back
  g.fillRect(x, y, w, size * 1.5)
  g.fillStyle = '#fff'
  g.textBaseline = 'middle'
  g.fillText(text, x + size / 2, y + size * 0.78)
}
function outline(b, x, y, w, h, colour, dash = []) {
  g.strokeStyle = colour
  g.lineWidth = 5
  g.setLineDash(dash)
  g.strokeRect(x + b.x0 * w, y + b.y0 * h, (b.x1 - b.x0) * w, (b.y1 - b.y0) * h)
  g.setLineDash([])
}
function one(p, x, y, w, large) {
  const h = (w * 2) / 3
  g.fillStyle = '#e4deef'
  g.fillRect(x, y, w, h)
  if (p.status === 'being drawn' || p.status === 'failed') {
    g.fillStyle = '#575168'
    g.font = font(large ? 32 : 18)
    g.textBaseline = 'middle'
    g.fillText(p.status === 'failed' ? 'Did not work' : 'Being drawn', x + 20, y + h / 2)
  } else g.drawImage(p.now, x, y, w, h)
  for (const j of p.jobs) {
    outline(j, x, y, w, h, '#1d1b22', [16, 10])
    if (large) tag(`changing: ${j.part}`, x + j.x0 * w, y + j.y0 * h, 20, '#1d1b22')
  }
  tag(p.status === 'first look' ? `${p.letter}, first look` : p.letter, x, y + h - (large ? 48 : 36), large ? 32 : 24, '#5546b8')
}
export function drawEye() {
  g.fillStyle = '#f3f0f9'
  g.fillRect(0, 0, 1280, 720)
  const all = [...board.pictures.values()]
  const p = board.pictures.get(board.large)
  if (p) {
    one(p, 0, 0, 1080, true)
    for (const q of board.selected) outline(q, 0, 0, 1080, 720, '#5546b8')
    if (board.pointer) {
      g.strokeStyle = '#ff7a00'
      g.lineWidth = 7
      g.beginPath()
      g.arc(board.pointer.x * 1080, board.pointer.y * 720, 22, 0, 7)
      g.stroke()
    }
    all.filter((q) => q !== p).slice(-5).forEach((q, i) => one(q, 1090, i * 140, 190, false))
  } else if (all.length) {
    const across = all.length < 3 ? all.length : all.length < 7 ? Math.min(3, all.length) : 4
    const w = (1280 - 10 * (across - 1)) / across
    all.forEach((q, i) => one(q, (i % across) * (w + 10), Math.floor(i / across) * ((w * 2) / 3 + 10), w, false))
  } else {
    g.fillStyle = '#575168'
    g.font = font(36)
    g.textBaseline = 'middle'
    g.fillText('The board is empty', 480, 360)
  }
}
