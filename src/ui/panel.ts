import { fmtTime } from '../sim/clock'
import type { CrewRole, SimEvent } from '../sim/types'
import { ROLES, ROLE_ORDER, JERSEY_LABEL, type JerseyColour } from '../data/crewRoles'
import { eventsUpTo, phaseAt, sampleCrew } from '../sim/sample'
import { landingAreaAt } from '../sim/recovery'
import { SIGNALS } from '../render/crew'
import { mountComparison } from './comparison'
import { crewName, inspect } from './inspect'
import type { Playback } from './playback'
import { icon, mountTransport } from './transport'

export interface UIState {
  selected: string | null
  highlightRoles: Set<CrewRole> | null
  showLabels: boolean
  showLanding: boolean
  follow: boolean
}

interface UIDeps {
  playback: Playback
  ui: UIState
  goView: (id: string) => void
  locate: (id: string) => void
  resizeView: () => void
  views: { id: string; name: string; key: string }[]
}

const JERSEY_ORDER: JerseyColour[] = ['yellow', 'green', 'blue', 'red', 'brown', 'purple', 'white']

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text !== undefined) e.textContent = text
  return e
}

export function mountUI(d: UIDeps) {
  const { playback, ui } = d
  const { tl: timeline, clock } = playback
  const root = document.getElementById('app')!
  const header = el('header', 'hdr')
  const phaseLine = el('p', 'hdr-phase')
  const deckFlag = el('span', 'deck-flag')
  header.append(el('h1', 'hdr-title', 'Flight Deck'), phaseLine, deckFlag)

  const panel = el('aside', 'panel')
  const toggle = el('button', 'panel-toggle')
  toggle.title = 'Show panel'
  toggle.setAttribute('aria-label', 'Show panel')
  toggle.innerHTML = icon('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M14 4v16"/>')
  panel.innerHTML = `
    <nav class="tabs" aria-label="Information panel">
      <button data-tab="live">Live</button><button data-tab="inspect">Inspect</button><button data-tab="explore">Explore</button>
      <button class="collapse" aria-label="Hide panel" title="Hide panel">${icon('<path d="M6 6l12 12M6 18L18 6"/>')}</button>
    </nav>
    <div class="pane live">
      <section class="sec lead">
        <div class="eyebrow"></div>
        <h2 class="now-phase"></h2>
        <p class="now-blurb"></p>
        <button class="subject text-link"></button>
      </section>
      <section class="sec landing" hidden>
        <div class="landing-head"><h2 class="sec-h">Landing area</h2><strong></strong></div>
        <p class="approach"></p>
        <dl class="clearance"></dl>
        <button class="compare-link text-link" aria-haspopup="dialog" hidden></button>
      </section>
      <section class="sec history">
        <h2 class="sec-h">Event log</h2>
        <p class="sec-note">Select a time to replay. Open a headline for details.</p>
        <ol class="ticker"></ol>
      </section>
    </div>
    <div class="pane inspect" hidden>
      <section class="sec">
        <select class="picker" aria-label="Select aircraft or crew member"></select>
        <p class="empty sec-note">Select an aircraft or a crew member on deck. Zoom in to separate nearby people, or choose from the list.</p>
        <div class="inspection" hidden>
          <h2 class="sel-title"></h2>
          <p class="sel-body"></p>
          <dl class="facts"></dl>
          <div class="views">
            <button class="btn locate">Locate</button>
            <button class="btn follow">Follow</button>
            <button class="btn clear">Clear</button>
          </div>
        </div>
      </section>
    </div>
    <div class="pane explore" hidden></div>
  `
  const get = <T extends HTMLElement = HTMLElement>(name: string) => panel.querySelector<T>('.' + name)!
  const tabs = panel.querySelectorAll<HTMLButtonElement>('[data-tab]')
  const setOpen = (open: boolean) => {
    const changed = root.classList.contains('panel-hidden') === open
    root.classList.toggle('panel-hidden', !open)
    panel.inert = !open
    toggle.setAttribute('aria-expanded', String(open))
    if (changed) d.resizeView()
  }
  toggle.setAttribute('aria-expanded', 'true')
  toggle.onclick = () => { setOpen(true); tabs[0]!.focus() }
  get('collapse').onclick = () => { setOpen(false); toggle.focus() }
  function show(tab: string) {
    if (root.classList.contains('panel-hidden')) setOpen(true)
    for (const btn of tabs) {
      const active = btn.dataset.tab === tab
      btn.setAttribute('aria-pressed', String(active))
      get(btn.dataset.tab!).hidden = !active
    }
    panel.scrollTop = 0
  }
  for (const btn of tabs) btn.onclick = () => show(btn.dataset.tab!)
  show('live')

  function clear() {
    ui.selected = null
    ui.follow = false
  }
  function select(id: string | null, locate = false) {
    playback.guide(false)
    clear()
    ui.selected = id
    if (id) {
      show('inspect')
      if (locate) d.locate(id)
    }
    refresh()
  }
  function manual() {
    if (!playback.scene && !ui.follow) return
    if (playback.scene) playback.guide(false)
    ui.follow = false
    refresh()
  }
  function view(id: string) {
    manual()
    d.goView(id)
    refresh()
  }
  function guide(on: boolean) {
    if (on) {
      clear()
      ui.highlightRoles = null
      show('live')
      if (clock.t === clock.duration) playback.seek(0)
    }
    playback.guide(on)
    refresh()
  }
  function showEvent(e: SimEvent, play: boolean) {
    clear()
    ui.highlightRoles = null
    show('live')
    playback.event(e, play)
    if (!playback.scene) ui.selected = e.aircraftId ?? null
    refresh()
  }
  const transport = mountTransport(playback, () => guide(!playback.scene), showEvent)

  const picker = get<HTMLSelectElement>('picker')
  picker.add(new Option('Choose aircraft or crew…', ''))
  const aircraft = el('optgroup')
  aircraft.label = 'Aircraft'
  for (const a of [...timeline.aircraft].sort((a, b) => a.modex.localeCompare(b.modex))) {
    aircraft.append(new Option(a.modex + ' · ' + a.squadron, a.id))
  }
  picker.append(aircraft)
  for (const jersey of JERSEY_ORDER) {
    const group = el('optgroup')
    group.label = JERSEY_LABEL[jersey] + ' shirts'
    const crew = timeline.crew.filter(c => ROLES[c.role].jersey === jersey)
    crew.sort((a, b) => crewName(a).localeCompare(crewName(b)))
    const counts = new Map<string, number>()
    for (const c of crew) {
      const name = crewName(c)
      const index = (counts.get(name) ?? 0) + 1
      counts.set(name, index)
      const multiple = index > 1 || crew.some(other => other !== c && crewName(other) === name)
      group.append(new Option(name + (multiple ? ' · ' + index : ''), c.id))
    }
    picker.append(group)
  }
  picker.onchange = () => select(picker.value || null, true)
  get('locate').onclick = () => { if (ui.selected) d.locate(ui.selected) }
  get('follow').onclick = () => {
    if (!ui.selected) return
    ui.follow = !ui.follow
    if (ui.follow) d.locate(ui.selected)
    refresh()
  }
  get('clear').onclick = () => select(null)
  let lastInspection = ''
  function updateInspection(t: number) {
    const data = ui.selected ? inspect(timeline, ui.selected, t) : null
    const key = JSON.stringify([ui.selected, data, ui.follow])
    if (key === lastInspection) return
    lastInspection = key
    picker.value = ui.selected ?? ''
    get('empty').hidden = !!data
    get('inspection').hidden = !data
    if (!data) return
    if (!data.locatable) ui.follow = false
    get('sel-title').textContent = data.title
    get('sel-body').textContent = data.summary
    get('facts').replaceChildren(...data.facts.flatMap(f => {
      const value = el('dd')
      if (f.target) {
        const link = el('button', 'text-link', f.text)
        link.onclick = () => select(f.target!, true)
        value.append(link)
      } else value.textContent = f.text
      return [el('dt', '', f.name), value]
    }))
    get<HTMLButtonElement>('locate').disabled = !data.locatable
    get<HTMLButtonElement>('follow').disabled = !data.locatable
    get('follow').textContent = ui.follow ? 'Following' : 'Follow'
    get('follow').setAttribute('aria-pressed', String(ui.follow))
  }

  const crewSec = el('section', 'sec')
  const crewTitle = el('h2', 'sec-h', 'Crew by jersey')
  const crewNote = el('p', 'sec-note', 'Select a colour to highlight those people on deck.')
  const legend = el('ul', 'legend')
  const counts = new Map<JerseyColour, HTMLElement>()
  const buttons = new Map<JerseyColour, HTMLButtonElement>()
  for (const j of JERSEY_ORDER) {
    const roles = ROLE_ORDER.filter(r => ROLES[r].jersey === j)
    const li = el('li', 'legend-item')
    const btn = el('button', 'legend-btn')
    btn.type = 'button'
    btn.setAttribute('aria-pressed', 'false')
    const sw = el('span', `swatch swatch-${j}`)
    const name = el('span', 'legend-name', JERSEY_LABEL[j])
    const cnt = el('span', 'legend-count', '')
    btn.append(sw, name, cnt)
    btn.addEventListener('click', () => {
      manual()
      const set = new Set(roles)
      const same = ui.highlightRoles && [...ui.highlightRoles].every(r => set.has(r)) && ui.highlightRoles.size === set.size
      ui.highlightRoles = same ? null : set
      refresh()
    })
    const desc = el('p', 'legend-desc', roles.map(r => ROLES[r].name).join(' · '))
    li.append(btn, desc)
    legend.append(li)
    counts.set(j, cnt)
    buttons.set(j, btn)
  }
  const sigNote = el('p', 'sec-note', 'Hand signals appear beside a person while they are given (zoom in to see them).')
  const sigList = el('ul', 'signals')
  for (const s of SIGNALS) {
    const li = el('li', 'signal')
    li.append(el('span', 'signal-glyph', s.glyph), el('span', 'signal-label', s.label))
    sigList.append(li)
  }
  const signals = el('details', 'signal-key')
  signals.append(el('summary', '', 'Hand signals'), sigNote, sigList)
  crewSec.append(crewTitle, crewNote, legend, signals)
  get('explore').append(crewSec)

  const viewSec = el('section', 'sec')
  const viewTitle = el('h2', 'sec-h', 'View')
  const viewList = el('div', 'views')
  for (const v of d.views) {
    const b = el('button', 'btn btn-view', v.name)
    b.type = 'button'
    b.dataset.key = v.key
    b.addEventListener('click', () => view(v.id))
    viewList.append(b)
  }
  const labelsBtn = el('button', 'btn')
  labelsBtn.onclick = () => { ui.showLabels = !ui.showLabels; refresh() }
  const landingBtn = el('button', 'btn')
  landingBtn.onclick = () => { ui.showLanding = !ui.showLanding; refresh() }
  const voiceBtn = el('button', 'btn')
  voiceBtn.onclick = () => { playback.narration(playback.muted); refresh() }
  const viewOpts = el('div', 'views')
  viewOpts.append(labelsBtn, landingBtn, voiceBtn)
  const hint = el('p', 'sec-note', 'Drag to pan, scroll or pinch to zoom. Moving the camera leaves the tour. Space plays or pauses, [ ] change speed, 1–6 switch views, arrows skip 30 seconds. R replays, N jumps to the next event and G toggles the tour.')
  viewSec.append(viewTitle, viewList, viewOpts, hint)
  get('explore').prepend(viewSec)

  const aboutSec = el('section', 'sec about')
  const aboutTitle = el('h2', 'sec-h', 'About')
  const aboutBody = el('p', 'sec-note')
  aboutBody.innerHTML =
    'An educational reconstruction based on public sources. In this schematic, the ship is drawn to scale (1,092 ft by 252 ft) with four catapults, four wires and an air wing of Super Hornets and Growlers. <a href="./about.html">Sources and notes</a>.'
  aboutSec.append(aboutTitle, aboutBody)

  get('explore').append(aboutSec)

  const intro = el('dialog', 'intro')
  intro.setAttribute('aria-labelledby', 'intro-title')
  intro.innerHTML = `
    <p class="eyebrow">Flight Deck &nbsp; / &nbsp; Nimitz class</p>
    <h2 id="intro-title">The most crowded four and a half acres at sea</h2>
    <p>Watch twelve jets launch, twelve more land and the crews rearrange the deck for the next flight. Every coloured dot is a person.</p>
    <p>The guided tour moves the camera and slows down for hand signals, launches and landings. Explore freely to set your own pace.</p>
    <label class="intro-voice"><input type="checkbox"> Play narration</label>
    <div class="intro-actions">
      <button class="btn btn-primary begin-guide">Guided tour</button>
      <button class="btn begin-free">Explore freely</button>
    </div>
  `
  const begin = (guided: boolean) => {
    intro.close()
    playback.narration(intro.querySelector('input')!.checked)
    guide(guided)
    clock.playing = true
    refresh()
  }
  intro.querySelector<HTMLButtonElement>('.begin-guide')!.onclick = () => begin(true)
  intro.querySelector<HTMLButtonElement>('.begin-free')!.onclick = () => begin(false)
  root.append(header, panel, toggle, transport.bar, intro)
  if (!new URLSearchParams(location.search).has('nointro')) {
    intro.showModal()
    intro.querySelector<HTMLButtonElement>('.begin-guide')!.focus()
  }

  window.addEventListener('keydown', e => {
    if (root.querySelector('dialog[open]') || e.defaultPrevented || e.metaKey || e.altKey || e.ctrlKey) return
    if (e.target instanceof HTMLElement && e.target.matches('input,textarea,select,[contenteditable]')) return
    if (e.key === ' ') {
      if (e.target instanceof HTMLElement && e.target.closest('button,summary')) return
      playback.toggle()
    } else if (e.key === ']' || e.key === '[') {
      const i = clock.speeds.indexOf(clock.speed)
      playback.manualSpeedTo(clock.speeds[i + (e.key === ']' ? 1 : -1)] ?? clock.speed)
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') playback.seek(clock.t + (e.key === 'ArrowRight' ? 30 : -30))
    else if (e.key === 'l') ui.showLabels = !ui.showLabels
    else if (e.key === 'f') get('follow').click()
    else if (e.key === 'r') playback.rewind()
    else if (e.key === 'n') transport.advance()
    else if (e.key === 'g') guide(!playback.scene)
    else if (e.key === 'Escape') {
      clear()
      ui.highlightRoles = null
      if (playback.scene) manual()
    } else {
      const v = d.views.find(x => x.key === e.key)
      if (!v) return
      view(v.id)
    }
    e.preventDefault()
    refresh()
  })

  const entries = new Map(timeline.events.map(ev => {
    const li = el('li', 'tick tick-' + ev.kind)
    const time = el('button', 'tick-t text-link mono', fmtTime(ev.t))
    time.title = 'Replay ' + ev.text
    time.setAttribute('aria-label', time.title)
    time.onclick = () => showEvent(ev, true)
    li.append(time)
    if (ev.detail) {
      const details = el('details', 'tick-text')
      details.append(el('summary', '', ev.text), el('p', '', ev.detail))
      li.append(details)
    } else li.append(el('span', 'tick-text', ev.text))
    return [ev, li]
  }))

  const compareAt = mountComparison(root, get<HTMLButtonElement>('compare-link'), playback)
  let prevArea = ''
  function updateArea(t: number) {
    const state = landingAreaAt(timeline, t)
    const section = get('landing')
    section.hidden = !state
    deckFlag.hidden = !state || !ui.showLanding
    if (!state) { prevArea = ''; return }
    compareAt(t)
    const { incoming, trap, waveoff, bolter, foul } = state
    const countdown = incoming ? Math.ceil(incoming.touchdown - t) : 0
    const timeLeft = incoming ? Math.ceil(incoming.decision - t) : 0
    const rows = [
      ['Wire' + (trap ? ' ' + trap.wire : ''), state.wire],
      ['Foul line', trap && !state.tailClear ? trap.id + ' still across' : bolter ? bolter + ' going around' : 'Clear'],
    ]
    if (trap && state.tailClear && state.wire === 'Ready') rows.push(['Clearance', 'Awaiting the signal'])
    let headline = foul ? 'Waiting for clearance' : 'Ready for the next arrival'
    if (waveoff) headline = waveoff.id + ' waved off · ' + (foul ? 'deck foul after ' + waveoff.blockedBy : 'climbing away')
    else if (bolter) headline = bolter + ' missed the wires'
    else if (incoming) {
      headline = incoming.id + ' inbound · ' + countdown + ' s to touchdown'
      if (timeLeft > 0) rows.push(['Decision in', timeLeft + ' s'])
    } else if (!foul) headline = 'All twelve aircraft aboard'
    const key = JSON.stringify([rows, headline, foul])
    if (key === prevArea) return
    prevArea = key
    section.classList.toggle('foul', foul)
    deckFlag.classList.toggle('foul', foul)
    deckFlag.textContent = foul ? 'Deck foul' : 'Deck green'
    section.querySelector('strong')!.textContent = foul ? 'Foul' : 'Green'
    get('approach').textContent = headline
    get('clearance').replaceChildren(...rows.flatMap(([label, value]) => [el('dt', '', label), el('dd', '', value)]))
  }

  let lastTick = -1
  let lastCount = -1
  let lastEvent: SimEvent | undefined
  let lastPhase = ''
  let lastTitle = ''
  let lastGuided = false
  function tick(t: number, force = false) {
    transport.refresh()
    if (lastGuided !== !!playback.scene) {
      lastGuided = !!playback.scene
      force = true
    }
    if (!force && Math.abs(t - lastTick) < 0.1 && clock.playing) return
    if (!force && t === lastTick) return
    lastTick = t
    const ph = phaseAt(timeline, t)!
    const scene = playback.scene
    const title = scene?.title ?? ph.title
    if (force || title !== lastTitle || lastPhase !== ph.id) {
      lastPhase = ph.id
      lastTitle = title
      phaseLine.textContent = scene ? 'Tour · ' + ph.title : ph.title
      get('eyebrow').textContent = scene ? 'Guided tour · ' + ph.title : 'Now on deck'
      get('now-phase').textContent = title
      get('now-blurb').textContent = scene?.caption ?? ph.blurb
      const subject = scene?.subject ?? ui.selected
      get('subject').hidden = !subject
      get('subject').textContent = 'Inspect ' + (timeline.crew.find(c => c.id === subject)?.label ?? subject) + ' →'
      get('subject').onclick = () => { if (subject) select(subject) }
    }
    updateInspection(t)
    updateArea(t)
    const evs = eventsUpTo(timeline, t, 6)
    const newest = evs[evs.length - 1]
    if (newest !== lastEvent) {
      lastEvent = newest
      get('ticker').replaceChildren(...evs.reverse().map((ev, i) => {
        const li = entries.get(ev)!
        li.classList.toggle('newest', i === 0)
        return li
      }))
    }
    if (Math.abs(t - lastCount) > 2 || force) {
      lastCount = t
      const c = new Map<JerseyColour, number>()
      for (const cr of timeline.crew) {
        if (!sampleCrew(cr, t)) continue
        const j = ROLES[cr.role].jersey
        c.set(j, (c.get(j) ?? 0) + 1)
      }
      for (const [j, label] of counts) label.textContent = String(c.get(j) ?? 0)
    }
  }

  function refresh() {
    for (const [button, label, on] of [[labelsBtn, 'Labels', ui.showLabels], [landingBtn, 'Landing overlay', ui.showLanding], [voiceBtn, 'Narration', !playback.muted]] as const) {
      button.textContent = label + (on ? ' on' : ' off')
      button.setAttribute('aria-pressed', String(on))
    }
    for (const [j, b] of buttons) {
      const on = !!ui.highlightRoles && ROLE_ORDER.some(r => ROLES[r].jersey === j && ui.highlightRoles!.has(r))
      b.setAttribute('aria-pressed', String(on))
      b.classList.toggle('on', on)
    }
    tick(clock.t, true)
  }
  refresh()
  return { tick, refresh, select, guide, view, manual }
}
