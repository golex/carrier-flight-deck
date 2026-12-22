import assert from 'node:assert/strict'
import test from 'node:test'
import { DECK, foulLineY } from '../src/data/deck.ts'
import { buildFxIndex } from '../src/render/fxIndex.ts'
import { Clock } from '../src/sim/clock.ts'
import { buildTimeline } from '../src/sim/planner/index.ts'
import { RECOVERY, T_GREEN_DECK, T_RECOVERY_COMPLETE } from '../src/sim/planner/scenario.ts'
import { landingAreaAt } from '../src/sim/recovery.ts'
import { sampleAircraft, sampleCrew, sampleEquipment, samplePattern } from '../src/sim/sample.ts'
import { offset } from '../src/sim/track.ts'
import { inspect } from '../src/ui/inspect.ts'
import { Playback } from '../src/ui/playback.ts'
import { buildTour, keyMoments, sceneAt } from '../src/ui/tour.ts'

const tl = buildTimeline()
const normal = buildTimeline(RECOVERY.map(jet => ({ ...jet, hungWire: false })))
const aircraft = (list, id) => list.aircraft.find(a => a.id === id)
const crew = (id, t) => sampleCrew(tl.crew.find(c => c.id === id), t)
const jet = (id, t) => sampleAircraft(aircraft(tl, id), t)
const passes = (list, id) => list.recovery.filter(p => p.id === id)

test('one delayed wire changes 107’s decision at the same scheduled approach', () => {
  const [miss, retry] = passes(tl, '107')
  const [success] = passes(normal, '107')
  assert.equal(miss.decision, success.decision)
  const position = (list, t) => {
    const { x, y, alt } = samplePattern(list.pattern.find(p => p.aircraftId === miss.id), t)
    return { x, y, alt }
  }
  for (let t = miss.decision - 18; t <= miss.decision; t += 0.25) {
    assert.deepEqual(position(tl, t), position(normal, t))
  }
  const half = position(tl, miss.decision)
  const ramp = position(normal, success.touchdown)
  assert.ok(Math.abs(Math.hypot(half.x - ramp.x, half.y - ramp.y) - 0.5) < 1e-6)
  assert.ok(position(normal, miss.decision + 1).alt < half.alt)
  assert.ok(position(tl, miss.decision + 1).alt > half.alt)
  assert.equal(miss.touchdown, success.touchdown)
  assert.equal(miss.kind, 'waveoff')
  assert.equal(miss.blockedBy, '212')
  assert.equal(retry.kind, 'trap')
  assert.equal(success.kind, 'trap')
  assert.equal(passes(normal, '107').length, 1)
  assert.ok(!normal.events.some(e => e.kind === 'waveoff' || e.chapter === 'hung-wire'))
  assert.equal(landingAreaAt(normal, miss.decision).foul, false)
  assert.equal(landingAreaAt(tl, miss.decision).tailClear, false)
  assert.equal(landingAreaAt(tl, miss.decision).wire, 'Retracting')
  assert.equal(landingAreaAt(tl, miss.decision).waveoff.id, '107')
  assert.equal(landingAreaAt(tl, miss.decision - 0.01).waveoff, undefined)
  assert.equal(landingAreaAt(tl, miss.decision - 0.01).incoming.id, '107')
})

test('the signal, flyover, HUD and event log agree on the wave-off instant', () => {
  const miss = tl.recovery.find(p => p.kind === 'waveoff')
  const t = miss.decision
  const fx = buildFxIndex(tl, DECK)
  const pattern = tl.pattern.find(p => p.aircraftId === miss.id)
  assert.equal(crew('lso-1', t - 0.01).action, 'pickle')
  assert.equal(crew('lso-1', t).action, 'wave-off')
  assert.equal(tl.events.find(e => e.kind === 'waveoff').t, t)
  assert.equal(fx.waveoffs.length, 1)
  assert.equal(fx.waveoffs[0].t, t)
  assert.equal(fx.touchdowns.length, 13)
  assert.equal(jet(miss.id, t).status, 'waveoff')
  assert.equal(samplePattern(pattern, t).leg, 'waveoff')
  assert.ok(samplePattern(pattern, miss.touchdown).alt > samplePattern(pattern, t).alt)
  assert.equal(jet(miss.id, miss.touchdown).status, 'waveoff')
  assert.equal(landingAreaAt(tl, t + 5).wire, 'Ready')
  assert.equal(landingAreaAt(tl, t + 5).tailClear, false)
})

