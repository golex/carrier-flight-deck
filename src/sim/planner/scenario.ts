import type { AircraftType } from '../types'

/**
 * The scenario: one day Case I cycle on a 1+30 schedule, built from §6.2 of
 * docs/research/00-DOMAIN-REFERENCE.md. Event N launches 12 jets off all four catapults,
 * the waist is secured, Event N-1 recovers 12 jets (with one bolter and one foul-deck
 * wave-off), then the deck is respotted for Event N+1.
 *
 * All times are simulation seconds from the start of the scenario.
 */

/** first catapult shot */
export const T_FIRST_SHOT = 300
/** "Start the go": engines start */
export const T_START_GO = 20

export interface LaunchSlot {
  /** parking slot id in data/deck.ts (launch spot) */
  slot: string
  cat: 1 | 2 | 3 | 4
  /** shot time offset from T_FIRST_SHOT, seconds */
  shotOffset: number
  type: AircraftType
  modex: string
  squadron: string
  tanker?: boolean
  armed?: boolean
  /** The first attempt is suspended and the jet is re-run 100 seconds later. */
  suspend?: boolean
  /** route via these poses (slot -> via -> queue) */
  via?: { x: number; y: number; heading: number }[]
}

/**
 * Planned shots (mm:ss after the first shot), following the reference cycle:
 *   Cat 1: 0:00 (tanker), 1:40, 5:40     Cat 4: 0:20, 2:05, 5:00
 *   Cat 2: 0:50, 2:40, 4:20              Cat 3: 1:30 (held until the cat 4 shot has gone, §1.14), 3:30, 6:10 suspended → 7:50
 *   The corral jets go CO2 first so 207 can spread at the cat 1 holding node with CO2 empty.
 * Feed order respects the deck: stern and waist jets (inside the landing area) go first off
 * the waist cats, and El 1 stays empty because the cat 1 queue slot overlies it.
 */
// via points keep the El 4 jets (312, 111) clear of the parked 307 on E4B and steer 207 out of the corral past
// SP4 and CO2; checked with a footprint-overlap sweep over the launch.
export const LAUNCHERS: LaunchSlot[] = [
  { slot: 'PT1', cat: 1, shotOffset: 0, type: 'FA18E', modex: '211', squadron: 'VFA-11', tanker: true },
  { slot: 'FI1', cat: 4, shotOffset: 20, type: 'FA18F', modex: '103', squadron: 'VFA-103', armed: true },
  { slot: 'SP2', cat: 2, shotOffset: 50, type: 'FA18E', modex: '305', squadron: 'VFA-31' },
  { slot: 'FT2', cat: 3, shotOffset: 90, type: 'EA18G', modex: '501', squadron: 'VAQ-137' },
  { slot: 'PT2', cat: 1, shotOffset: 100, type: 'FA18E', modex: '204', squadron: 'VFA-11', armed: true },
  { slot: 'FT1', cat: 4, shotOffset: 125, type: 'FA18E', modex: '312', squadron: 'VFA-31', via: [{ x: 170, y: -45, heading: 0 }, { x: 235, y: -48, heading: -30 }] },
  { slot: 'SP3', cat: 2, shotOffset: 160, type: 'FA18F', modex: '106', squadron: 'VFA-103', armed: true },
  { slot: 'FT3', cat: 3, shotOffset: 210, type: 'FA18E', modex: '301', squadron: 'VFA-31' },
  { slot: 'CO1', cat: 1, shotOffset: 340, type: 'FA18E', modex: '207', squadron: 'VFA-11', via: [{ x: 558, y: 62, heading: -30 }] },
  { slot: 'E4A', cat: 4, shotOffset: 300, type: 'FA18F', modex: '111', squadron: 'VFA-103', via: [{ x: 163, y: -45, heading: 60 }, { x: 235, y: -48, heading: -30 }] },
  { slot: 'CO2', cat: 2, shotOffset: 260, type: 'EA18G', modex: '504', squadron: 'VAQ-137' },
  { slot: 'E3A', cat: 3, shotOffset: 470, type: 'FA18E', modex: '310', squadron: 'VFA-31', suspend: true, armed: true },
]

/** Jets that stay parked through the launch and recovery (down for maintenance, spares). */
export const PARKED: { slot: string; type: AircraftType; modex: string; squadron: string }[] = [
  { slot: 'E2A', type: 'FA18E', modex: '202', squadron: 'VFA-11' },
  { slot: 'E2B', type: 'FA18F', modex: '112', squadron: 'VFA-103' },
  { slot: 'HH1', type: 'EA18G', modex: '503', squadron: 'VAQ-137' },
  { slot: 'E3B', type: 'FA18E', modex: '313', squadron: 'VFA-31' },
  { slot: 'PA1', type: 'FA18E', modex: '214', squadron: 'VFA-11' },
  { slot: 'PA2', type: 'FA18F', modex: '114', squadron: 'VFA-103' },
  { slot: 'E4B', type: 'FA18E', modex: '307', squadron: 'VFA-31' },
  { slot: 'SP4', type: 'FA18E', modex: '210', squadron: 'VFA-11' },
  { slot: 'SP5', type: 'FA18F', modex: '110', squadron: 'VFA-103' },
]

/** Assign parking by actual trap order. B4C waits to let B3C fill first. */
export const BOW_SLOTS = ['B1S', 'B1P', 'B2S', 'B2C', 'B2P', 'B3S', 'B3P', 'B4C', 'B3C', 'B4S', 'B4P', 'B5S']

