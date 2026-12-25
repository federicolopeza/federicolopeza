/**
 * The compositions, one function per panel. Everything that glows is drawn by the
 * site's own WebGL renderer (`site:lib/pe/stage`) from its own finite element pieces.
 * The poses below repeat the formulas of the site's components, driven by a clock
 * instead of the scroll, so that every scene ends where it began.
 */
import { fringe } from 'site:lib/pe/color'
import outlines from 'site:lib/pe/outlines.json'
import { loadSpecimen } from 'site:lib/pe/specimen'
import { Stage, type Piece } from 'site:lib/pe/stage'
import { clamp, hash, lerp, smooth, span } from 'site:lib/motion'
import { TRAJECTORY } from 'site:lib/site'

type Size = 'wide' | 'narrow'
type Theme = 'light' | 'dark'
interface Scene {
  /** seconds in one loop; 0 for a still panel */
  seconds: number
  /** the moment shown to readers who prefer reduced motion */
  still: number
  seek(t: number): void
}

const DPR = devicePixelRatio
const TAU = Math.PI * 2

function panel(name: string, size: Size, theme: Theme, html: string) {
  document.body.innerHTML = `<main class="panel ${name} ${size}" data-theme="${theme}">${html}</main>`
  return document.querySelector<HTMLElement>('main')!
}

async function stageIn(host: Element, names: string[]) {
  const canvas = document.createElement('canvas')
  canvas.className = 'field'
  host.prepend(canvas)
  const stage = Stage.create(canvas)!
  stage.resize(host.clientWidth, host.clientHeight, DPR)
  const pieces = []
  for (const n of names) pieces.push(stage.add(await loadSpecimen(n)))
  return { stage, pieces }
}

/** Specimen.tsx `fit`: contain the piece, centred. */
function contain(stage: Stage, p: Piece, pad: number) {
  const { w, h } = p.spec.head
  p.scale = Math.min((stage.width * (1 - pad * 2)) / w, (stage.height * (1 - pad * 2)) / h)
  p.x = (stage.width - w * p.scale) / 2
  p.y = (stage.height - h * p.scale) / 2
}

/** Specimen.tsx `draw`: the load at scroll position `p`. */
function pose(piece: Piece, p: number, load: [number, number], sway: number, flex: number, spin = 0) {
  const l = lerp(load[0], load[1], Math.sin(clamp(p * 1.25) * Math.PI * 0.5))
  piece.load = [l, l * sway * Math.sin(p * TAU)]
  piece.flex = flex
  if (!spin) return
  piece.pivots[0] = piece.spec.head.w / 2
  piece.pivots[1] = piece.spec.head.h / 2
  piece.frags[2] = (p - 0.5) * spin * TAU
}

const WORD = [
  { glyph: 'g-F', mix: [1, 0.55] },
  { glyph: 'g-E', mix: [0.9, 0.8] },
  { glyph: 'g-D', mix: [1, 0.5] },
  { glyph: 'g-E', mix: [1.1, 0.35] },
] as const
const REST = 0.42
const LIMIT = 1.25
const FLEX = 0.022

