// The mark of something done: a circle that closes and a tick that draws itself (surface.css, `.vs-tick`), in the ink of
// the words beside it. Drawn once as it appears; under reduced motion it is simply there. It says nothing of its own:
// the words beside it do.
export function Tick() {
  return (
    <svg className="vs-tick" viewBox="0 0 16 16" width="14" height="14" aria-hidden focusable="false">
      <circle cx="8" cy="8" r="6.6" pathLength={1} />
      <path d="M5 8.4l2.1 2.1 4-4.4" pathLength={1} />
    </svg>
  )
}
