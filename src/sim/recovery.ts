import type { Pose } from '../data/deckTypes'
import { offset } from './track'
import type { RecoveryPass, Timeline } from './types'
import { T_GREEN_DECK, T_RECOVERY_COMPLETE } from './planner/scenario'

// All aircraft in this cycle use the same 30.5 ft folded span and hook position.
export const HALF_FOLDED = 15.25
export const HOOK_AFT = 30
export function tailCorners(p: Pose) {
  return [offset(p, p.heading, -HOOK_AFT, -HALF_FOLDED), offset(p, p.heading, -HOOK_AFT, HALF_FOLDED)]
}

type Trap = Extract<RecoveryPass, { kind: 'trap' }>
type Miss = Extract<RecoveryPass, { kind: 'waveoff' }>

export interface LandingArea {
  foul: boolean
  trap?: Trap
  bolter?: string
  waveoff?: Miss
  incoming?: RecoveryPass
  tailClear: boolean
  wire: 'Ready' | 'Running out' | 'Engaged' | 'Hung' | 'Released' | 'Retracting'
}

/** Both the panel and the chart read the planner's intervals. No timers to reset on a seek. */
export function landingAreaAt(tl: Timeline, t: number): LandingArea | null {
  if (t < T_GREEN_DECK || t >= T_RECOVERY_COMPLETE) return null
  const state: LandingArea = { foul: false, tailClear: true, wire: 'Ready' }
  for (const p of tl.recovery) {
    if (p.kind === 'waveoff' && t >= p.decision) {
      if (t < p.touchdown + WAVEOFF_EXIT_S) state.waveoff = p
    } else if (t < p.touchdown) {
      state.incoming ??= p
    } else if (p.kind !== 'waveoff' && t < p.green) {
      state.foul = true
      if (p.kind === 'bolter') {
        state.bolter = p.id
      } else {
        state.trap = p
        state.tailClear = t >= p.tailClear
        if (t >= p.engage && t < p.reset) {
          if (t >= p.retract) state.wire = 'Retracting'
          else if (t >= p.wireClear) state.wire = 'Released'
          else if (p.hungAt !== undefined && t >= p.hungAt) state.wire = 'Hung'
          else state.wire = t < p.engage + WIRE_RUN_S ? 'Running out' : 'Engaged'
        }
      }
    }
  }
  return state
}

export const WIRE_RUN_S = 1.6
export const WAVEOFF_EXIT_S = 3.5
