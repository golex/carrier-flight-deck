import type { SimEvent, Timeline, Vec2 } from '../sim/types'

export type View = string | { centre: Vec2; width: number; height: number }

export interface Scene {
  start: number
  title: string
  caption: string
  view: View
  speed: number
  subject?: string
}

const close = (centre: Vec2, width = 220, height = 130): View => ({ centre, width, height })
const wires = close({ x: 380, y: -38 }, 760, 220)
const exit = close({ x: 590, y: -50 }, 265, 175)

export function eventView(e: SimEvent): View {
  if (e.kind === 'trap' || e.kind === 'bolter' || e.kind === 'waveoff') return wires
  if (e.chapter === 'tow') return 'bow'
  if (e.kind === 'cat' && e.focus) return close({ x: e.focus.x + 135, y: e.focus.y }, 440, 180)
  if (e.focus) return close(e.focus)
  return 'deck'
}

/** A sparse camera script. Times follow the event log, including conditional go-arounds. */
export function buildTour(tl: Timeline): Scene[] {
  const scenes: Scene[] = []
  function add(start: number, view: View, speed: number, title: string, caption: string, subject?: string) {
    scenes.push({ start, view, speed, title, caption, subject })
  }
  add(0, 'deck', 2, 'Meet the flight deck', 'The bow points right. Each coloured dot is a person. Watch the crews gather around the aircraft that will fly first.')
  for (const e of tl.events) {
    const { t, aircraftId: id } = e
    const view = eventView(e)
    switch (e.chapter ?? e.narration) {
      case 'start-go':
        add(t, 'bow', 4, 'Start the engines', 'Look for the brown shirts at the noses of the jets. The blue shirts will remove chains and chocks before the jets move.')
        add(t + 65, 'deck', 8, 'Make a path', 'Follow 211 on the starboard edge. Yellow shirts guide it out of its parking spot toward the first bow catapult.', '211')
        break
      case 'two-minutes':
        add(t, close({ x: 725, y: 65 }), 4, 'A chain of hand signals', 'Watch the weight board, then the yellow director. The green cone shows who has the pilot’s attention.', '211')
        break
      case 'tension':
        add(t - 10, view, 2, 'Take tension', 'Green shirts check the connection under the nose. Watch the director point to the shooter, passing control of 211.', id)
        add(t + 19, view, 1, 'Return the salute', 'The pilot salutes. The shooter returns it, checks the crew and points down the track.', id)
        break
      case 'first-shot':
        add(t - 2, view, 0.25, 'The first shot', 'Look to the deck edge for the final signal. The tanker accelerates down the track in about two seconds.', id)
        add(t + 3, 'deck', 4, 'Four catapults, two shooters', 'Look from the bow to the angled waist. While one jet launches, other crews are already setting up the next shots.')
        add(t + 64, 'deck', 8, 'Watch the queues', 'Each deflector shields the waiting jet from exhaust. Watch it lower to let the queue advance.')
        break
      case 'suspend':
        add(t - 12, view, 1, 'Watch both engines', 'Look at the two exhausts on 310. The final checkers stand on opposite sides of the jet.', id)
        add(t, view, 1, 'Suspend the launch', 'The right burner failed. A checker crosses both arms. The pilot holds power until the crew releases tension.', id)
        add(t + 13, view, 4, 'Reset Cat 3', 'The blast deflector stays up. The crew must check the aircraft again before the shooter can take it back.', id)
        break
      case 'retry':
        add(t, view, 2, 'Try again', 'The director hands 310 back to the shooter. This time both burners light before the final salute.', id)
        break
      case 'waist-clear':
        add(t + 24, 'waist', 1, 'One last launch', 'The last jet leaves the waist. These two catapult tracks cross the landing area.', '310')
        add(t + 33, 'deck', 4, 'Change the deck over', 'The deflectors come down. The crews clear the angled strip and the arresting gear teams take their stations.')
        break
      case 'green-deck':
        add(t, 'pattern', 4, 'Bring them home', 'The previous flight is returning. Follow the first jet around the left-hand pattern and onto the angled approach.', '203')
        break
      case 'first-trap':
        add(t - 16, wires, 2, 'On final approach', 'Look left of the stern. The hook beneath 203 will reach the wires just after touchdown.', id)
        add(t - 1, wires, 0.25, 'Catch the wire', 'Watch the third wire form a V. The hook pulls it forward as the aircraft slows to a stop.', id)
        add(t + 3, exit, 1, 'Free the hook', 'The hook runner checks the wire. The yellow gear puller signals the turn toward the striped foul line.', id)
        break
      case 'handoff':
        add(t - 4, exit, 1, 'Pass control to Fly 2', 'Look for the pointing arm. The green cone swings from the gear puller to the next director as the wings fold.', id)
        add(t + 3, exit, 1, 'Watch the tail', 'The pilot has a new director, but part of the aircraft still crosses the stripe. The next jet needs the entire landing area clear.', id)
        break
      case 'release':
        add(t, 'deck', 4, 'Clear for the next jet', 'The wire is back and the tail is clear. Watch the recovery rhythm repeat while aircraft park on the bow.')
        add(t + 95, 'bow', 8, 'Pack the bow', 'Jets turn in the empty space behind their rows. Tractors push them the last few feet into tight spots.')
        break
      case 'bolter':
        add(t - 18, wires, 2, 'Watch the hook', 'Compare this approach with the first trap. Look for the wire stretching forward.', id)
        add(t, wires, 0.5, 'A bolter', '304 touches down but misses the wires. The engines are already at power, so it flies straight off the angle.', id)
        add(t + 6, 'deck', 4, 'Back into the pattern', '304 circles back for another attempt. With no wire to reset, the landing area clears quickly.')
        break
      case 'hung-wire':
        add(t - 12, wires, 1, 'Another recovery', 'Watch 212 take the wire. Look for the green shirts running in once the jet stops.', id)
        add(t, exit, 1, 'The wire hangs up', 'A second hook runner joins the first. Watch the wire and the tail separately as the next aircraft approaches.', id)
        break
      case 'waveoff':
        add(t - 5, wires, 1, 'Is the deck clear?', 'The next jet is nearing its decision point. Look at the striped line and check the landing area readout.')
        add(t, wires, 1, 'Wave off', 'The deck is still foul. The landing signal officer switches on the red lights, and ' + id + ' climbs away without touching down.', id)
        add(t + 19, 'deck', 8, 'Two different go-arounds', 'The bolter touched down. The wave-off never did. Both jets come back for another pass.')
        break
      case 'side-hold':
        add(t - 3, close({ x: 685, y: 25 }, 270, 180), 2, 'Leave a route through', 'Watch ' + id + ' turn toward the side hold. Its director keeps it out of the lane so the next jet can park one row farther forward.', id)
        add(t + 23, 'bow', 6, 'Fill the forward row first', 'Watch the next arrival pass the waiting jet. Once there is room to turn, the bow director can bring the waiting aircraft forward.')
        break
      case 'tanker-last':
        add(t - 10, wires, 2, 'Last aboard', 'The tanker from the previous flight lands last. A different tanker launched first in this cycle.', id)
        add(t + 23, 'bow', 4, 'Make room on the bow', 'The final arrivals still need directors, tractors and tie-down crews after the landing area closes.')
        break
      case 'respot':
        add(t, 'deck', 4, 'Rearrange the deck', 'The next launch needs the bow clear again. Watch the tractors approach from their parking area.')
        break
      case 'elevator':
        add(t - 6, view, 2, 'Down to the hangar', 'Elevator 2 takes 202 below. The tow crews need this route clear before they move the bow pack.', id)
        add(t + 28, 'bow', 4, 'Assemble the tow teams', 'The plane captain rides the brakes. Blue shirts walk the wingtips while a yellow shirt leads the tractor.')
        break
      case 'tow':
        if (id === '201') {
          add(t - 6, view, 2, 'Peel off the back row', 'Follow 201 as it leaves the bow. Several teams can work at once, but they share a narrow route.', id)
          add(t + 28, 'deck', 8, 'One lane, many crews', 'Watch the staggered departures. Each team needs room to swing its aircraft into a new spot.')
        }
        break
      case 'fuel':
        add(t - 5, view, 2, 'Fuel the parked jets', 'Look for the purple shirts. One works at the aircraft while a partner tends the deck-edge station.', id)
        break
      case 'reload':
        add(t, view, 4, 'Prepare for the next flight', 'The red shirts load ordnance. Other crews continue towing and servicing nearby jets.', id)
        add(t + 43, 'deck', 8, 'Rebuild the launch spot', 'Watch the bow empty as the stern and sides fill. The last teams secure each jet and finish servicing.')
        break
      case 'cycle-end':
        add(t, 'deck', 2, 'Ready for the next cycle', 'The bow catapults are clear again. The aircraft that just landed are now in position for the next launch.')
        break
    }
  }
  return scenes.sort((a, b) => a.start - b.start)
}

export function sceneAt(scenes: readonly Scene[], t: number): Scene {
  let i = scenes.length - 1
  while (i > 0 && scenes[i]!.start > t) i--
  return scenes[i]!
}

const labels: Record<string, string> = {
  'first-shot': 'First shot', suspend: 'Suspend', retry: 'Retry', 'green-deck': 'Green deck',
  'first-trap': 'First trap', handoff: 'Handoff', bolter: 'Bolter', 'hung-wire': 'Hung wire', waveoff: 'Wave-off',
  'side-hold': 'Side hold', 'tanker-last': 'Last trap', elevator: 'Elevator', tow: 'First tow', fuel: 'Fuel', 'cycle-end': 'Ready',
}

export function keyMoments(tl: Timeline) {
  const moments: { event: SimEvent; label: string }[] = []
  for (const event of tl.events) {
    const label = labels[event.chapter ?? event.narration ?? '']
    if (label && !moments.some(m => m.label === label)) moments.push({ event, label })
  }
  return moments
}
