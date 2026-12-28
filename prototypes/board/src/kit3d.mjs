// Ready 3D parts for explaining how things work together. Lighting, camera, tiles, letters and arcs come from Visualize (MIT, Aaryan); the rest is ours.
import * as THREE from 'three'
import { createStudioStage, tile, lettering, linkArc, baseMount, boxPlate, createSurfaceMaterial, pipe, glassVessel, gear, spring, strut, cutawayCylinder } from 'ENGINE'
const skin = (color, more = {}) => { const m = new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.03, ...more }); m.userData.lockColor = m.userData.glows = true; m.userData.liveColor = m.color.clone(); return m }
const mesh = (g, m, [x, y, z] = [0, 0, 0]) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; return o }
const COLORS = { violet: 0x7c5cff, lilac: 0xe4defc, cream: 0xf3ede2, wood: 0xd9b48a, green: 0x2f9e77, amber: 0xe39a2d, red: 0xd9534a, blue: 0x3f7be0, ink: 0x2b2836, grey: 0xb9b6c2, white: 0xfbfaf7 }
const hex = (c) => (typeof c === 'string' ? COLORS[c] ?? new THREE.Color(c).getHex() : c)
const dark = (c) => { const k = new THREE.Color(hex(c)); return 0.3 * k.r + 0.59 * k.g + 0.11 * k.b < 0.42 }
const at = (o, p) => { if (p) o.position.set(...p); return o }
/** Opens the stage on a canvas. `cameras`: { name: { position, target, zoom } }, the first one opens. `each(dt, t)` runs before every picture. */
function open(canvas, { cameras, size = 9, each } = {}) {
  const names = Object.keys(cameras ?? {})
  const stage = createStudioStage(canvas, { theme: 'light', frustumSize: size, initialCamera: names[0] ?? 'hero', cameraPresets: cameras ?? {}, pixelRatioCap: 2 })
  const world = new THREE.Group(); let n = 0, last = performance.now(), t = 0
  const faces = [], presses = [], ray = new THREE.Raycaster(), point = new THREE.Vector2()
  const self = {
    stage, world,
    add(o, id = `part-${++n}`) { const g = o.group ?? o; const holder = new THREE.Group(); holder.add(g); stage.registerPart(id, holder, { anchor: [0, 0, 0], accent: 'cobalt' }); if (o.face3d) faces.push(o.face3d); return o },
    look: (name, zoom) => stage.goToCamera(name, zoom),
    press(o, fn) { presses.push([o.group ?? o, fn]) },
    where(o) { const p = new THREE.Vector3(); (o.group ?? o).getWorldPosition(p); p.project(stage.camera); const r = canvas.getBoundingClientRect(); return { x: r.left + (p.x + 1) / 2 * r.width, y: r.top + (1 - p.y) / 2 * r.height } },
  }
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.ShadowMaterial({ opacity: 0.13, depthWrite: false })); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.115; ground.receiveShadow = true; ground.renderOrder = -1; stage.scene.add(ground)
  const turn = stage.controls; if (turn) { const a = turn.getAzimuthalAngle?.() ?? 0, q = turn.getPolarAngle?.() ?? 1.2; Object.assign(turn, { minAzimuthAngle: a - 0.12, maxAzimuthAngle: a + 0.4, minPolarAngle: Math.max(0.2, q - 0.12), maxPolarAngle: Math.min(1.45, q + 0.2), enablePan: false, minZoom: 0.85, maxZoom: 2.2 }) }
  let down = null
  const hit = (e) => { const r = canvas.getBoundingClientRect(); point.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); ray.setFromCamera(point, stage.camera); for (const h of ray.intersectObjects(presses.map((p) => p[0]), true)) { const p = presses.find(([g]) => { for (let o = h.object; o; o = o.parent) if (o === g) return true }); if (p) return p } }
  canvas.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY] })
  canvas.addEventListener('pointerup', (e) => { if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 6) hit(e)?.[1]() })
  canvas.addEventListener('pointermove', (e) => { canvas.style.cursor = !e.buttons && hit(e) ? 'pointer' : '' })
  addEventListener('resize', () => stage.resize())
  const loop = () => { const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now; t += dt; try { each?.(dt, t) } catch (e) { window.onerror?.(String(e)); throw e } for (const f of faces) f.quaternion.copy(stage.camera.quaternion); stage.render(dt); requestAnimationFrame(loop) }
  requestAnimationFrame(loop)
  return self
}
/** A thick floor plate with rounded corners, lying flat. Its name stands on the front edge. */
function floor({ text = '', w = 4, d = 3, color = 'cream', at: p, letters = 0.2 }) {
  const t = tile({ text: '', width: w, height: d, depth: 0.22, color: hex(color), round: 0.35 }); t.group.rotation.x = -Math.PI / 2
  const g = new THREE.Group(); g.add(t.group)
  const l = lettering({ text, width: w * 0.9, height: letters * 2, letters, ink: dark(color) ? 0xffffff : COLORS.ink }); l.mesh.rotation.x = -Math.PI / 2; l.mesh.position.set(0, 0.125, d / 2 - letters * 1.4); g.add(l.mesh)
  return { group: at(g, p), write: l.write, paint: (c) => t.paint(hex(c)) }
}
/** An upright block with its name on the front. */
function block({ text = '', w = 1.4, h = 0.7, depth = 0.4, color = 'violet', ink, letters, at: p }) { const t = tile({ text, width: w, height: h, depth, color: hex(color), ink: ink === undefined ? (dark(color) ? 0xffffff : COLORS.ink) : hex(ink), ...(letters && { letters }) }); at(t.group, p); return { group: t.group, write: (s, i) => t.write(s, i === undefined ? undefined : hex(i)), paint: (c) => t.paint(hex(c)) } }
/** Words that always face the person. */
function sign({ text = '', w = 2.4, letters = 0.22, ink = 'ink', at: p }) { const l = lettering({ text, width: w, height: letters * 1.9, letters, ink: hex(ink) }); const g = new THREE.Group(); g.add(l.mesh); at(g, p); return { group: g, face3d: l.mesh, write: (s, i) => l.write(s, i === undefined ? undefined : hex(i)) } }
/** A standing screen. `draw(c, w, h)` paints it with canvas 2D, 200 dots to one unit; call `redraw()` when something in it changes. */
function screen({ w = 2.6, h = 1.7, draw = () => {}, at: p, frame = 'ink' }) {
  const g = new THREE.Group(), body = tile({ text: '', width: w + 0.14, height: h + 0.14, depth: 0.12, color: hex(frame), round: 0.14 }); g.add(body.group)
  const c = document.createElement('canvas'); c.width = w * 200; c.height = h * 200; const x = c.getContext('2d'), map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8
  const m = new THREE.MeshBasicMaterial({ map, toneMapped: false }); m.userData.lockColor = m.userData.glows = true; const f = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); f.position.z = 0.075; f.userData.isLabel = true; g.add(f)
  const redraw = () => { x.clearRect(0, 0, c.width, c.height); draw(x, c.width, c.height); map.needsUpdate = true }; redraw(); document.fonts?.ready.then(redraw)
  return { group: at(g, p), redraw }
}
/** Two posts and a bar. `set(1)` is open, `set(0)` closed; `paint(color)` colours the bar. */
function gate({ w = 1.3, h = 1.1, color = 'amber', at: p }) {
  const g = new THREE.Group(), bar = skin(hex(color)); for (const s of [-1, 1]) g.add(mesh(new THREE.CylinderGeometry(0.09, 0.11, h, 24), skin(COLORS.white), [0, h / 2, s * w / 2]))
  const arm = new THREE.Group(); arm.position.set(0, h * 0.72, -w / 2); arm.add(mesh(new THREE.CapsuleGeometry(0.075, w - 0.1, 6, 16).rotateX(Math.PI / 2), bar, [0, 0, w / 2])); g.add(arm)
  return { group: at(g, p), set: (k) => { arm.rotation.x = -k * 1.35 }, paint: (c) => { bar.color.set(hex(c)); bar.userData.liveColor.copy(bar.color) } }
}
/** Sophia: a glowing violet orb. `set(level)` lets it swell while it speaks or thinks, 0 to 1. */
function orb({ r = 0.55, at: p }) {
  const g = new THREE.Group(), core = mesh(new THREE.SphereGeometry(r, 48, 32), new THREE.MeshPhysicalMaterial({ color: 0x8a6cff, emissive: 0x5a35e8, emissiveIntensity: 0.5, roughness: 0.08, clearcoat: 1, metalness: 0.05 })); core.material.userData.lockColor = core.material.userData.glows = true; core.material.userData.liveColor = core.material.color.clone()
  const ring = mesh(new THREE.TorusGeometry(r * 1.32, 0.018, 12, 80), skin(0xb9a6ff, { emissive: 0x9f86ff, emissiveIntensity: 0.6 })); ring.rotation.x = Math.PI / 2; ring.castShadow = false; g.add(core, ring)
  return { group: at(g, p), set: (k) => { core.scale.setScalar(1 + 0.14 * k); ring.scale.setScalar(1 + 0.35 * k); core.material.emissiveIntensity = 0.45 + 0.7 * k } }
}
/** A calm clay person, seen from the waist up. `color` is the clothing. */
function person({ color = 'lilac', skin: tone = 0xe7b898, hair = 0x6d4634, at: p, turn = 0 }) {
  const g = new THREE.Group(), c = skin(hex(color)), s = skin(tone), k = skin(hair, { roughness: 0.7 })
  g.add(mesh(new THREE.CapsuleGeometry(0.42, 0.42, 12, 32).scale(1, 1, 0.78), c, [0, 0.55, 0]), mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.2, 24), s, [0, 1.2, 0]), mesh(new THREE.SphereGeometry(0.34, 40, 32), s, [0, 1.55, 0]))
  g.add(mesh(new THREE.SphereGeometry(0.365, 40, 32, 0, Math.PI * 2, 0, Math.PI * 0.52), k, [0, 1.6, -0.035])); for (const x of [-0.12, 0.12]) g.add(mesh(new THREE.SphereGeometry(0.035, 16, 12), skin(0x2b2230), [x, 1.56, 0.32]))
  g.rotation.y = turn; return { group: at(g, p) }
}
/** Bars of sound. `set(level, t)` moves them. */
function wave({ bars = 9, color = 'violet', h = 0.7, at: p }) { const g = new THREE.Group(), all = Array.from({ length: bars }, (_, i) => { const b = mesh(new THREE.CapsuleGeometry(0.045, 1, 6, 12), skin(hex(color)), [(i - (bars - 1) / 2) * 0.16, 0, 0]); g.add(b); return b }); const set = (k, t = 0) => all.forEach((b, i) => { b.scale.y = 0.08 + h * k * (0.35 + 0.65 * Math.abs(Math.sin(t * 7 + i * 1.7)) * (1 - Math.abs(i - (bars - 1) / 2) / bars)) }); set(0); return { group: at(g, p), set } }
/** A track through points on which things travel. `at(u)` gives the place, 0 to 1. */
function track({ points, r = 0.045, color = 'grey', opacity = 1 }) { const curve = new THREE.CatmullRomCurve3(points.map((q) => new THREE.Vector3(...q)), false, 'catmullrom', 0.25); const m = skin(hex(color), opacity < 1 ? { transparent: true, opacity } : {}); const o = mesh(new THREE.TubeGeometry(curve, 120, r, 14), m); return { group: o, at: (u) => curve.getPointAt(Math.min(1, Math.max(0, u))).toArray(), paint: (c) => { m.color.set(hex(c)); m.userData.liveColor.copy(m.color) } } }
/** Something that travels: a small block with a word on it. `ride(track, u)` puts it there, `show(on)` hides it. */
function packet({ text = '', color = 'violet', w = 0.95, h = 0.4, depth = 0.3, lift = 0.3 }) { const b = block({ text, color, w, h, depth, letters: 0.17 }); return { ...b, ride: (t, u) => { const q = t.at(u); b.group.position.set(q[0], q[1] + lift, q[2]) }, show: (on) => { b.group.visible = on } } }
/** An arc from one place to another; its thickness says how much passes. */
function arc({ from, to, lift = 1, width = 0.05, color = 'violet', beads = 5 }) { const a = linkArc({ color: hex(color), beads }); const set = (s = {}) => a.set({ from: s.from ?? from, to: s.to ?? to, lift: s.lift ?? lift, width: s.width ?? width, color: hex(s.color ?? color) }); set(); a.update(0.01, 1); return { group: a.group, set, move: (dt, speed = 1.5) => a.update(dt, speed) } }
window.S3 = { open, floor, block, sign, screen, gate, orb, person, wave, track, packet, arc, THREE, colors: COLORS, raw: { boxPlate, pipe, glassVessel, gear, spring, strut, cutawayCylinder, baseMount, createSurfaceMaterial } }
