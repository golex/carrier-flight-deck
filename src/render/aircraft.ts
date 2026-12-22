import type { Camera } from './camera'
import type { AircraftEntity } from '../sim/types'
import type { AircraftState } from '../sim/sample'
import { SILHOUETTES, type SilhouetteSpec } from '../data/silhouettes'
import { tokens } from './tokens'
import { drawSignal } from './crew'
import type { Frame } from './frame'
import { drawExhaust } from './fx'

interface CompiledSilhouette {
  spec: SilhouetteSpec
  parts: Record<string, Path2D>
}

const compiled = new Map<string, CompiledSilhouette>()

function compile(type: AircraftEntity['type']): CompiledSilhouette {
  let c = compiled.get(type)
  if (c) return c
  const spec = SILHOUETTES[type]
  const parts: Record<string, Path2D> = {}
  for (const [k, d] of Object.entries(spec.parts)) parts[k] = new Path2D(d)
  c = { spec, parts }
  compiled.set(type, c)
  return c
}

/** Draw order: things underneath first. Outer wings are handled separately for the fold. */
const ORDER = ['stabR', 'stabL', 'wingInnerR', 'wingInnerL', 'podsUnderwing', 'fuselage', 'intakes', 'nozzles', 'finR', 'finL', 'canopy']

export interface AircraftDrawOpts {
  selected?: boolean
  dim?: boolean
  showModex?: boolean
  /** this frame's shared context (lane C's exhaust reads it) */
  frame?: Frame
}

/**
 * Draws one aircraft at its sampled state. The canvas transform is set so that
 * 1 unit = 1 foot in the aircraft frame (x forward, y starboard), origin at mid-length.
 */
