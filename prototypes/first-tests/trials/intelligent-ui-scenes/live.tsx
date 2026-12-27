/** One session with pictures, as a replay. The pictures, changes and times are real; the spoken words are scripted. */
import { useEffect, useState } from 'react'
import { drafts, parts, Taps, type Draft } from './pictures'

type Behind = { talk: string; notice: string; draw: string; show: string }
type Beat = { took: string; name: string; you: string; her: string; doing: string | null; behind: Behind }

const beats: Beat[] = [
  { took: '7 s to a first look', name: 'Ask', you: 'This page needs a picture. Something calm.', her: 'Three drafts are coming. Is it about a holiday, or about rest?', doing: 'Drawing three drafts',
    behind: { talk: 'She answers at once and asks the one thing that would change the drawing.', notice: 'Working out what you asked for takes about 3.5 s here. That is the part to speed up.', draw: 'Flare starts three separate jobs.', show: 'Three places appear before any picture exists, then a rough first look.' } },
  { took: '2 s to drop one', name: 'Correct', you: 'Rest. And please, no beach.', her: 'Then the beach goes. The other two fit.', doing: 'Drawing two drafts',
    behind: { talk: 'You both keep talking. She doesn’t wait for the drawings.', notice: 'A small check hears a correction in 0.2 s. It caught 19 of 20 and invented none in 20.', draw: 'The beach is dropped. The others keep going.', show: 'It fades out where it was, so nothing jumps.' } },
  { took: '10 s until all are done', name: 'Choose', you: 'Let me see them.', her: 'Both are ready. Tap the one you want on the page.', doing: null,
    behind: { talk: 'She tells you they’re ready only when nobody is speaking.', notice: 'Nothing to correct.', draw: 'Each picture took 4 to 7 s. One in the tests took 23 s.', show: 'The two finished drafts, side by side.' } },
  { took: '4.5 s to find the parts', name: 'Point', you: 'This part. I’d change this.', her: 'Show me where, and tell me how.', doing: null,
    behind: { talk: 'She hears “this” and knows the part you pointed at.', notice: 'If nothing is selected, she asks instead of guessing.', draw: 'Waiting for you.', show: 'Parts a model found in the picture by itself, with a change it could make.' } },
  { took: '7 s to change it', name: 'Check', you: 'How does it look now?', her: '', doing: null,
    behind: { talk: 'She says what changed in one line.', notice: 'Code takes over only your area, so everything else is the same to the pixel.', draw: 'Flare redraws from words alone. OpenAI’s own area setting left black boxes in 11 of 16 tries.', show: 'Before and after, on the same spot. Drag to compare.' } },
  { took: '1.5 s to save', name: 'Leave', you: 'Keep it. I have to go.', her: 'Saved as B3. I’ll make the phone size and leave it on your Home.', doing: 'Making the phone size',
    behind: { talk: 'The call ends.', notice: 'She only says “saved” once it is saved.', draw: 'The phone size would carry on without you. This step wasn’t tested.', show: 'What was decided, and what is still to come.' } },
]

