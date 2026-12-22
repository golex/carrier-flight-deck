import { recoveryCloseup } from '../render/landing'
import { fmtTime } from '../sim/clock'
import { buildTimeline } from '../sim/planner/index'
import { RECOVERY } from '../sim/planner/scenario'
import type { Timeline } from '../sim/types'
import { playbackDialog } from './dialog'
import type { Playback } from './playback'

/** Only run the alternative plan if the viewer asks for it. The main timeline stays untouched. */
export function mountComparison(root: HTMLElement, button: HTMLButtonElement, playback: Playback) {
  const { tl } = playback
  const miss = tl.recovery.find(p => p.kind === 'waveoff')
  button.hidden = true
  if (!miss) return () => {}
  const { id, blockedBy, decision } = miss
  const blocker = tl.recovery.find(p => p.id === blockedBy && p.kind === 'trap')
  if (blocker?.kind !== 'trap' || !blocker.hungAt) return () => {}
  const retry = tl.recovery.find(p => p.id === id && p.touchdown > miss.touchdown)
  const start = blocker.touchdown + 3

  const dialog = document.createElement('dialog')
  dialog.className = 'comparison'
  dialog.setAttribute('aria-labelledby', 'comparison-title')
  dialog.innerHTML = `
    <div class="dialog-head">
      <h2 id="comparison-title">Why wave off ${id}?</h2>
      <button aria-label="Close comparison">×</button>
    </div>
    <p>At ${fmtTime(decision)}, ${id} is half a mile out. Drag the slider back to see how a delay at ${blockedBy}’s hook keeps the deck foul.</p>
    <div class="compare-scenes"></div>
    <div class="compare-time">
      <output class="mono" for="compare-slider"></output>
      <input type="range" id="compare-slider" aria-label="Time in both recoveries"
        min="${start}" max="${decision}" step="0.1" value="${decision}">
    </div>
    <div class="compare-jumps">
      <button class="text-link">${blockedBy} stops</button>
      <button class="text-link">${id} reaches half a mile</button>
    </div>
  `
  root.append(dialog)
  const modal = playbackDialog(dialog, playback)
  const slider = dialog.querySelector('input')!
  const output = dialog.querySelector('output')!
  const jumps = dialog.querySelectorAll<HTMLButtonElement>('.compare-jumps button')
  const frames: ((t: number) => void)[] = []

  function addRun(run: Timeline, title: string) {
    const pass = run.recovery.find(p => p.id === blockedBy && p.kind === 'trap')
    const inbound = run.recovery.find(p => p.id === id && p.decision === decision)
    if (pass?.kind !== 'trap' || !inbound) return
    const section = document.createElement('section')
    const difference = Math.round(Math.abs(pass.green - decision))
    const result = inbound.kind === 'waveoff' ? 'goes around' : 'lands'
    section.innerHTML = `
      <h3>${title}</h3>
      <canvas aria-label="Aircraft ${blockedBy} and the foul line"></canvas>
      <div class="wire-status"></div>
      <p>Deck green ${difference} s ${pass.green > decision ? 'late' : 'early'}. <strong>${id} ${result}.</strong></p>
    `
    dialog.querySelector('.compare-scenes')!.append(section)
    const draw = recoveryCloseup(section.querySelector('canvas')!, run, blockedBy)
    const status = section.querySelector('.wire-status')!
    frames.push(t => {
      const area = draw(t)
      status.classList.toggle('foul', area.foul)
      status.textContent = area.tailClear && area.foul && area.wire === 'Ready'
        ? 'Tail clear · awaiting the signal'
        : 'Wire ' + area.wire.toLowerCase() + ' · ' + (area.tailClear ? 'tail clear' : 'tail across line')
    })
  }
  function render(t: number) {
    slider.value = String(t)
    output.value = fmtTime(t)
    slider.setAttribute('aria-valuetext', output.value)
    frames.forEach(draw => draw(t))
  }
  slider.oninput = () => render(slider.valueAsNumber)
  jumps[0]!.onclick = () => render(start)
  jumps[1]!.onclick = () => render(decision)
  button.textContent = 'Why wave off ' + id + '? Compare releases →'
  button.onclick = () => {
    modal.open()
    if (!frames.length) {
      addRun(tl, 'Hung wire')
      const normal = buildTimeline(RECOVERY.map(r => r.modex === blockedBy ? { ...r, hungWire: false } : r))
      addRun(normal, 'Normal release')
    }
    render(decision)
  }
  return (t: number) => { button.hidden = t < decision || t >= (retry?.touchdown ?? tl.duration) }
}
