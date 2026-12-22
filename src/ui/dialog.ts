import type { Playback } from './playback'

/** Keep both the deck and the voice still while the viewer reads or picks a moment. */
export function playbackDialog(dialog: HTMLDialogElement, playback: Playback) {
  let resume = false
  dialog.onclose = () => {
    if (resume && !playback.clock.playing) playback.toggle()
    resume = false
  }
  dialog.querySelector<HTMLButtonElement>('.dialog-head button')!.onclick = () => dialog.close()
  dialog.onclick = e => {
    if (e.target !== dialog) return
    const r = dialog.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close()
  }
  return {
    open() {
      resume = playback.clock.playing
      if (resume) playback.toggle()
      dialog.showModal()
    },
    choose() {
      resume = false
      dialog.close()
    },
  }
}