test('deck readiness follows tail clearance, actual wire ramps and final signal', () => {
  for (const list of [tl, normal]) {
    for (let t = T_GREEN_DECK; t < T_RECOVERY_COMPLETE; t += 0.25) {
      const state = landingAreaAt(list, t)
      const eq = sampleEquipment(list.equipment, t)
      assert.equal(state.foul, eq.deck === 'foul', String(t))
      if (!state.foul) assert.equal(Math.max(...eq.wire), 0)
    }
    assert.equal(landingAreaAt(list, T_RECOVERY_COMPLETE), null)
    for (const p of list.recovery.filter(p => p.kind === 'trap')) {
      assert.ok(p.green >= p.reset && p.green >= p.tailClear)
      const a = aircraft(list, p.id)
      const clear = t => {
        const s = sampleAircraft(a, t)
        return [-15.25, 15.25].every(y => {
          const corner = offset(s, s.heading, -30, y)
          return corner.y > foulLineY(corner.x)
        })
      }
      assert.equal(clear(p.tailClear - 0.002), false)
      assert.equal(clear(p.tailClear), true)
      assert.equal(sampleEquipment(list.equipment, p.reset).wire[p.wire - 1], 0)
      assert.equal(landingAreaAt(list, p.decision).foul, false)
    }
  }
})

test('all twelve gear-puller signals coincide with the actual transfer of control', () => {
  for (const a of tl.aircraft.filter(a => a.event === 1)) {
    const t = a.control.find(c => c.director === 'fly2-director').t
    assert.equal(crew('gear-puller', t - 0.01).action, 'direct')
    assert.equal(crew('gear-puller', t).action, 'pass')
    assert.equal(jet(a.id, t).prevDirector, 'gear-puller')
    assert.equal(jet(a.id, t).director, 'fly2-director')
    assert.ok(inspect(tl, 'gear-puller', t - 1).facts.some(f => f.target === a.id))
    assert.ok(inspect(tl, a.id, t).facts.some(f => f.target === 'fly2-director'))
    const handoff = inspect(tl, 'gear-puller', t + 0.5).facts
    assert.ok(handoff.some(f => f.name === 'Passed' && f.target === a.id))
    assert.ok(handoff.some(f => f.name === 'To' && f.target === 'fly2-director'))
    if (a.id === '203') assert.equal(tl.events.find(e => e.chapter === 'handoff').t, t)
  }
})

test('one director controls at most one jet, including when a pilot waits in the side hold', () => {
  for (const list of [tl, normal]) {
    const busyUntil = new Map()
    const assignments = list.aircraft.flatMap(a => a.control.map((c, i) => ({
      ...c, id: a.id, end: a.control[i + 1]?.t ?? list.duration,
    }))).sort((a, b) => a.t - b.t)
    for (const c of assignments) {
      if (!c.director) continue
      const person = list.crew.find(person => person.id === c.director)
      assert.ok(person)
      if (person.role === 'director') {
        assert.equal(sampleCrew(person, c.t + 0.01).action, 'direct', c.director + ' receiving ' + c.id)
      }
      assert.ok((busyUntil.get(c.director) ?? 0) <= c.t, c.director + ' already busy when taking ' + c.id)
      busyUntil.set(c.director, c.end)
    }
    const entry = list.events.find(e => e.chapter === 'side-hold')
    assert.equal(sampleAircraft(aircraft(list, entry.aircraftId), entry.t).director, 'side-director')
    assert.equal(sampleCrew(list.crew.find(c => c.id === 'fly2-director'), entry.t).action, 'pass')
  }
})

