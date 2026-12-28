import { useLayoutEffect, useRef, type RefObject } from 'react'

/** The space between the element and its Note, and between the element and the edge of the page. */
const SPACE = 10

/**
 * Keeps an element beside its Note, or below or above it if the page is too narrow. The element is
 * outside the Wall, so the scale of the Wall and the edges of its scroll area do not affect it.
 */
export function useNextToNote(ref: RefObject<HTMLElement | null>, noteId: string) {
  const update = useRef(() => {})

  useLayoutEffect(() => {
    const element = ref.current!
    const area = document.getElementById(noteId)!.closest('.wall-area')!
    let lastSpot = ''
    update.current = () => {
      const spot = spotOf(noteId, area, element.offsetParent!)
      // If the person only scrolled the page, the element does not jump to another side of the Note.
      if (!spot || JSON.stringify(spot) === lastSpot) return
      lastSpot = JSON.stringify(spot)
      moveNextTo(spot, element)
    }
    const onChange = () => update.current()
    onChange()
    element.scrollIntoView({ block: 'nearest' })

    // The frame of the Wall gets another size when the scale of the Wall changes.
    const observer = new ResizeObserver(onChange)
    observer.observe(area)
    observer.observe(area.querySelector('.wall-frame')!)
    area.addEventListener('scroll', onChange)
    window.addEventListener('resize', onChange)
    return () => {
      observer.disconnect()
      area.removeEventListener('scroll', onChange)
      window.removeEventListener('resize', onChange)
    }
  }, [ref, noteId])

  // After each render too, because any change on the page can move the Note.
  useLayoutEffect(() => update.current())
}

/** The visible part of the Note, relative to the page, and the size of the window. */
function spotOf(noteId: string, area: Element, page: Element) {
  const note = document.getElementById(noteId)?.getBoundingClientRect()
  if (!note) return null
  const frame = area.getBoundingClientRect()
  const { left, top } = page.getBoundingClientRect()
  const { clientWidth, clientHeight } = document.documentElement
  // In "Read", a part of the Note can be outside the scroll area.
  return {
    left: clamp(note.left, frame.left, frame.right) - left,
    right: clamp(note.right, frame.left, frame.right) - left,
    top: clamp(note.top, frame.top, frame.bottom) - top,
    bottom: clamp(note.bottom, frame.top, frame.bottom) - top,
    clientWidth,
    clientHeight,
  }
}

function moveNextTo(spot: NonNullable<ReturnType<typeof spotOf>>, element: HTMLElement) {
  const { left, right, top, bottom, clientWidth, clientHeight } = spot
  const { offsetWidth: width, offsetHeight: height } = element
  const windowTop = -element.offsetParent!.getBoundingClientRect().top
  const windowBottom = windowTop + clientHeight

  let x: number
  let y: number
  const hasSpaceRight = right + SPACE + width + SPACE <= clientWidth
  if (hasSpaceRight || left - SPACE - width >= SPACE) {
    x = hasSpaceRight ? right + SPACE : left - SPACE - width
    y = clamp(top, windowTop + SPACE, windowBottom - SPACE - height)
  } else {
    x = clamp((left + right - width) / 2, SPACE, clientWidth - SPACE - width)
    const fitsBelow = bottom + SPACE + height + SPACE <= windowBottom
    const fitsAbove = top - SPACE - height >= windowTop + SPACE
    y = fitsBelow || !fitsAbove ? bottom + SPACE : top - SPACE - height
  }
  element.style.left = `${x}px`
  // At the end of the page, the browser cannot scroll to a part of a pixel.
  element.style.top = `${Math.floor(y)}px`
}

/** If the space is too small, `low` wins. */
function clamp(value: number, low: number, high: number) {
  return Math.max(low, Math.min(value, high))
}
