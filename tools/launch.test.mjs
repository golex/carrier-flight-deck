import assert from 'node:assert/strict'
import test from 'node:test'
import { DECK } from '../src/data/deck.ts'
import { buildTimeline } from '../src/sim/planner/index.ts'
import { LAUNCHERS, T_FIRST_SHOT } from '../src/sim/planner/scenario.ts'
import { sampleAircraft, sampleCrew, sampleEquipment } from '../src/sim/sample.ts'
import { buildFxIndex, catStatusAt } from '../src/render/fxIndex.ts'

const timeline = buildTimeline()
const fx = buildFxIndex(timeline, DECK)
const equipment = t => sampleEquipment(timeline.equipment, t)
const action = (id, t) => sampleCrew(timeline.crew.find(c => c.id === id), t).action
const jet = (id, t) => sampleAircraft(timeline.aircraft.find(a => a.id === id), t)

test('all twelve shots keep their slots and follow the deck-edge signal sequence', () => {
  assert.equal(fx.shots.length, 12)
  for (const { modex, cat, shotOffset } of LAUNCHERS) {
    const t = T_FIRST_SHOT + shotOffset
    const pair = cat <= 2 ? 'bow' : 'waist'
    const shooter = pair + '-shooter'
    const edge = 'cat' + cat + '-deckedge'
    assert.ok(fx.shots.some(s => s.t === t && s.cat === cat && s.id === modex))
    const approach = timeline.aircraft.find(a => a.id === modex).control.find(c => c.director === 'cat' + cat + '-director')
    const board = timeline.crew.find(c => c.id === 'cat' + cat + '-weight')
    assert.ok(board.track.some(k => k.action === 'weight-board' && k.t < approach.t && k.t >= approach.t - 40))
    assert.equal(equipment(t - 32).jbd[cat - 1], 1)
    assert.equal(action(pair + '-safety', t - 32), 'clear')
    assert.equal(action(edge, t - 32), 'direct')
    assert.equal(action(shooter, t - 30), 'take-tension')
    assert.equal(jet(modex, t - 28).director, 'cat' + cat + '-director')
    assert.equal(action('cat' + cat + '-tspo', t - 27), 'check')
    assert.equal(jet(modex, t - 20).director, shooter)
    assert.equal(action(shooter, t - 20), 'hands-up')
    assert.equal(jet(modex, t - 18).power, 1)
    assert.equal(jet(modex, t - 8).status, 'salute')
    assert.equal(action(shooter, t - 7), 'salute')
    assert.equal(action(edge, t - 5), 'hands-up')
    assert.equal(action(pair + '-centerdeck', t - 5), 'thumbs-up')
    for (const role of ['tspo', 'checker-a', 'checker-b']) {
      assert.equal(action('cat' + cat + '-' + role, t - 5), 'thumbs-up')
    }
    assert.equal(action(shooter, t - 2), 'signal-launch')
    assert.equal(action(edge, t - 1), 'watch')
    assert.equal(action(edge, t), 'signal-launch')
    assert.equal(jet(modex, t).director, null)
  }
})

test('the cat 3 suspend holds the deflector up and requires a fresh handoff', () => {
  const aircraft = timeline.aircraft.find(a => a.id === '310')
  const status = t => catStatusAt(fx, [{ a: aircraft, s: jet('310', t) }], equipment(t), t, 3)
  assert.equal(jet('310', 655).rightBurnerOut, true)
  assert.equal(status(655).word, 'TENSION')
  assert.equal(action('cat3-checker-a', 661), 'wave-off')
  assert.equal(jet('310', 670).power, 2)
  assert.equal(jet('310', 672).power, 0)
  assert.equal(jet('310', 680).director, 'cat3-director')
  for (let t = 642; t < 770; t++) {
    assert.equal(equipment(t).jbd[2], 1)
    if (t >= 661 && t < 725) assert.deepEqual(status(t), { word: 'SUSPEND', countdown: null })
  }
  assert.equal(status(725).word, 'SPOT')
  assert.equal(jet('310', 764).rightBurnerOut, false)
  assert.equal(status(764).word, 'FINAL')
  assert.equal(equipment(775).jbd[2], 0)
})