test('both arrival orders park the bow and complete servicing before the end message', () => {
  for (const list of [tl, normal]) {
    const arrivals = list.aircraft.filter(a => a.event === 1)
    const ready = list.events.find(e => e.narration === 'cycle-end').t
    const parked = list.events.find(e => e.narration === 'recovery-complete').t
    assert.equal(list.recovery.filter(p => p.kind === 'trap').length, 12)
    assert.equal(new Set(list.crew.map(c => c.id)).size, list.crew.length)
    for (const a of arrivals) {
      assert.equal(sampleAircraft(a, parked).status, 'parked')
      assert.equal(sampleAircraft(a, ready).status, 'parked')
      assert.ok(a.track.some(k => k.status === 'towed' && k.t > parked && k.t < ready))
      assert.ok(a.track.every(k => k.t <= list.duration))
    }
    for (const c of list.crew) {
      assert.ok(!['arm', 'fuel', 'chain', 'chock'].includes(sampleCrew(c, ready).action))
      assert.ok(c.track.at(-1).t <= list.duration, c.id + ' has an action beyond the end of the cycle')
    }
  }
})

test('tour follows events through slow motion, seeks, pauses and a guided rewind', () => {
  const clock = new Clock(tl.duration)
  const views = []
  const playback = new Playback(tl, clock, v => views.push(v))
  playback.manualSpeedTo(8)
  playback.guide(true)
  playback.seek(300)
  assert.equal(clock.speed, 0.25)
  assert.equal(playback.scene.subject, '211')
  playback.rewind()
  assert.equal(clock.t, 290)
  assert.equal(clock.speed, 1)
  for (let i = 0; i < 110; i++) playback.tick(0.1)
  assert.equal(clock.t, 300)
  assert.equal(clock.playing, false)
  assert.equal(clock.speed, 0.25)
  playback.seek(1285)
  assert.equal(playback.scene.subject, '107')
  playback.guide(false)
  assert.equal(clock.speed, 8)
  playback.event(tl.events.find(e => e.kind === 'bolter'), true)
  assert.equal(clock.t, 1196)
  assert.equal(clock.playing, true)
  assert.equal(clock.speed, 1)
  assert.ok(views.length > 2)
  for (let i = 0; i < 110; i++) playback.tick(0.1)
  assert.equal(clock.speed, 8)
})

test('chapters are ordered, inspectable and anchored to the event log', () => {
  const scenes = buildTour(tl)
  assert.equal(sceneAt(scenes, 900).speed, 0.25)
  assert.equal(sceneAt(scenes, 661).subject, '310')
  assert.equal(sceneAt(scenes, 1200).speed, 0.5)
  for (const [i, s] of scenes.entries()) {
    assert.ok(i === 0 || scenes[i - 1].start < s.start)
    assert.ok(s.start < tl.duration)
    if (s.subject) assert.ok(inspect(tl, s.subject, s.start))
  }
  for (const label of ['Suspend', 'Bolter', 'Hung wire', 'Wave-off', 'Elevator', 'First tow']) {
    assert.ok(keyMoments(tl).some(m => m.label === label && tl.events.includes(m.event)))
  }
})

test('the full tour visits every scene, ends at the ready deck and restarts', () => {
  const clock = new Clock(tl.duration)
  const playback = new Playback(tl, clock, () => {})
  playback.guide(true)
  playback.toggle()
  const seen = []
  for (let i = 0; i < 30000 && clock.playing; i++) {
    playback.tick(i % 3 === 0 ? 0.1 : 1 / 30)
    if (seen.at(-1) !== playback.scene.title) seen.push(playback.scene.title)
  }
  assert.deepEqual(seen, buildTour(tl).map(s => s.title))
  assert.equal(clock.t, tl.duration)
  assert.equal(clock.playing, false)
  playback.toggle()
  assert.equal(clock.t, 0)
  assert.equal(playback.scene.start, 0)
})
