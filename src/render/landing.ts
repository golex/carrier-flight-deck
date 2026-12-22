import { DECK } from '../data/deck'
import { HALF_FOLDED, HOOK_AFT, landingAreaAt, tailCorners, type LandingArea } from '../sim/recovery'
import { sampleAircraft, sampleCrew, sampleEquipment } from '../sim/sample'
import type { Timeline } from '../sim/types'
import { offset } from '../sim/track'
import { drawAircraft } from './aircraft'
import { Camera } from './camera'
import { drawCrew } from './crew'
import { drawDeck, polygon } from './deck'
import { zoomBands, type Frame } from './frame'
import { buildFxIndex } from './fxIndex'
import { cssVar, tokens } from './tokens'

/** Tint only the angled landing area. Leave the original striped boundaries visible. */
export function drawLandingArea(f: Frame, area: LandingArea) {
  const { ctx, b } = f
  ctx.save()
  polygon(ctx, f.cam, DECK.landingArea.polygon)
  ctx.fillStyle = area.foul ? cssVar('--landing-foul') : cssVar('--landing-clear')
  ctx.globalAlpha = (area.foul ? 0.19 : 0.09) * b.crew
  ctx.fill()
  ctx.globalAlpha = 0.7 * b.crew
  ctx.strokeStyle = ctx.fillStyle
  ctx.lineWidth = 1
  ctx.stroke()
  ctx.restore()
}

/** The part of the folded clearance envelope still on the landing side of the stripe. */
export function drawObstruction(f: Frame, area: LandingArea) {
  const p = area.trap
  if (!p || f.t < p.engage + 2 || area.tailClear) return
  const s = f.jets.find(j => j.a.id === p.id)?.s
  if (!s) return
  const { ctx } = f
  ctx.save()
  polygon(ctx, f.cam, DECK.landingArea.polygon)
  ctx.clip()
  polygon(ctx, f.cam, [...tailCorners(s), offset(s, s.heading, HOOK_AFT, HALF_FOLDED), offset(s, s.heading, HOOK_AFT, -HALF_FOLDED)])
  ctx.fillStyle = cssVar('--landing-foul')
  ctx.globalAlpha = 0.16
  ctx.fill()
  ctx.globalAlpha = 1
  ctx.strokeStyle = cssVar('--landing-edge')
  ctx.lineWidth = 1.5
  ctx.setLineDash([4, 3])
  ctx.stroke()
  ctx.restore()
}

/** Draw the text over the dots so people on the edge of the deck cannot obscure it. */
export function drawTailLabel(f: Frame, area: LandingArea) {
  const p = area.trap
  const { ctx, cam } = f
  if (!p || f.t < p.engage + 2 || area.tailClear || cam.zoom < 0.26) return
  const s = f.jets.find(j => j.a.id === p.id)?.s
  if (!s) return
  const T = tokens()
  const tail = cam.worldToScreen(offset(s, s.heading, -HOOK_AFT, 0))
  const x = tail.x - 30, y = tail.y - Math.max(34, 19 * cam.zoom)
  const text = p.id + (area.wire === 'Hung' ? ' · HUNG WIRE' : ' · TAIL IN AREA')
  ctx.save()
  ctx.font = 'bold 11px ' + T.fontMono
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  const width = ctx.measureText(text).width
  ctx.fillStyle = cssVar('--hud-halo')
  ctx.fillRect(x - width - 10, y - 10, width + 10, 20)
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.lineTo(tail.x, tail.y)
  ctx.lineWidth = 1.5
  ctx.strokeStyle = cssVar('--landing-edge')
  ctx.stroke()
  ctx.fillStyle = ctx.strokeStyle
  ctx.fillText(text, x - 5, y)
  ctx.restore()
}

/** A matched close-up for the two runs. Use the same tracks, wire and envelope as the main view. */
export function recoveryCloseup(canvas: HTMLCanvasElement, tl: Timeline, id: string) {
  const cam = new Camera()
  const ctx = canvas.getContext('2d')!
  cam.resize(340, 194)
  canvas.width = 2 * cam.w
  canvas.height = 2 * cam.h
  ctx.scale(2, 2)
  cam.fit(470, -120, 770, 50, 8)
  const fxi = buildFxIndex(tl, DECK)
  const a = tl.aircraft.find(a => a.id === id)!
  return (t: number) => {
    const area = landingAreaAt(tl, t)!
    const s = sampleAircraft(a, t)!
    const f: Frame = {
      ctx, cam, tl, fxi, dpr: 2, t, speed: 0, reduced: true, nowMs: 0, fx: 0, dim: false,
      jets: [{ a, s }], b: zoomBands(cam.zoom), eq: sampleEquipment(tl.equipment, t),
    }
    ctx.fillStyle = cssVar('--sea')
    ctx.fillRect(0, 0, cam.w, cam.h)
    drawDeck(f, DECK)
    drawLandingArea(f, area)
    drawAircraft(ctx, cam, a, s)
    drawObstruction(f, area)
    for (const c of tl.crew) {
      const state = sampleCrew(c, t)
      if (state) drawCrew(ctx, cam, c, state, null, 0)
    }
    return area
  }
}
