/** Match .panel and .transport in styles.css. All camera modes share the same free area. */
export function viewportInsets(w: number, h: number, panel: boolean) {
  const phone = w <= 760
  const sheet = phone && panel ? Math.min(340, 0.38 * h) + 8 : 0
  return { left: 0, right: panel && !phone ? 352 : 0, top: phone ? 62 : 68, bottom: (phone ? 104 : 116) + sheet }
}
