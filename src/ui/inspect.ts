import { JERSEY_LABEL, ROLES } from '../data/crewRoles'
import { signalGlyph } from '../render/crew'
import { fmtTime } from '../sim/clock'
import { sampleAircraft, sampleCrew, samplePattern } from '../sim/sample'
import type { AircraftEntity, AircraftStatus, CrewAction, CrewEntity, PatternKeyframe, Timeline } from '../sim/types'

const names: Record<AircraftEntity['type'], string> = {
  FA18E: 'F/A-18E Super Hornet', FA18F: 'F/A-18F Super Hornet', EA18G: 'EA-18G Growler',
}

const states: Record<AircraftStatus, string> = {
  parked: 'Parked', manned: 'Pilot aboard', taxiing: 'Taxiing', towed: 'Under tow',
  'on-cat': 'On the catapult', tension: 'Under tension', salute: 'Pilot saluting', shot: 'Launching',
  airborne: 'Airborne', groove: 'On final approach', trap: 'In the wires', bolter: 'Missed the wires',
  waveoff: 'Waved off', rollout: 'Clearing the landing area',
}

const actions: Record<CrewAction, string> = {
  idle: 'Standing by', walk: 'Moving to position', direct: 'Signalling', hookup: 'Connecting the launch gear',
  check: 'Checking equipment', chock: 'Handling wheel chocks', chain: 'Working the tie-down chains',
  fuel: 'Refuelling', arm: 'Handling ordnance', 'signal-launch': 'Giving the launch signal',
  'wave-off': 'Holding the launch', 'thumbs-up': 'Reporting ready', clear: 'Reporting the path clear',
  'weight-board': 'Showing the weight board', 'take-tension': 'Signalling take tension',
  'hands-up': 'Signalling final readiness', salute: 'Saluting', pickle: 'Holding the wave-off switch',
  pass: 'Passing control', watch: 'Watching the deck',
}

const legs: Record<PatternKeyframe['leg'], string> = {
  marshal: 'In the holding pattern', initial: 'On initial approach', break: 'In the break',
  downwind: 'On downwind', abeam: 'Turning off downwind', ninety: 'Turning onto final',
  groove: 'On final approach', departure: 'Climbing out', bolter: 'Returning after a bolter',
  waveoff: 'Returning after a wave-off', none: 'Airborne',
}

function actionText(c: CrewEntity, action: CrewAction) {
  const glyph = signalGlyph(c.role, action)
  let text = actions[action]
  if (action === 'wave-off' && c.role === 'lso') text = 'Switching on the wave-off lights'
  if (action === 'wave-off' && c.role === 'checker') text = 'Crossing arms to stop the launch'
  if (action === 'signal-launch' && c.role === 'cat-crew') text = 'Firing the catapult'
  if (action === 'hands-up' && c.role === 'shooter') text = 'Calling for power'
  if (action === 'direct' && c.role === 'director') text = c.id === 'ago' ? 'Signalling deck status' : 'Directing aircraft'
  if (action === 'arm' && c.id.startsWith('dearm-')) text = 'Making weapons safe'
  return glyph ? glyph + ' ' + text : text
}

export interface Fact {
  name: string
  text: string
  target?: string
}

export interface Inspection {
  title: string
  summary: string
  facts: Fact[]
  locatable: boolean
}

/** A person can be reused for several aircraft. Do not display their first assignment forever. */
export function crewName(c: CrewEntity) {
  if (/^plane-captain-f/.test(c.id)) return 'Plane captain'
  if (/^director-f/.test(c.id)) return 'Aircraft director'
  return c.label ?? ROLES[c.role].name
}

function director(tl: Timeline, id: string) {
  const c = tl.crew.find(c => c.id === id)
  return c ? crewName(c) : id
}