/** Letters.tsx on a clock: the load climbs, the word shatters, the shards come back. */
async function hero(size: Size): Promise<Scene> {
  const el = panel('hero', size, 'light', `
    <header><b>Federico López</b><span>Montevideo, Uruguay</span></header>
    <div class="platen"></div><div class="platen"></div><p class="load"></p>
    <h1>I build systems that move money and data. And I break the ones that shouldn’t let me in.</h1>`)
  const { stage, pieces } = await stageIn(el, WORD.map((w) => w.glyph))
  const [top, bottom] = el.querySelectorAll<HTMLElement>('.platen')
  const readout = el.querySelector<HTMLElement>('.load')!
  const copy = el.querySelectorAll<HTMLElement>('header, h1')
  const W = stage.width
  const H = stage.height
  const m = size === 'wide' ? 28 : 18
  const gap = size === 'wide' ? 8 : 6
  const wordTop = size === 'wide' ? 54 : 50
  let y = wordTop
  for (const row of size === 'wide' ? [[0, 1, 2, 3]] : [[0, 1], [2, 3]]) {
    const cap = (W - 2 * m - gap * (row.length - 1)) / row.reduce((s, k) => s + outlines[WORD[k].glyph].w, 0)
    let x = m
    for (const k of row) {
      Object.assign(pieces[k], { x, y, scale: cap })
      x += outlines[WORD[k].glyph].w * cap + gap
    }
    y += cap + gap
  }
  const wordBottom = y - gap
  readout.style.top = `${wordBottom + 8}px`
  stage.look.dark = 1
  stage.look.plate = 1

  const T = { climb: 1.6, snap: 3.9, peak: 5.4, back: 7.1, end: 8 }
  return {
    seconds: T.end,
    still: 0,
    seek(t) {
      const crack = t < T.snap ? 0 : t < T.back ? 1 - Math.exp(-30 * (t - T.snap + 0.04)) : 1 - smooth(span(t, T.back, T.back + 0.35))
      const shake = t < T.snap ? 0 : Math.exp(-7 * (t - T.snap))
      // out fast, hang, and home again
      const out = 1 - Math.pow(1 - span(t, T.snap + 0.12, T.peak), 2.4)
      const scatter = 0.5 * (t < T.peak ? out : 1 - smooth(span(t, T.peak, T.back)))
      const load =
        t < T.snap
          ? lerp(REST, LIMIT, smooth(span(t, T.climb, T.snap)))
          : t < T.back
            ? lerp(LIMIT, 0.7, smooth(span(t, T.snap + 0.3, T.back)))
            : lerp(0.7, REST, smooth(span(t, T.back, T.end)))
      const kept = lerp(1, 0.62, crack)
      pieces.forEach((p, k) => {
        const { mix } = WORD[k]
        p.load = [load * mix[0], load * mix[1]]
        p.flex = FLEX
        p.broken = crack
        const jolt = shake * 0.018
        p.spec.head.frags.forEach(([fx, fy], i) => {
          const seed = k * 40 + i
          const cx = p.x + fx * p.scale
          const cy = p.y + (p.spec.head.h - fy) * p.scale
          const ang = Math.atan2(cy - H * 0.42, cx - W / 2) + (hash(seed) - 0.5) * 0.9
          const speed = 0.35 + hash(seed + 7) * 0.9
          const reach = Math.max(W, H * 0.7)
          const gx = Math.cos(ang) * speed * reach * 0.42 * scatter
          const gy = Math.sin(ang) * speed * H * 0.34 * scatter + 0.55 * H * scatter * scatter
          const open = crack * (0.012 + 0.012 * hash(seed + 3))
          p.frags[i * 4] = gx / p.scale + (fx - p.spec.head.w / 2) * open + (hash(seed + t) - 0.5) * jolt
          p.frags[i * 4 + 1] = -gy / p.scale + (fy - 0.5) * open + (hash(seed - t) - 0.5) * jolt
          p.frags[i * 4 + 2] = (hash(seed + 11) - 0.5) * (scatter * 5.2 + crack * 0.035)
          p.frags[i * 4 + 3] = kept * lerp(1, 0.72, scatter)
        })
      })
      stage.render()
      top.style.top = `${wordTop - 2 + load * FLEX * pieces[0].scale * (1 - crack)}px`
      bottom.style.top = `${wordBottom + 0.5 + crack * 6}px`
      top.style.opacity = bottom.style.opacity = readout.style.opacity = String(1 - crack)
      // the copy clears the field before the shards cross it
      const seen = 1 - span(t, T.snap - 0.5, T.snap - 0.1) + span(t, T.back - 0.35, T.back + 0.1)
      for (const c of copy) c.style.opacity = String(seen)
      readout.textContent = `Load ${crack > 0.5 ? 0 : Math.round((load / LIMIT) * 100)} %`
    },
  }
}

