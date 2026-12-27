/** Real drafts and real changes, made on 22 December 2026 with gpt-image-2.6-flare. Boxes were found by gpt-6.2-sol. */
import A from '../real/A.jpg'
import B from '../real/B.jpg'
import C from '../real/C.jpg'
import ALook from '../real/A-look.jpg'
import BLook from '../real/B-look.jpg'
import CLook from '../real/C-look.jpg'
import ALamp from '../real/A-lamp.jpg'
import AMug from '../real/A-mug.jpg'
import AWindow from '../real/A-window.jpg'
import CWindow from '../real/C-window.jpg'
import CChair from '../real/C-chair.jpg'
import CPlant from '../real/C-plant.jpg'

export type Draft = 'A' | 'C'
export type Part = { id: string; name: string; box: [number, number, number, number]; change: string; said: string; after: string }
export const drafts = {
  A: { src: A, look: ALook, label: 'A tidy desk by a window at sunset, with a lamp and a closed laptop' },
  B: { src: B, look: BLook, label: 'A beach with a deck chair and a parasol' },
  C: { src: C, look: CLook, label: 'An armchair with a blanket beside a tall window and a plant' },
}
export const parts: Record<Draft, Part[]> = {
  A: [
    { id: 'lamp', name: 'the lamp', box: [0.198, 0.35, 0.347, 0.711], change: 'Take it out', said: 'I took out the lamp', after: ALamp },
    { id: 'window', name: 'the window', box: [0.686, 0, 1, 0.61], change: 'Make it night', said: 'It’s night in the window now', after: AWindow },
    { id: 'mug', name: 'the mug', box: [0.715, 0.619, 0.82, 0.757], change: 'Terracotta', said: 'The mug is terracotta now', after: AMug },
  ],
  C: [
    { id: 'window', name: 'the window', box: [0.698, 0, 0.966, 0.766], change: 'Evening light', said: 'It’s evening in the window now', after: CWindow },
    { id: 'chair', name: 'the armchair', box: [0.215, 0.433, 0.598, 0.884], change: 'Sage green', said: 'The armchair is sage green now', after: CChair },
    { id: 'plant', name: 'the plant', box: [0.014, 0.229, 0.245, 0.84], change: 'Take it out', said: 'I took out the plant', after: CPlant },
  ],
}

export function Taps({ draft, picked, onPick }: { draft: Draft; picked: string | null; onPick: (id: string) => void }) {
  // Larger parts first, so a small one in front of a large one can still be tapped.
  const area = ({ box: [x0, y0, x1, y1] }: Part): number => (x1 - x0) * (y1 - y0)
  return (
    <>
      {[...parts[draft]].sort((a, b) => area(b) - area(a)).map(({ id, name, box: [x0, y0, x1, y1] }) => (
        <button key={id} className="part" aria-label={`Point at ${name}`} aria-pressed={picked === id} onClick={() => onPick(id)}
          style={{ left: `${x0 * 100}%`, top: `${y0 * 100}%`, width: `${(x1 - x0) * 100}%`, height: `${(y1 - y0) * 100}%` }} />
      ))}
    </>
  )
}