export function drawAircraft(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  e: AircraftEntity,
  s: AircraftState,
  opts: AircraftDrawOpts = {},
): void {
  if (!s.visible) return
  const T = tokens()
  const z = cam.zoom
  const sc = cam.worldToScreen({ x: s.x, y: s.y })
  const { spec, parts } = compile(e.type)

  ctx.save()
  ctx.translate(sc.x, sc.y)
  ctx.rotate((s.heading * Math.PI) / 180)
  ctx.scale(z, z)

  // afterburner / power glow behind the nozzles (lane C's exhaust when the frame is known)
  if (opts.frame) drawExhaust(ctx, spec, s, z, opts.frame)
  else if (s.power && s.power > 0 && z > 0.4) {
    const len = s.power === 2 ? 22 : 9
    const grad = ctx.createLinearGradient(-spec.length / 2, 0, -spec.length / 2 - len, 0)
    grad.addColorStop(0, s.power === 2 ? T.burner : T.burnerGlow)
    grad.addColorStop(1, 'transparent') // canvas gradients interpolate premultiplied, so this fades the token colour out
    ctx.fillStyle = grad
    ctx.globalAlpha = s.power === 2 ? 0.85 : 1
    ctx.beginPath()
    ctx.moveTo(-spec.length / 2 + 2, -3.2)
    ctx.lineTo(-spec.length / 2 - len, -1.2)
    ctx.lineTo(-spec.length / 2 - len, 1.2)
    ctx.lineTo(-spec.length / 2 + 2, 3.2)
    ctx.closePath()
    ctx.stroke()
    ctx.fill()
    ctx.globalAlpha = 1
  }

  const parked = s.status === 'parked' || s.status === 'manned'
  const fill = (opts.dim || parked) && !opts.selected ? T.jet2 : T.jet
  ctx.fillStyle = fill
  ctx.globalAlpha = opts.dim && !opts.selected ? 0.45 : 1
  ctx.lineJoin = 'round'
  ctx.lineWidth = (opts.selected ? 2.4 : 1.4) / z
  ctx.strokeStyle = opts.selected ? T.markYellow : T.deckEdge

  // low zoom: a simple arrow-like silhouette reads better than detail
  if (z < 0.35) {
    ctx.beginPath()
    ctx.moveTo(spec.length / 2, 0)
    ctx.lineTo(-spec.length / 2, (s.wingSpread > 0.5 ? spec.span : spec.spanFolded) / 2)
    ctx.lineTo(-spec.length / 2 + 8, 0)
    ctx.lineTo(-spec.length / 2, -(s.wingSpread > 0.5 ? spec.span : spec.spanFolded) / 2)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
    return
  }

  // folding outer panels: scale toward the hinge. Residual 0.12 = panel seen edge-on when vertical.
  const sy = 0.12 + 0.88 * s.wingSpread
  const hinge = spec.hingeY
  if (parts.wingOuterR) {
    ctx.save()
    ctx.translate(0, hinge)
    ctx.scale(1, sy)
    ctx.translate(0, -hinge)
    ctx.stroke(parts.wingOuterR)
    ctx.fill(parts.wingOuterR)
    if (parts.podR) {
      ctx.fillStyle = T.jetPod
      ctx.fill(parts.podR)
      ctx.fillStyle = fill
    }
    ctx.restore()
  }
  if (parts.wingOuterL) {
    ctx.save()
    ctx.translate(0, -hinge)
    ctx.scale(1, sy)
    ctx.translate(0, hinge)
    ctx.stroke(parts.wingOuterL)
    ctx.fill(parts.wingOuterL)
    if (parts.podL) {
      ctx.fillStyle = T.jetPod
      ctx.fill(parts.podL)
      ctx.fillStyle = fill
    }
    ctx.restore()
  }
  // Stroke under the joined parts so the outside edge reads against both paint and skid marks.
  for (const k of ['stabR', 'stabL', 'wingInnerR', 'wingInnerL', 'fuselage']) {
    if (parts[k]) ctx.stroke(parts[k]!)
  }
  for (const k of ORDER) {
    const p = parts[k]
    if (!p) continue
    if (k === 'canopy') ctx.fillStyle = T.canopy
    else if (k === 'finR' || k === 'finL' || k === 'nozzles') ctx.fillStyle = opts.dim ? T.jet2 : T.jetFin
    else if (k.startsWith('pod')) ctx.fillStyle = T.jetPod
    else ctx.fillStyle = fill
    ctx.fill(p)
  }

  // hook / launch bar cues at high zoom
  if (z > 2.5) {
    ctx.strokeStyle = T.markYellow
    ctx.lineWidth = 0.5
    if (s.hook) {
      ctx.beginPath()
      ctx.moveTo(-spec.length / 2 + 6, 0)
      ctx.lineTo(-spec.length / 2 - 2, 0)
      ctx.stroke()
    }
    if (s.launchBar) {
      ctx.beginPath()
      ctx.moveTo(spec.length / 2 - 18, 0)
      ctx.lineTo(spec.length / 2 - 12, 0)
      ctx.stroke()
    }
  }

  ctx.globalAlpha = 1
  if (opts.selected) {
    ctx.strokeStyle = T.markYellow
    // Thin corner marks follow the actual wing fold. A continuous dashed
    // enclosure here could be mistaken for the landing-area obstruction.
    const x = spec.length / 2 + 4
    const y = (spec.spanFolded + s.wingSpread * (spec.span - spec.spanFolded)) / 2 + 4
    const arm = Math.min(9, Math.max(4, 11 / z))
    ctx.lineWidth = 1.6 / z
    ctx.beginPath()
    for (const u of [-1, 1]) for (const v of [-1, 1]) {
      ctx.moveTo(u * (x - arm), v * y)
      ctx.lineTo(u * x, v * y)
      ctx.lineTo(u * x, v * (y - arm))
    }
    ctx.stroke()
  }
  ctx.restore()

  // the pilot's salute to the shooter, at the cockpit, in the last seconds before the shot
  if (s.status === 'salute' && z > 1.2 && !opts.dim) {
    const h = (s.heading * Math.PI) / 180
    const fwd = spec.length / 2 - 14 // cockpit, about 14 ft aft of the nose
    const cx = sc.x + Math.cos(h) * fwd * z
    const cy = sc.y + Math.sin(h) * fwd * z
    // the salute keyframe spans 8 s (S-8 to S), so u is progress through it
    drawSignal(ctx, '🫡', cx, cy, 2 * z, z, s.u * 8)
  }

  // modex label (upright, not rotated)
  if (opts.showModex && (opts.selected || z > 1.6)) {
    ctx.save()
    ctx.font = `${Math.max(9, Math.min(12, 6 + z * 2))}px ${T.fontMono}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.globalAlpha = opts.selected ? 1 : Math.min(1, (z - 1.6) * 1.5)
    // above the jet's screen-space half-height at its heading, so a jet pointing across the deck keeps it off nose and tail
    const h = (s.heading * Math.PI) / 180
    const hh = Math.abs(Math.sin(h)) * spec.length / 2 + Math.abs(Math.cos(h)) * spec.span / 2
    const ly = sc.y - (hh + 5) * z
    // Put an inspected jet's number inside its fuselage at close range, away from hand signals.
    const labelY = opts.selected && z >= 2.5 ? sc.y : ly
    // dark halo so the white number reads on the deck and on the light sea
    ctx.lineJoin = 'round'
    ctx.lineWidth = 3
    ctx.strokeStyle = T.deckEdge
    ctx.strokeText(e.modex, sc.x, labelY)
    ctx.fillStyle = T.markWhite
    ctx.fillText(e.modex, sc.x, labelY)
    ctx.restore()
  }
}

/** Hit test: returns true if the screen point lies within the aircraft's bounding box. */
export function hitAircraft(cam: Camera, e: AircraftEntity, s: AircraftState, screen: { x: number; y: number }): boolean {
  if (!s.visible) return false
  const spec = SILHOUETTES[e.type]
  const w = cam.screenToWorld(screen)
  const dx = w.x - s.x
  const dy = w.y - s.y
  const r = (-s.heading * Math.PI) / 180
  const lx = dx * Math.cos(r) - dy * Math.sin(r)
  const ly = dx * Math.sin(r) + dy * Math.cos(r)
  const halfWidth = (spec.spanFolded + s.wingSpread * (spec.span - spec.spanFolded)) / 2
  return Math.abs(lx) <= spec.length / 2 + 3 && Math.abs(ly) <= halfWidth + 3
}