/** Four bars stacked like an order book; all the pressure enters through the first. */
async function autop2p(size: Size, theme: Theme): Promise<Scene> {
  const el = panel('autop2p', size, theme, `
    <div class="piece"></div>
    <div class="text"><h2>AutoP2P</h2><p class="claim">Your rules.<br>Your P2P operation.</p></div>`)
  const { stage, pieces: [piece] } = await stageIn(el.querySelector('.piece')!, ['ladder'])
  contain(stage, piece, 0.02)
  if (theme === 'dark') Object.assign(stage.look, { dark: 1, plate: 0 })
  const seconds = 6
  return {
    seconds,
    still: seconds / 2,
    seek(t) {
      pose(piece, lerp(0.2, 0.68, 0.5 - 0.5 * Math.cos((t / seconds) * TAU)), [0.2, 1.15], 0.6, 0.03)
      stage.render()
    },
  }
}

/** Lens.tsx: the sheet looks intact until the polarising disc passes over a crack. */
const CRACKS = [[0.276, 0.353], [0.547, 0.194], [0.765, 0.388]] as const
async function rekon(size: Size, theme: Theme): Promise<Scene> {
  const el = panel('rekon', size, theme, `
    <div class="piece"><div class="ring"></div></div>
    <div class="text"><h2>REKON</h2><p class="claim">We test your defenses.<br>We watch your systems.<br>We prepare your team.</p></div>`)
  const { stage, pieces: [plate] } = await stageIn(el.querySelector('.piece')!, ['plate'])
  const ring = el.querySelector<HTMLElement>('.ring')!
  const { width: w, height: h } = stage
  const { w: sw, h: sh } = plate.spec.head
  plate.scale = Math.max((w * 1.12) / sw, (h * 1.12) / sh)
  plate.x = (w - sw * plate.scale) / 2
  plate.y = (h - sh * plate.scale) / 2
  plate.flex = 0.004
  const R = Math.min(w * 0.36, h * 0.38)
  const stops = CRACKS.map(([x, y]) => [
    clamp(plate.x + x * plate.scale, R + 12, w - R - 12),
    clamp(plate.y + (sh - y) * plate.scale, R + 20, h - R - 20),
  ])
  Object.assign(stage.look, { dark: 1, plate: 1, tint: theme === 'light' ? [0.86, 0.875, 0.91] : [0.0024, 0.003, 0.0034] })
  const seconds = 9
  return {
    seconds,
    still: seconds / 2,
    seek(t) {
      const s = (t / seconds) * 3
      const i = Math.floor(s) % 3
      const k = smooth(clamp((s - Math.floor(s) - 0.5) / 0.5))
      const [ax, ay] = stops[i]
      const [bx, by] = stops[(i + 1) % 3]
      const x = lerp(ax, bx, k)
      const y = lerp(ay, by, k)
      plate.load = [0.8 + 0.25 * Math.sin(s * TAU), 0.35 * Math.sin((t / seconds) * TAU)]
      stage.look.lens = [x, y, R]
      stage.render()
      Object.assign(ring.style, { left: `${x}px`, top: `${y}px`, width: `${R * 2}px`, height: `${R * 2}px` })
    },
  }
}

/** A pentagon loaded at its five vertices, on the blue field. */
async function pentagoo(size: Size): Promise<Scene> {
  const el = panel('pentagoo', size, 'light', `
    <div class="piece"></div>
    <div class="text"><h2>Pentagoo<br>Labs</h2><p class="claim">Turning a concrete problem into software that works.</p></div>`)
  const { stage, pieces: [piece] } = await stageIn(el.querySelector('.piece')!, ['pentagon'])
  contain(stage, piece, 0.11)
  Object.assign(stage.look, { dark: 1, plate: 1.1 })
  const seconds = 8
  return {
    seconds,
    still: seconds / 2,
    seek(t) {
      pose(piece, lerp(0.25, 0.72, 0.5 - 0.5 * Math.cos((t / seconds) * TAU)), [0.25, 1.05], 0.5, 0.03, 0.2)
      stage.render()
    },
  }
}