export interface RecoveryJet {
  type: AircraftType
  modex: string
  squadron: string
  /** planned touchdown time (sim seconds) of the FIRST pass */
  touchdown: number
  /** wire caught on the successful pass (1-4) */
  wire: 1 | 2 | 3 | 4
  /** A skipped hook is scripted. Whether the deck is clear is evaluated at each approach. */
  missesWire?: boolean
  /** touchdown time of the second pass if the first failed */
  secondPass?: number
  /** the hook runner finds a hung wire: extra seconds in the wires */
  hungWire?: boolean
  armed?: boolean
  tanker?: boolean
}

/**
 * Last waist shot at 770; waist secured and deck green by about 835. First trap at 900.
 * The gaps are sized so the narration clips fit at the default 4x playback: a clip of d seconds
 * needs 4d simulation seconds before the next narrated event (see tools/narration.json).
 */
export const T_GREEN_DECK = 835
export const T_FIRST_TRAP = 900
const TRAP_INTERVAL = 50
/** touchdown of the last jet (the recovery tanker) */
export const T_LAST_TRAP = T_FIRST_TRAP + 13 * TRAP_INTERVAL

/** Event N-1: 11 jets plus the previous recovery tanker, which lands last. */
export const RECOVERY: RecoveryJet[] = [
  { type: 'FA18E', modex: '203', squadron: 'VFA-11', touchdown: T_FIRST_TRAP, wire: 3 },
  { type: 'FA18F', modex: '102', squadron: 'VFA-103', touchdown: T_FIRST_TRAP + TRAP_INTERVAL, wire: 3, armed: true },
  { type: 'FA18E', modex: '302', squadron: 'VFA-31', touchdown: T_FIRST_TRAP + 2 * TRAP_INTERVAL, wire: 2 },
  { type: 'EA18G', modex: '502', squadron: 'VAQ-137', touchdown: T_FIRST_TRAP + 3 * TRAP_INTERVAL, wire: 3 },
  { type: 'FA18E', modex: '206', squadron: 'VFA-11', touchdown: T_FIRST_TRAP + 4 * TRAP_INTERVAL, wire: 4, armed: true },
  { type: 'FA18F', modex: '105', squadron: 'VFA-103', touchdown: T_FIRST_TRAP + 5 * TRAP_INTERVAL, wire: 3 },
  // 304 misses the wires on its first attempt
  { type: 'FA18E', modex: '304', squadron: 'VFA-31', touchdown: T_FIRST_TRAP + 6 * TRAP_INTERVAL, wire: 3, missesWire: true, secondPass: T_FIRST_TRAP + 10 * TRAP_INTERVAL },
  { type: 'FA18E', modex: '212', squadron: 'VFA-11', touchdown: T_FIRST_TRAP + 7 * TRAP_INTERVAL, wire: 3, hungWire: true },
  // 107 has a reserved return slot only if the preceding trap still blocks its approach
  { type: 'FA18F', modex: '107', squadron: 'VFA-103', touchdown: T_FIRST_TRAP + 8 * TRAP_INTERVAL, wire: 2, secondPass: T_FIRST_TRAP + 11 * TRAP_INTERVAL, armed: true },
  { type: 'FA18E', modex: '303', squadron: 'VFA-31', touchdown: T_FIRST_TRAP + 9 * TRAP_INTERVAL, wire: 3 },
  { type: 'EA18G', modex: '505', squadron: 'VAQ-137', touchdown: T_FIRST_TRAP + 12 * TRAP_INTERVAL, wire: 3 },
  { type: 'FA18E', modex: '201', squadron: 'VFA-11', touchdown: T_FIRST_TRAP + 13 * TRAP_INTERVAL, wire: 3, tanker: true },
]

/** Last trap at 1550; the Boss calls "recovery complete" once it is clear of the landing area. The last jet is still taxiing at that point. */
export const T_RECOVERY_COMPLETE = T_LAST_TRAP + 45
export const T_RESPOT_START = 1600
/** the tractor briefing follows the initial respot plan */
export const T_RESPOT_NARRATION = T_RECOVERY_COMPLETE + 70
/** End of the scenario: the deck is respotted for Event N+1 and the cycle would repeat. */
export const T_END = 2520

export const PHASES = [
  { id: 'prelaunch' as const, title: 'Man up and start', blurb: 'Plane captains start the jets, blue shirts pull chains and chocks, and the yellow shirts begin walking the launchers toward the catapults.', tStart: 0, tEnd: T_FIRST_SHOT },
  { id: 'launch' as const, title: 'Launch', blurb: 'The recovery tanker goes first. One shooter works the bow pair and another works the waist. They usually alternate cats, but Pri-Fly can change the order.', tStart: T_FIRST_SHOT, tEnd: 770 },
  { id: 'respot-recovery' as const, title: 'Clear the landing area', blurb: 'The waist catapults are secured, the arresting gear is set and manned, and the Air Boss turns the deck green.', tStart: 770, tEnd: T_FIRST_TRAP - 20 },
  { id: 'recovery' as const, title: 'Recovery', blurb: 'Watch the tail cross the striped foul line. The next jet needs a clear landing area and a reset wire by the time it reaches the decision point.', tStart: T_FIRST_TRAP - 20, tEnd: T_RESPOT_START },
  { id: 'respot-launch' as const, title: 'Respot', blurb: 'Tractors tow the recovered jets off the bow into the launch spot for the next event while they are fuelled and armed.', tStart: T_RESPOT_START, tEnd: T_END },
]
