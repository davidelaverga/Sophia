import { readFileSync, writeFileSync } from 'node:fs'
const KIT = `The kit is on the page as the global S3 (three.js is S3.THREE). One unit is about the width of a shoulder. x goes right, y up, z towards the person.
S3.open(canvas, { size, cameras: { hero: { position:[x,y,z], target:[x,y,z], zoom:1 }, other: {...} }, each(dt, t) {} }) -> st. size is the height in units that is visible. st.add(part) puts a part on the stage and returns it. st.look('other') glides the camera. st.press(part, fn) makes a part pressable. st.where(part) -> {x,y} in the window. The person can turn and zoom with the pointer.
S3.floor({text,w,d,color,at}) a thick plate lying flat, 0.22 high, top at y 0.11, name on its front edge; .write(text) .paint(color)
S3.block({text,w,h,depth,color,at}) upright block with letters; .write .paint
S3.sign({text,w,letters,ink,at}) words that always face the person; .write(text, ink)
S3.screen({w,h,at,draw(c,w,h)}) standing screen painted with canvas 2D, 200 dots per unit; .redraw()
S3.gate({w,h,color,at}) two posts and a bar across the z direction, so things pass along x; .set(0 closed .. 1 open) .paint(color)
S3.orb({r,at}) Sophia, a glowing violet orb; .set(0..1) swells while she hears or speaks
S3.person({color,skin,hair,at,turn}) a clay person 1.9 high, standing on y=at[1]
S3.wave({bars,color,h,at}) bars of sound; .set(level 0..1, t)
S3.track({points,r,color,opacity}) a tube on which things travel; .at(u) -> [x,y,z]; .paint(color)
S3.packet({text,color,w,h}) a small travelling block; .ride(track,u 0..1) .show(on) .write(text) .paint(color)
S3.arc({from,to,lift,width,color,beads}) an arc; .set({width,color}) .move(dt,speed) lets its beads run
Every part has .group (a THREE.Group) for position, rotation, scale, visible. Colours by name: violet, lilac, cream, wood, green, amber, red, blue, ink, grey, white.
An example of the scale: with size 7 and a camera at [-5,6,14] looking at [0,0.7,0], a row of four floors from x -5 to x 6 fills a window of 1280 x 760 from edge to edge.`
const RULES = `You build one small 3D model that somebody operates to understand a subject, and the first learning round on it. Answer with only the body of an HTML page: a <style>, the markup and one <script>. No library, no network, no images: the kit below is loaded already.

THE MODEL
- Everything seen is computed from values by one pure function. The numbers, the 3D things and the words can never disagree, whatever the order of actions.
- window.model = { controls, state(), async do(name, value) }. controls: [{ name, kind:'value', min, max, step, unit, does } | { name, kind:'choice', options:[...], does } | { name, kind:'do', does }]. do() sets or presses it, moves the page to it and resolves when it has come to rest; a new call may interrupt an old one. state() returns a flat object of plain values and results, by names a person understands. The visible controls call the same do().
- There is always a way on: after every end the person can change something and run again.

THE STAGE
- The canvas fills the window. The 3D scene is the subject and stays large, in the middle: nothing important lies under a panel. Panels are few, light and at the edges. Leave the lowest 120 px and the right 340 px free of 3D subject matter by aiming the camera, and keep the whole chain in view in the first picture.
- The parts stand in the order in which things happen, left to right. What travels is seen travelling, at a pace the eye can follow. What was stopped looks different from what went through, not only in colour.
- The camera moves only for a reason, by at most one glide per step.

THE LEARNING ROUND, one card at the right edge, 300 px wide
1. A question about what will happen, with three answers to press. The model's controls are quiet until a guess, but “Just show me” is always there and skips the questions.
2. After the guess the model itself runs that case and the person watches. Then the card says what happened, starting from their guess: right, or why this particular idea was mistaken. The right answer is worked out by the model, never written down as fixed.
3. Then the controls are theirs, with one new case to solve: a goal that can be reached in more than one way, checked against the model after every run, with an honest “not yet, because …”.
- window.round = { question, answers:[...], stage(), answer(text), skip() } does the same as pressing.
- Words are short and everyday. No jargon without a picture of it.

THE LOOK
- Warm cream page #f6f5f0, ink #2b2836, violet #7c5cff for Sophia and the main action, amber for waiting, green for done, red only for what went wrong. Font: "Studio Sans". Cards white, 18 px round, a soft shadow, 16 px text, no borders, no uppercase, no gradients. At least 4.5:1 contrast. Must fit 1280 x 760 and larger without scrolling.`
const TASK = `The subject: how an agent works that uses a computer while you talk with it, and why the moment you say “stop” matters.
How it works, in this simplified model: The person speaks. Their sound streams without pause to Sophia. She does not wait for a finished plan: she sends small commands one after another, such as open the mail, write the text, attach the file, send it. The computer carries each one out as it arrives. Words need a moment to be heard and understood; commands that are carried out already cannot be caught by “stop”. In front of a step that cannot be undone, here “Send”, a permission gate can stand that stays closed until the person says yes; then the stop does not have to be fast.
The task she works on: send a message with a file to the team. Commands: Open mail, Write text, Attach file, Send. The computer screen shows what each one really does.
Controls: “Say stop at” (seconds after the start, 0.5 to 6, step 0.1), “Time to be heard” (seconds, 0.1 to 1.5, step 0.1, start 0.6), “Before sending” (choice: Just send | Ask me first, start Just send), Run, Start again.
Timing: one command starts every 1.0 s, the first at 1.0 s, and each needs 0.6 s of travel before it is carried out, so Send is carried out at 4.6 s. A stop catches every command that has not been carried out when the stop has been heard. The start value of “Say stop at” is 4.2: the person says stop before the message goes out, it is heard at 4.8, and yet the message is gone. That surprise is the first question. The new case: text written and file attached, but nothing sent.
A thin time line at the bottom, left of the card, shows the moment of saying stop, the moment it is heard, and each command, moving with the run. Pressing a part in 3D says in one sentence what it does.`
const key = process.env.OPENAI_API_KEY ?? 'proxy'
export async function ask(input, effort = 'medium', most = 22000) {
  const s = Date.now()
  const r = await fetch('https://api.openai.com/v1/responses', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` }, body: JSON.stringify({ model: 'gpt-6.3-astra', reasoning: { effort }, max_output_tokens: most, store: false, input }) })
  const j = await r.json()
  if (!r.ok) throw new Error(JSON.stringify(j).slice(0, 400))
  const u = j.usage, c = u.input_tokens_details?.cached_tokens ?? 0
  const usd = ((u.input_tokens - c) * 8 + c * 0.4 + u.output_tokens * 40) / 1e6
  console.log(j.status, `${Math.round((Date.now() - s) / 1000)} s, ${u.input_tokens} in, ${u.output_tokens} out, $${usd.toFixed(3)}`)
  return j.output.filter((o) => o.type === 'message').flatMap((o) => o.content).map((o) => o.text ?? '').join('')
}
export const base = [{ role: 'developer', content: `${RULES}\n\nTHE KIT\n${KIT}` }, { role: 'user', content: TASK }]
export const bare = (t) => t.replace(/^\s*```html?\s*/, '').replace(/```\s*$/, '')
if (process.argv[2] === 'make') writeFileSync('body1.html', bare(await ask(base)))