/** Names and roles in English; dates come from the site's own data. */
const ROLES: Record<string, [org: string, role: string]> = {
  'Autónomo': ['Freelance', 'Web developer, Feb 2017 – Oct 2019'],
  'Calculame.uy': ['Calculame.uy', 'Web developer, Nov 2019 – Nov 2020'],
  'Pentagoo P2P': ['Pentagoo P2P', 'Founder, Apr 2022 – May 2025'],
  AutoP2P: ['AutoP2P', 'Creator, since Apr 2025'],
  'Pentagoo Labs': ['Pentagoo Labs', 'Founder, since May 2025'],
  REKON: ['REKON', 'Co-founder & CTO, since Mar 2026'],
}

/** Trajectory.tsx: pure bending in what still carries load, clear acrylic in what ended. */
async function trajectory(size: Size, theme: Theme): Promise<Scene> {
  const at = (year: number) => ((year - 2017) / 10) * 100
  const el = panel('trajectory', size, theme, `
    <h2>What’s done is transparent. <br>What’s still running is under load.</h2>
    <ol>${TRAJECTORY.map((b) => {
      const [org, role] = ROLES[b.org]
      const text = `<div class="beam-text" style="margin-left:${b.to ? at(b.from) : 30}%"><h3>${org}</h3><p>${role}</p></div>`
      return b.to
        ? `<li class="done"><div class="beam" style="margin-left:${at(b.from)}%;width:${at(b.to) - at(b.from)}%"></div>${text}</li>`
        : `<li class="live"><div class="beam" style="margin-left:${at(b.from)}%"><canvas></canvas></div>${text}</li>`
    }).join('')}</ol>
    <div class="years">${[2017, 2019, 2021, 2023, 2025].map((y) => `<span style="left:${at(y)}%">${y}</span>`).join('')}</div>`)
  const beams = [...el.querySelectorAll<HTMLCanvasElement>('.beam canvas')]
  for (const c of beams) Object.assign(c, { width: 1, height: Math.round(c.clientHeight * DPR) })
  const seconds = 5
  return {
    seconds,
    still: seconds / 2,
    seek(t) {
      beams.forEach((c, i) => {
        const ctx = c.getContext('2d')!
        // stress grows linearly from the neutral axis to both faces
        const order = 1.3 - 0.45 * Math.cos((t / seconds) * TAU - i * 0.7)
        for (let y = 0; y < c.height; y++) {
          const n = order * Math.abs((2 * (y + 0.5)) / c.height - 1)
          ctx.fillStyle = theme === 'light' ? fringe(n) : darkFringe(n)
          ctx.fillRect(0, y, 1, 1)
        }
      })
    },
  }
}

/** `fringe` seen in the dark field: the shader's interference term, not its complement. */
function darkFringe(order: number) {
  const rgb = [612, 540, 452].map((wavelength, i) => {
    const a = order * [0.17, 0.19, 0.23][i]
    const lin = 0.5 - 0.5 * Math.cos((TAU * order * 560) / wavelength) * Math.exp(-a * a)
    return Math.round(255 * Math.pow(clamp(lin * 1.25), 1 / 2.2))
  })
  return `rgb(${rgb.join(' ')})`
}

async function contact(size: Size): Promise<Scene> {
  panel('contact', size, 'light', `<h2>Let’s work <br>together</h2>`)
  return { seconds: 0, still: 0, seek() {} }
}

const SCENES = { hero, autop2p, rekon, pentagoo, trajectory, contact }
let scene: Scene
const api = {
  async load(name: keyof typeof SCENES, size: Size, theme: Theme) {
    await Promise.all(['900 20px Anybody', '700 20px Anybody', '400 15px Mona', '500 15px Mona'].map((f) => document.fonts.load(f)))
    scene = await SCENES[name](size, theme)
    scene.seek(scene.still)
    return { seconds: scene.seconds, still: scene.still }
  },
  seek: (t: number) => scene.seek(t),
}
export type Api = typeof api
Object.assign(window, { api })
