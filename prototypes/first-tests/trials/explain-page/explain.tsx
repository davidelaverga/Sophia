// A check without a model: one hand-written answer where a generated picture and a drawing that moves share the same state,
// and where the voice (here: window.sophia) can move that state too.
import { ThemeProvider, library as base } from '@openuidev/intelligent-ui-library'
import { Renderer, defineComponent } from '@openuidev/react-lang'
import { useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { z } from 'zod/v4'
import eiffel from '../real/eiffel.jpg'
import './explain.css'

/** The slot: the answer names a picture in words, the page makes it and puts it here, with a drawing on top. */
const MadePicture = defineComponent({
  name: 'MadePicture',
  description: 'A picture Sophia makes from words, with a drawing over it. The drawing uses the picture’s own 300 by 200 grid.',
  props: z.object({ words: z.string(), drawing: z.any().optional() }),
  component: ({ props, renderNode }) => {
    const ready = !location.hash.includes('early')
    return (
      <figure className="made" data-ready={ready || undefined} aria-label={props.words}>
        {ready ? <img src={eiffel} alt={props.words} /> : <figcaption>Drawing: {props.words}</figcaption>}
        <div className="over">{ready && props.drawing ? renderNode(props.drawing) : null}</div>
      </figure>
    )
  },
})
const library = base.extend({ components: { add: [MadePicture] } })

export const program = `root = Col([title, lead, scene, dials, so])
$wind = 40
$look = "Wind"
title = Title("Why the tower spreads at its feet", "xl")
lead = Text("Wind pushes on the whole tower, and the feet have to hold all of it. Move the wind and watch the push grow.")
scene = MadePicture("The Eiffel Tower between cherry trees, soft painted style", over)
push = @Round(@Pow($wind / 40, 2), 1)
long = @Clamp(push * 7, 3, 112)
over = Svg([gusts, feet], "0 0 300 200", "Wind arrows against the tower, longer as the wind grows")
gusts = G(@Each([{y: 28, x: 160}, {y: 62, x: 156}, {y: 96, x: 150}], "g", G([Line(g.x - long, g.y, g.x - 4, g.y, "info", 3), Polygon((g.x - 6) + "," + (g.y - 4) + " " + g.x + "," + g.y + " " + (g.x - 6) + "," + (g.y + 4), "info")])))
feet = G([Ellipse(145, 128, 15, 8, null, "danger", 3), Ellipse(193, 128, 15, 8, null, "danger", 3)], null, $look == "Feet" ? 1 : 0)
dials = Grid([Slider($wind, 20, 160, 20, "Wind", " km/h"), SegmentedControl($look, ["Wind", "Feet"])], 2, 220, 4)
so = Card([Row([Title(push + " times", "xl"), Text("the push of a 40 km/h breeze. Twice the wind pushes four times as hard, which is why the base is so much wider than the top.", "sm")], 4, "center")], "soft")`

const colours = { intelligentInk: '#1d1b22', intelligentPurple: '#5546b8', intelligentRangeThumb: '#5546b8', intelligentInfo: '#1f5fd0', intelligentCanvas: '#ffffff' } as Record<string, string>

function App() {
  const [state, setState] = useState<Record<string, unknown>>({})
  const [start, setStart] = useState<Record<string, unknown>>()
  ;(window as never as Record<string, unknown>)['sophia'] = (move: Record<string, unknown>) => { const next = { ...state, ...move }; setState(next); setStart(next) }
  ;(window as never as Record<string, unknown>)['screen_state'] = state
  const view = useMemo(() => (
    <Renderer response={program} library={library} isStreaming={false} onStateUpdate={setState} initialState={start} onError={(e) => e.length && console.error(JSON.stringify(e))} />
  ), [start])
  return <main><ThemeProvider mode="light" lightTheme={colours}>{view}</ThemeProvider></main>
}
createRoot(document.getElementById('root')!).render(<App />)