function aircraftInfo(tl: Timeline, a: AircraftEntity, t: number): Inspection {
  const s = sampleAircraft(a, t)!
  const track = tl.pattern.find(q => q.aircraftId === a.id)
  const air = track && samplePattern(track, t)
  const inPattern = air && air.leg !== 'none'
  const locatable = s.visible || !!inPattern
  const group = a.event === 1 ? 'Returning flight' : a.event === 2 ? 'Launching flight' : 'Deck reserve'
  let status = states[s.status]
  if (s.status === 'airborne' && inPattern) status = legs[air.leg] + ' · ' + Math.round(air.alt) + ' ft'
  if (s.suspended) status = 'Launch suspended'
  if (s.status === 'airborne' && a.event === 0) status = 'Below deck in the hangar'
  if (s.status === 'manned' && a.event === 1) status = 'Shutting down on the bow'
  const facts: Fact[] = [{ name: 'Now', text: status }]
  if (s.visible) {
    const wing = s.wingSpread === 0 ? 'Folded' : s.wingSpread === 1 ? 'Spread' : a.event === 1 ? 'Folding' : 'Spreading'
    facts.push({ name: 'Wings', text: wing })
    if (s.power || s.suspended) facts.push({ name: 'Power', text: s.rightBurnerOut ? 'Right burner out' : s.power === 2 ? 'Afterburner' : s.power === 1 ? 'Military' : 'Idle' })
    if (a.event === 1 && s.status !== 'parked') facts.push({ name: 'Hook', text: s.hook ? 'Down' : 'Up' })
    if (s.launchBar) facts.push({ name: 'Launch bar', text: 'Down' })
  }
  if (s.director) {
    const next = a.control.find(k => k.t > t)
    facts.push({ name: 'Directing', text: director(tl, s.director), target: s.director })
    if (s.prevDirector) facts.push({ name: 'From', text: director(tl, s.prevDirector), target: s.prevDirector })
    if (next?.director) facts.push({ name: 'Handoff', text: director(tl, next.director) + ' · ' + fmtTime(next.t), target: next.director })
  }
  const next = a.track.find((k, i) => k.t > t && k.t !== a.track[i + 1]?.t &&
    (k.status !== s.status || !!k.suspended !== !!s.suspended))
  if (next) {
    const label = next.suspended ? 'Suspend' : s.suspended ? 'Restart checks' : a.event === 0 ? 'Hangar deck' : states[next.status]
    facts.push({ name: 'Next', text: label + ' · ' + fmtTime(next.t) })
  }
  return {
    title: a.modex + ' · ' + names[a.type],
    summary: a.squadron + ' · ' + group,
    facts, locatable,
  }
}

export function inspect(tl: Timeline, id: string, t: number): Inspection | null {
  const a = tl.aircraft.find(a => a.id === id)
  if (a) return aircraftInfo(tl, a, t)
  const c = tl.crew.find(c => c.id === id)
  if (!c) return null
  const s = sampleCrew(c, t)!
  const info = ROLES[c.role]
  const facts: Fact[] = [{ name: 'Now', text: actionText(c, s.action) }]
  for (const jet of tl.aircraft) {
    const track = jet.control
    const i = track.findIndex((k, i) => k.director === id && k.t <= t && (track[i + 1]?.t ?? Infinity) > t)
    if (i < 0) {
      // The old director is still pointing after the new director takes control.
      const transfer = track.find((k, j) => track[j - 1]?.director === id && k.director && k.t <= t && t - k.t < 3)
      if (transfer?.director) {
        facts.push({ name: 'Passed', text: 'Aircraft ' + jet.modex, target: jet.id })
        facts.push({ name: 'To', text: director(tl, transfer.director), target: transfer.director })
      }
      continue
    }
    facts.push({ name: 'Directing', text: 'Aircraft ' + jet.modex, target: jet.id })
    const from = track[i - 1]?.director
    const to = track[i + 1]
    if (from) facts.push({ name: 'From', text: director(tl, from), target: from })
    if (to?.director) facts.push({ name: 'Handoff', text: director(tl, to.director) + ' · ' + fmtTime(to.t), target: to.director })
  }
  const next = c.track.find((k, i) => k.t > t && k.t !== c.track[i + 1]?.t && k.action !== s.action)
  if (next) facts.push({ name: 'Next', text: actionText(c, next.action) + ' · ' + fmtTime(next.t) })
  return {
    title: crewName(c),
    summary: JERSEY_LABEL[info.jersey] + ' jersey · ' + info.summary,
    facts, locatable: true,
  }
}
