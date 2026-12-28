/** A pointer that is this near to an edge, in pixels, scrolls toward it. */
const EDGE_ZONE = 40
/** In pixels per second, at the edge itself or outside it. */
const FULL_SPEED = 900

type Point = { clientX: number; clientY: number }

/**
 * Scrolls the page, and each scroll area around the element, if the pointer is at their edge. So a
 * drag can reach a place that is out of view. Call it once per frame with the time since the last
 * call in milliseconds. It scrolls only in the direction in which the pointer moved since `start`:
 * an element that is picked up at an edge does not run away.
 */
export function scrollAtEdge(element: Element, start: Point, pointer: Point, milliseconds: number) {
  const step = (from: number, to: number, low: number, high: number) => {
    const nearLow = low + EDGE_ZONE - to
    const nearHigh = to - (high - EDGE_ZONE)
    const speed = nearHigh > 0 && to > from ? nearHigh : nearLow > 0 && to < from ? -nearLow : 0
    return (Math.max(-1, Math.min(speed / EDGE_ZONE, 1)) * FULL_SPEED * milliseconds) / 1000
  }
  const scroll = (area: Element, { left, right, top, bottom }: Omit<DOMRectReadOnly, 'toJSON'>) =>
    area.scrollBy({
      left: step(start.clientX, pointer.clientX, left, right),
      top: step(start.clientY, pointer.clientY, top, bottom),
      behavior: 'instant',
    })

  const page = document.scrollingElement!
  for (let area = element.parentElement; area && area !== page; area = area.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(area).overflowY)) scroll(area, area.getBoundingClientRect())
    // The page behind a dialog must not move.
    if (area instanceof HTMLDialogElement) return
  }
  scroll(page, new DOMRect(0, 0, page.clientWidth, page.clientHeight))
}
