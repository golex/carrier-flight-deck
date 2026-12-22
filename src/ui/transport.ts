import { fmtTime } from '../sim/clock'
import type { SimEvent } from '../sim/types'
import { playbackDialog } from './dialog'
import { keyMoments } from './tour'
import type { Playback } from './playback'

const playIcon = '<path d="M6 4v16l14-8z" fill="currentColor"/>'
const pauseIcon = '<path d="M6 4h4v16H6zM14 4h4v16h-4z" fill="currentColor"/>'

export function icon(markup: string) {
  return '<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.7">' + markup + '</svg>'
}

export function mountTransport(
  playback: Playback,
  onGuide: () => void,
  showEvent: (e: SimEvent, play: boolean) => void,
) {
  const { clock, tl } = playback
  const bar = document.createElement('div')
  bar.className = 'transport'
  bar.innerHTML = `
    <div class="timeline">
      <div class="scrub" tabindex="0" role="slider" aria-label="Timeline" aria-valuemin="0" aria-valuemax="${tl.duration}">
        <div class="progress"></div><div class="playhead"></div>
      </div>
      <div class="markers"></div>
    </div>
    <div class="controls">
      <button class="btn-play" aria-label="Play" title="Play or pause (Space)"></button>
      <button class="rewind" aria-label="Replay last 10 seconds" title="Replay last 10 seconds (R)">
        ${icon('<path d="M6 5a10 10 0 1 1-3.5 9M6 1v5H1"/><path d="M7 11l2-1v6m4-4a2 2 0 0 1 4 0v2a2 2 0 0 1-4 0z"/>')}
      </button>
      <button class="next" aria-label="Next event" title="Next event (N)">
        ${icon('<path d="M5 5v14l10-7z" fill="currentColor"/><path d="M19 5v14"/>')}
      </button>
      <div class="time mono"><span class="elapsed"></span><span class="duration"> / ${fmtTime(clock.duration)}</span></div>
      <div class="phases" aria-label="Jump to phase"></div>
      <button class="moments-btn" title="Key moments" aria-label="Key moments" aria-haspopup="dialog">
        ${icon('<path d="M5 21V4m0 1c5-5 9 4 15 0v10c-6 4-10-5-15 0"/>')}<span>Moments</span>
      </button>
      <button class="guide" aria-label="Guided tour" title="Toggle guided camera and automatic speed (G)">
        ${icon('<rect x="2" y="6" width="13" height="12" rx="2"/><path d="M15 10l7-4v12l-7-4"/>')}<span>Tour</span>
      </button>
      <select class="speed mono" aria-label="Playback speed" title="Manual playback speed (brackets)"></select>
    </div>
    <dialog class="moments" aria-labelledby="moments-title">
      <div class="dialog-head"><h2 id="moments-title">Key moments</h2><button aria-label="Close moments">×</button></div>
      <p>Choose a moment to start four seconds before it.</p>
      <div class="moment-list"></div>
    </dialog>
  `
  const button = (name: string) => bar.querySelector<HTMLButtonElement>('.' + name)!
  const play = button('btn-play')
  const rewind = button('rewind')
  const next = button('next')
  const guide = button('guide')
  const elapsed = bar.querySelector<HTMLElement>('.elapsed')!
  const speed = bar.querySelector('select')!
  const scrub = bar.querySelector<HTMLElement>('.scrub')!
  const markers = bar.querySelector<HTMLElement>('.markers')!
  const dialog = bar.querySelector('dialog')!
  const list = bar.querySelector('.moment-list')!
  const moments = keyMoments(tl)
  const rows: HTMLButtonElement[] = []
  const phases = tl.phases.map((phase, i) => {
    const btn = document.createElement('button')
    btn.textContent = ['Start', 'Launch', 'Clear deck', 'Recovery', 'Respot'][i]!
    btn.title = fmtTime(phase.tStart) + ' · ' + phase.title
    btn.onclick = () => playback.seek(phase.tStart)
    bar.querySelector('.phases')!.append(btn)
    return btn
  })

  const modal = playbackDialog(dialog, playback)
  for (const { event, label } of moments) {
    const btn = document.createElement('button')
    const time = document.createElement('span')
    time.className = 'mono'
    time.textContent = fmtTime(event.t)
    btn.append(time, label)
    btn.title = event.text
    btn.onclick = () => {
      modal.choose()
      showEvent(event, true)
    }
    list.append(btn)
    rows.push(btn)
  }
  const open = (i?: number) => {
    modal.open()
    rows[i ?? 0]?.focus()
  }
  button('moments-btn').onclick = () => open()

  // Merge nearby pins into a chooser on narrow screens. Every event stays reachable.
  const pins = () => {
    const width = markers.clientWidth
    if (!width) return
    markers.replaceChildren()
    const groups: { left: number; indices: number[] }[] = []
    for (const [i, m] of moments.entries()) {
      // Keep space for the first trap and wave-off captions. The nearby
      // handoffs are also available in the Moments list and event log.
      if (width < 1600 && (m.event.chapter === 'handoff' || m.event.chapter === 'side-hold')) continue
      const left = Math.min(width - 11, Math.max(11, width * m.event.t / tl.duration))
      const last = groups[groups.length - 1]
      if (last && left - last.left < (width >= 960 ? 11 : 23)) last.indices.push(i)
      else groups.push({ left, indices: [i] })
    }
    let occupied = 0
    for (const [g, { left, indices }] of groups.entries()) {
      const i = indices[0]!
      const pin = document.createElement('button')
      pin.className = 'pin'
      pin.style.left = left + 'px'
      // Keep both incidents on their actual timestamps, even when only 29 s apart.
      if (left - (groups[g - 1]?.left ?? -23) < 22 || (groups[g + 1]?.left ?? width + 23) - left < 22) {
        pin.classList.add('packed')
      }
      const title = indices.map(j => fmtTime(moments[j]!.event.t) + ' ' + moments[j]!.label).join(' · ')
      pin.setAttribute('aria-label', title)
      pin.dataset.hint = title
      if (left < width / 3) pin.classList.add('near-start')
      if (left > 2 * width / 3) pin.classList.add('near-end')
      if (indices.length > 1) { pin.textContent = String(indices.length); pin.classList.add('group') }
      if (indices.some(j => ['suspend', 'bolter', 'hung-wire', 'waveoff'].includes(moments[j]!.event.chapter ?? moments[j]!.event.narration ?? ''))) pin.classList.add('incident')
      pin.onclick = () => indices.length > 1 ? open(i) : showEvent(moments[i]!.event, true)
      markers.append(pin)
      // Keep the time axis accurate. Use open space beside a pin for its label.
      if (width > 660) {
        const caption = document.createElement('span')
        caption.textContent = indices.length === 1 ? moments[i]!.label : 'Moments'
        pin.append(caption)
        const space = caption.offsetWidth + 7
        const before = left - 11 - occupied
        const after = (groups[g + 1]?.left ?? width + 11) - left - 22
        if (before >= space && (before > after || after < space)) {
          caption.className = 'before'
        } else if (after >= space) {
          caption.className = 'after'
        } else caption.remove()
        occupied = left + 11 + (caption.className === 'after' ? space : 0)
      }
    }
  }
  new ResizeObserver(pins).observe(markers)

  for (const value of clock.speeds) speed.add(new Option(value + '×', String(value)))
  speed.onchange = () => playback.manualSpeedTo(Number(speed.value))
  guide.onclick = onGuide
  play.onclick = () => playback.toggle()
  rewind.onclick = () => playback.rewind()
  function advance() {
    const e = tl.events.find(e => e.t > clock.t + 0.001)
    if (e) showEvent(e, false)
  }
  next.onclick = advance

  function seek(e: PointerEvent) {
    const rect = scrub.getBoundingClientRect()
    playback.seek(tl.duration * (e.clientX - rect.left) / rect.width)
  }
  let resume = false
  scrub.onpointerdown = e => {
    if (!e.isPrimary || e.button !== 0) return
    scrub.setPointerCapture(e.pointerId)
    resume = clock.playing
    clock.playing = false
    seek(e)
  }
  scrub.onpointermove = e => { if (scrub.hasPointerCapture(e.pointerId)) seek(e) }
  scrub.onlostpointercapture = () => { clock.playing = resume }
  scrub.onkeydown = e => {
    if (e.key === 'Home') playback.seek(0)
    else if (e.key === 'End') playback.seek(clock.duration)
    else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') playback.seek(clock.t + (e.key === 'ArrowRight' ? 30 : -30))
    else return
    e.preventDefault()
    e.stopPropagation()
  }
  let prevTime = -1
  let prevPlaying: boolean | null = null
  let prevScene: boolean | null = null
  function refresh() {
    if (prevPlaying !== clock.playing) {
      prevPlaying = clock.playing
      play.innerHTML = icon(clock.playing ? pauseIcon : playIcon)
      play.setAttribute('aria-label', clock.playing ? 'Pause' : 'Play')
    }
    if (prevScene !== !!playback.scene) {
      prevScene = !!playback.scene
      guide.setAttribute('aria-pressed', String(prevScene))
    }
    if (speed.value !== String(clock.speed)) speed.value = String(clock.speed)
    if (clock.t === prevTime) return
    const seconds = Math.floor(clock.t)
    if (Math.floor(prevTime) !== seconds) {
      elapsed.textContent = fmtTime(clock.t)
      scrub.setAttribute('aria-valuenow', String(seconds))
      scrub.setAttribute('aria-valuetext', fmtTime(seconds))
      phases.forEach((btn, i) => {
        const p = tl.phases[i]!
        btn.classList.toggle('active', seconds >= p.tStart && (seconds < p.tEnd || p.tEnd === tl.duration))
      })
    }
    rewind.disabled = clock.t === 0
    next.disabled = clock.t >= tl.events[tl.events.length - 1]!.t
    scrub.style.setProperty('--progress', (clock.t / tl.duration * 100) + '%')
    prevTime = clock.t
  }
  refresh()
  return { bar, refresh, advance }
}