export function LiveSession({ Orb }: { Orb: (p: { size: number; live?: boolean }) => React.ReactElement }) {
  const [n, setN] = useState(0)
  const [form, setForm] = useState(0)
  const [draft, setDraft] = useState<Draft>('C')
  const [picked, setPicked] = useState<string | null>(null)
  const [changed, setChanged] = useState(false)
  const [cut, setCut] = useState(50)
  const beat = beats[n]!
  const part = parts[draft].find((p) => p.id === picked) ?? null
  const picture = drafts[draft]
  useEffect(() => {
    if (n !== 0) return
    setForm(0)
    const t = setTimeout(() => setForm(1), 1400)
    return () => clearTimeout(t)
  }, [n])
  const change = (id: string): void => {
    const [x0, , x1] = parts[draft].find((p) => p.id === id)!.box
    setPicked(id)
    setChanged(true)
    setCut(Math.round(((x0 + x1) / 2) * 100))
  }
  const go = (to: number): void => {
    if (to <= 2) setPicked(null)
    if (to <= 3) setChanged(false)
    if (to >= 4 && !changed) change(picked ?? parts[draft][0]!.id)
    setN(to)
  }
  const choose = (d: Draft): void => { setDraft(d); setPicked(null); setChanged(false); setN(3) }
  const her = n === 4 && part ? `${part.said}. The rest of the picture is the same.` : n === 3 && part ? `Just ${part.name}. How should it change?` : beat.her
  const you = n === 3 && part ? `This part, ${part.name}.` : beat.you

  return (
    <section className="live" aria-label="A voice session with pictures">
      <ol className="beats">
        {beats.map((b, i) => <li key={b.name}><button aria-current={i === n ? 'step' : undefined} onClick={() => go(i)}>{b.name}<small>{b.took}</small></button></li>)}
      </ol>
      <div className="frame live-frame">
        {beat.doing && <p className="doing"><i aria-hidden="true" />{beat.doing}</p>}
        <div className="page-on">
          {n <= 2 ? (
            <div className="drafts" data-n={n}>
              {(['A', 'B', 'C'] as const).map((d) => {
                const gone = d === 'B' && n >= 1
                const first = n < 2
                const empty = n === 0 && form === 0
                return (
                  <button key={d} className="draft" aria-label={`Draft ${d}`} data-gone={gone || undefined} disabled={n !== 2 || gone} onClick={() => { if (d !== 'B') choose(d) }}>
                    <span className="pic">{!empty && <img className="picture" src={first ? drafts[d].look : drafts[d].src} alt={drafts[d].label} />}</span>
                    <span className="cap"><b>{d}</b>{gone ? 'Dropped' : n === 2 ? 'Put this on the page' : empty ? 'Starting' : 'First look'}</span>
                  </button>
                )
              })}
            </div>
          ) : (
            <div className="sent">
              <div className="sent-pic">
                {n === 4 && part ? (
                  <div className="compare">
                    <img className="picture" src={part.after} alt={`After: ${picture.label}`} />
                    <div className="before" style={{ clipPath: `inset(0 ${100 - cut}% 0 0)` }}><img className="picture" src={picture.src} alt="Before" /></div>
                    <span className="line" style={{ left: `${cut}%` }} />
                    <span className="tag l">Before</span><span className="tag r">After</span>
                    <input type="range" min={0} max={100} value={cut} aria-label="Compare before and after" onChange={(e) => setCut(+e.target.value)} />
                  </div>
                ) : (
                  <>
                    <img className="picture" src={n === 5 && part ? part.after : picture.src} alt={picture.label} />
                    {n === 3 && <Taps draft={draft} picked={picked} onPick={setPicked} />}
                  </>
                )}
              </div>
              <div className="sent-words">
                {n === 5 ? (
                  <>
                    <h3>What we did</h3>
                    <ul className="done">
                      <li data-ok><b>Picture added</b><span>Draft {draft}, about rest. {part?.said}.</span></li>
                      <li data-ok><b>Saved as B3</b><span>B2 is still there. So are the drafts.</span></li>
                      <li><b>Phone size</b><span>Still being made. You’ll find it on Home.</span></li>
                      <li><b>For you</b><span>Show B3 to Noor, or keep it to yourself?</span></li>
                    </ul>
                  </>
                ) : (
                  <>
                    <b className="d-brand">Finch</b>
                    <h3>Your request is with Noor</h3>
                    <p>11 to 15 January. You’ll hear back by tomorrow.</p>
                    {n === 3 && (
                      <div className="choices">
                        <span>{part ? `Change ${part.name}` : 'Tap a part of the picture'}</span>
                        {part && <div><button onClick={() => { change(part.id); setN(4) }}>{part.change}</button></div>}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
      <div className="bar live-bar" aria-live="polite">
        <p className="heard">You: “{you}”</p>
        <Orb size={56} live={n !== 5} />
        <p className="spoken">{her}</p>
        <div className="press">
          {n > 0 && <button onClick={() => go(n - 1)}>Back</button>}
          <button className="solid" onClick={() => go(n === beats.length - 1 ? 0 : n + 1)}>{n === beats.length - 1 ? 'From the start' : `Next: ${beats[n + 1]!.name.toLowerCase()}`}</button>
        </div>
      </div>
      <dl className="behind">
        <div><dt>Talking</dt><dd>{beat.behind.talk}</dd></div>
        <div><dt>Noticing</dt><dd>{beat.behind.notice}</dd></div>
        <div><dt>Drawing</dt><dd>{beat.behind.draw}</dd></div>
        <div><dt>Showing</dt><dd>{beat.behind.show}</dd></div>
      </dl>
    </section>
  )
}
