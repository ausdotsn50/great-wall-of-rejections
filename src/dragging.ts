import { useEffect, useRef, type RefObject } from 'react'
import { scrollAtEdge } from './edgeScroll'

/** A mouse that moves less than this during a click, in pixels, does not drag. */
const CLICK_TOLERANCE = 4
/** A finger or a pen picks up the element after a press of this many milliseconds. */
const TIME_TO_PICK_UP = 300
/** A finger that moves more than this before the pick-up, in pixels, swipes. */
const SWIPE_TOLERANCE = 10

type Point = { x: number; y: number }

/** How far the pointer moved, in the units of the surface. So the scale of the surface does not matter. */
export type Distance = Point

export type DragHandlers = {
  /** The element is picked up. After this, exactly one of `onDrop` and `onCancel` follows. */
  onPickUp: () => void
  /** `distance` is always the whole way from the start, and not from the last call. */
  onMove: (distance: Distance) => void
  onDrop: (distance: Distance) => void
  /** The browser or the page stopped the drag. The element belongs where it was before. */
  onCancel: () => void
}

/**
 * Lets a person drag an element over a surface: the closest parent that matches `surface`. It only
 * reports the movement, so it works for anything that moves or changes its size. A mouse drags at
 * once. A finger must rest on the element first, so that a swipe still scrolls. A click stays a
 * click, and a drag is never also a click. Without handlers, this does nothing.
 *
 * The element needs `user-select: none` and `-webkit-touch-callout: none`.
 */
export function useDrag(ref: RefObject<HTMLElement | null>, surface: string, handlers: DragHandlers | undefined) {
  const latest = useRef(handlers)
  useEffect(() => {
    latest.current = handlers
  })
  const isOn = handlers !== undefined
  useEffect(() => {
    if (!isOn) return
    const element = ref.current!
    return listenForDrags(element, element.closest(surface)!, () => latest.current!)
  }, [ref, surface, isOn])
}

function listenForDrags(element: HTMLElement, surface: Element, handlers: () => DragHandlers) {
  /** Ends the press or drag that goes on now. */
  let stop: (() => void) | undefined
  /** From the pick-up until the finger is off the screen, the touch must not scroll or make a click. */
  let ownsTouch = false

  function press(down: PointerEvent) {
    if (!down.isPrimary || down.button !== 0) return
    stop?.()
    ownsTouch = false
    const isMouse = down.pointerType === 'mouse'
    const start = pointOn(surface, down)
    let isPickedUp = false
    let hasMoved = false
    let last = down
    let frame = 0

    const distanceTo = (event: PointerEvent): Distance => {
      const point = pointOn(surface, event)
      return { x: point.x - start.x, y: point.y - start.y }
    }

    function pickUp() {
      isPickedUp = true
      ownsTouch = !isMouse
      handlers().onPickUp()
      followSurface()
    }

    function move(event: PointerEvent) {
      if (event.pointerId !== down.pointerId) return
      // The button went up where the page could not see it.
      if (event.buttons === 0) return stop?.()
      last = event
      const way = Math.hypot(event.clientX - down.clientX, event.clientY - down.clientY)
      if (!isPickedUp && !isMouse) {
        if (way > SWIPE_TOLERANCE) end()
        return
      }
      hasMoved ||= way >= CLICK_TOLERANCE
      if (!hasMoved) return
      if (!isPickedUp) pickUp()
      handlers().onMove(distanceTo(event))
    }

    /** The surface can also move under a pointer that rests, for example when the page scrolls. */
    function followSurface(previousTime?: number) {
      frame = requestAnimationFrame((time) => {
        if (hasMoved) {
          // After a pause, for example in a hidden tab, one step is not longer than usual.
          scrollAtEdge(element, down, last, Math.min(time - (previousTime ?? time), 50))
          handlers().onMove(distanceTo(last))
        }
        followSurface(time)
      })
    }

    function release(event: PointerEvent) {
      if (event.pointerId !== down.pointerId) return
      end()
      if (!isPickedUp) return
      if (hasMoved) {
        ignoreNextClick()
        handlers().onDrop(distanceTo(event))
      } else {
        // A slow tap. Browsers do not agree on whether a long touch makes a click, so this does it.
        handlers().onCancel()
        // What is under the finger can be a button inside the element.
        ;(down.target as HTMLElement).click()
      }
    }

    function openMenu(event: Event) {
      // A long touch also asks for the menu of the browser, but a right click ends the drag.
      if (isMouse) stop?.()
      else event.preventDefault()
    }

    function end() {
      listening.abort()
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      stop = undefined
    }

    stop = () => {
      end()
      if (isPickedUp) handlers().onCancel()
    }

    const timer = isMouse ? undefined : setTimeout(pickUp, TIME_TO_PICK_UP)
    // On the window, because the element can move to another place in the document during the drag,
    // and then it loses the pointer.
    const listening = new AbortController()
    const { signal } = listening
    window.addEventListener('pointermove', move, { signal })
    window.addEventListener('pointerup', release, { signal })
    window.addEventListener('contextmenu', openMenu, { signal })
    // The browser cancels a touch when it starts to scroll, or when something interrupts the touch.
    window.addEventListener(
      'pointercancel',
      (event) => {
        if (event.pointerId === down.pointerId) stop?.()
      },
      { signal },
    )
    // A second finger before the pick-up is the start of a pinch.
    window.addEventListener(
      'pointerdown',
      (event) => {
        if (event.pointerId !== down.pointerId && !isPickedUp) stop?.()
      },
      { signal },
    )
  }

  function keepTouch(event: TouchEvent) {
    if (ownsTouch && event.cancelable) event.preventDefault()
  }

  const attached = new AbortController()
  const { signal } = attached
  element.addEventListener('pointerdown', press, { signal })
  // On the element, because a touch always reports to the element where it started. Not passive, and
  // added before any touch: otherwise the browser does not let the page stop a scroll.
  element.addEventListener('touchmove', keepTouch, { passive: false, signal })
  element.addEventListener('touchend', keepTouch, { passive: false, signal })
  return () => {
    attached.abort()
    stop?.()
  }
}

/** The place of the pointer on the surface, also if the surface is scaled or scrolled in the meantime. */
function pointOn(surface: Element, { clientX, clientY }: { clientX: number; clientY: number }): Point {
  const { x, y, width } = surface.getBoundingClientRect()
  const scale = width / (surface as HTMLElement).offsetWidth
  return { x: (clientX - x) / scale, y: (clientY - y) / scale }
}

/** The browser sends the click just after the release, or not at all. */
function ignoreNextClick() {
  const ignore = (event: Event) => event.stopPropagation()
  window.addEventListener('click', ignore, { capture: true, once: true })
  setTimeout(() => window.removeEventListener('click', ignore, { capture: true }))
}
