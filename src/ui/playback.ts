import type { Clock } from '../sim/clock'
import type { SimEvent, Timeline } from '../sim/types'
import { Narrator } from './audio'
import { buildTour, eventView, sceneAt, type Scene, type View } from './tour'

/** One time and camera controller for the transport, event log and keyboard. */
export class Playback {
  private readonly scenes: Scene[]
  private readonly voice = new Narrator()
  private manualSpeed: number
  private replay: { until: number; pause: boolean } | null = null
  private voiceFrom = -1
  scene: Scene | null = null

  constructor(
    readonly tl: Timeline,
    readonly clock: Clock,
    private readonly frame: (view: View, instant?: boolean) => void,
  ) {
    this.scenes = buildTour(tl)
    this.manualSpeed = clock.speed
  }

  get muted() { return this.voice.muted }

  narration(on: boolean) {
    this.voice.muted = !on
    if (on) this.voice.unlock()
    else this.voice.stop()
  }

  guide(enabled: boolean) {
    this.replay = null
    if (enabled) {
      this.setScene(sceneAt(this.scenes, this.clock.t))
    } else {
      this.scene = null
      this.clock.speed = this.manualSpeed
    }
  }

  private setScene(scene: Scene, instant = false) {
    if (this.scene?.view !== scene.view || instant) this.frame(scene.view, instant)
    this.scene = scene
    this.clock.speed = scene.speed
  }

  manualSpeedTo(speed: number) {
    this.guide(false)
    this.clock.speed = this.manualSpeed = speed
  }

  toggle() {
    if (!this.clock.playing && this.clock.t >= this.clock.duration) this.seek(0)
    this.clock.toggle()
    if (this.clock.playing) this.voice.resume()
    else this.voice.pause()
  }

  seek(t: number) {
    this.voice.stop()
    this.clock.seek(t)
    this.voiceFrom = this.clock.t - 0.001
    this.replay = null
    if (this.scene) this.setScene(sceneAt(this.scenes, this.clock.t), true)
    else this.clock.speed = this.manualSpeed
  }

  /** Replay at reading speed, then restore the viewer's previous speed and pause state. */
  rewind() {
    const until = this.clock.t
    if (!until) return
    const pause = !this.clock.playing
    this.seek(until - 10)
    this.replay = { until, pause }
    this.clock.speed = 1
    this.clock.playing = true
  }

  /** Chapter buttons play a short lead-in. Next event goes to the exact timestamp. */
  event(event: SimEvent, leadIn: boolean) {
    this.seek(event.t - (leadIn ? 4 : 0))
    if (!this.scene) {
      this.frame(eventView(event), true)
      this.clock.speed = 1
      this.replay = { until: event.t + 6, pause: false }
    }
    if (leadIn) this.clock.playing = true
  }

  tick(dt: number) {
    const clock = this.clock
    if (!clock.playing) return
    const ended = clock.tick(dt)
    if (this.replay && clock.t >= this.replay.until) {
      if (this.replay.pause) {
        clock.seek(this.replay.until)
        clock.playing = false
        this.voice.pause()
      }
      this.replay = null
      clock.speed = this.scene?.speed ?? this.manualSpeed
    }
    if (this.scene) {
      const next = sceneAt(this.scenes, clock.t)
      if (next !== this.scene) this.setScene(next)
      if (this.replay) clock.speed = 1
    }
    if (!this.voice.muted && clock.playing) {
      for (const e of this.tl.events) {
        if (e.t > clock.t) break
        if (e.narration && e.t > this.voiceFrom) this.voice.play(e.narration)
      }
    }
    this.voiceFrom = clock.t
    if (ended) this.voice.stop()
  }
}
