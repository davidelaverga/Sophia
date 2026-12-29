import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Drawing, thingsOf, tidy } from './live-drawing.ts'

const PAGE = `root = Col([intro,flight,end])
intro = Col([Title("Why it flies"),Text("The wind lifts it, and (nearly) nothing else.")])
flight = Col([Title("Try it"),Text("Change the wind."),control,scene,Text("More wind, more lift.")])
$wind = "some"
control = SegmentedControl($wind,[{label:"None",value:"none"},{label:"Some",value:"some"}])
high = $wind == "some" ? 90 : 210
sky = Rect(0,0,760,300,"#fee")
kite = G([Polygon("0,-40 30,0 0,40 -30,0","#e33"),SvgText("Kite",40,4)],"translate(400 " + high + ")")
wing = Path("M -20 0 L 20 0","#e33")
scene = Svg([sky,kite,G([wing],"translate(200 90)")],"0 0 760 300","A kite")
// SAY {"part":"flight","say":"There it flies."}
end = Col([Title("And the string?")])
`
/** Everything the page has once so much of it was written, a few letters at a time. */
function upTo(text: string, is = new Drawing()): { page: string; is: Drawing } {
  let page = ''
  for (let i = 0; i < text.length; i += 7) page += is.takes(text.slice(i, i + 7))
  return { page, is }
}
const until = (line: string) => PAGE.slice(0, PAGE.indexOf(line))

test('each shape is on the drawing as soon as it is written, and not only once all of it is', () => {
  assert.match(upTo(until('kite =')).page, /^scene = Svg\(\[sky\],"0 0 760 300"\)$/mu)
  const { page, is } = upTo(until('wing ='))
  assert.match(page, /^scene = Svg\(\[sky,kite\],"0 0 760 300"\)$/mu)
  assert.deepEqual(is.drawn, { has: ['sky', 'kite'], at: null, isWhole: false, isAwaited: false, before: 0 })
})

test('a part that waits for its drawing is known to, until the first of it is there', () => {
  assert.equal(upTo(until('$wind =')).is.drawn.isAwaited, true)
  assert.equal(upTo(until('kite =')).is.drawn.isAwaited, false)
  assert.equal(upTo(until('flight =')).is.drawn.isAwaited, false)
})

test('nothing that is there goes while the line that gathers it is written', () => {
  const { page } = upTo(`${until('scene =')}scene = Svg([sky,ki`)
  const last = page.split('\n').findLast((line) => line.startsWith('scene ='))
  assert.equal(last, 'scene = Svg([sky,kite],"0 0 760 300")')
})

test('what is being written is known by its name', () => {
  assert.equal(upTo(`${until('kite =')}kite = G([Polygon("0,-40`).is.drawn.at, 'kite')
})

test('a figure of many shapes is drawn one by one, where it lies where it will', () => {
  const boy =
    'root = Col([a])\na = Col([scene])\nboy = G([Ellipse(134,310,36,5,"#d9a"),Path("M126 280 L123 306","none","#975"),Circle(133,2'
  assert.match(
    upTo(boy).page,
    /^boy = G\(\[Ellipse\(134,310,36,5,"#d9a"\),Path\("M126 280 L123 306","none","#975"\)\]\)\nscene = Svg\(\[boy\]/mu,
  )
  // One that is moved as a whole would be in the corner until it is said where to.
  assert.doesNotMatch(
    upTo(`${until('kite =')}kite = G([Path("M0 43 C25 66 2 83 36 88","none"),Circle(9,60,4),Ci`).page,
    /kite/u,
  )
})

test('what is drawn round a point of its own, to be put somewhere by another, is not seen in the corner', () => {
  assert.doesNotMatch(upTo(until('scene =')).page, /Svg\(\[[^\]]*wing/u)
})

test('in the end the page is what was written, and nothing else', () => {
  const { page, is } = upTo(PAGE)
  assert.equal(is.drawn.isWhole, true)
  assert.equal(tidy(page + is.ends()).trim(), PAGE.trim())
  // Once all of it is gathered nothing is gathered any more, for another part neither.
  assert.equal(page.slice(page.indexOf('"A kite")')).includes('Svg('), false)
})

test('a drawing in one line is seen by what of it is whole', () => {
  const text =
    'root = Col([a])\na = Col([figure])\nfigure = Svg([Rect(0,0,760,320,"#eef"),Circle(9,9,4),SvgText("So, and"'
  const { page } = upTo(text)
  assert.match(page, /^figure = Svg\(\[Rect\(0,0,760,320,"#eef"\)\],"0 0 760 320"\)$/mu)
  assert.match(page, /Circle\(9,9,4\)\],"0 0 760 320"\)$/mu)
  assert.doesNotMatch(page, /So, and/u)
})

test('where its part is written after it, it is all there is of that part so far', () => {
  const { page, is } = upTo('root = Col([a,b])\na = Col([Title("One")])\nsun = Circle(300,90,40,"#fb5")\n')
  assert.match(page, /^soFar = Svg\(\[sun\],"0 0 760 340"\)\nb = Col\(\[soFar\]\)$/mu)
  const all = `${page}${is.takes('pic = Svg([sun],"0 0 760 300")\n')}${is.takes('b = Col([Title("Two"),pic])\n')}`
  assert.match(all, /^b = Col\(\[pic\]\)$/mu)
  assert.equal(
    tidy(all).trim(),
    'root = Col([a,b])\na = Col([Title("One")])\nsun = Circle(300,90,40,"#fb5")\npic = Svg([sun],"0 0 760 300")\nb = Col([Title("Two"),pic])',
  )
})

test('things of a list are told apart by their own brackets and signs', () => {
  assert.deepEqual(thingsOf('a,G([b,c],"x, (y"),d', 0), ['a', 'G([b,c],"x, (y")'])
  assert.deepEqual(thingsOf('a,b],"0 0 1 1")', 0), ['a', 'b'])
})
