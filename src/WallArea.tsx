import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { ExampleNote, Note } from './Note'
import { withMovingItem, type ItemMoves, type MovingItem } from './movingItem'
import { STICKER_SIZE, wallHeight, WALL_WIDTH, type Area } from './placement'
import { Sticker } from './Sticker'
import { handwritingOf, isNew, spacesOf, stickersOf, type Wall } from './wall'

type Props = {
  /** Null until the saved Wall is read. */
  wall: Wall | null
  /** The Rejection or sticker that the person added last on this page. */
  addedId: string | null
  /** The entry form, if it is on the Wall. */
  entryForm: ReactNode
  /** The selected Note or sticker. */
  selectedId: string | null
  onSelect: (id: string) => void
  /** The Note or sticker that the person drags now. */
  moving: MovingItem | null
  moves: ItemMoves
}

/** The Wall with its Notes and stickers at their saved positions, scaled down if the page is too narrow. */
export function WallArea({ wall, addedId, entryForm, selectedId, onSelect, moving, moves }: Props) {
  const area = useRef<HTMLElement>(null)
  const width = useWidth(area)
  const shown = wall && withMovingItem(wall, moving)
  const spaces = shown ? spacesOf(shown) : []
  const height = wallHeight(moving ? [...spaces, moving.lowest] : spaces)
  const [wantsToRead, setWantsToRead] = useState(false)
  const isTooWide = width < WALL_WIDTH
  const isReading = isTooWide && wantsToRead
  const scale = isTooWide && !isReading ? width / WALL_WIDTH : 1

  useEffect(() => {
    if (!addedId) return
    // Does nothing if all of it is in view.
    document.getElementById(addedId)?.scrollIntoView({
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      block: 'nearest',
      inline: 'nearest',
    })
  }, [addedId])

  const propsOf = (id: string) => ({ isSelected: id === selectedId, onSelect, isMoving: id === moving?.id, moves })

  return (
    <>
      {isTooWide && (
        <button className="button view-switch" onClick={() => setWantsToRead(!isReading)}>
          {isReading ? 'Fit' : 'Read'}
        </button>
      )}
      <section
        ref={area}
        className={isReading ? 'wall-area reading' : 'wall-area'}
        aria-label="Wall"
        // Safari does not let the keyboard scroll an area that cannot have the focus.
        // Otherwise only the page itself can move the focus here, when a Note goes away.
        tabIndex={isReading ? 0 : -1}
      >
        {/* A transform does not change the space that an element takes, so the frame has the scaled size. */}
        <div className="wall-frame" style={{ width: WALL_WIDTH * scale, height: height * scale }}>
          <div className="wall" style={{ width: WALL_WIDTH, height, transform: `scale(${scale})` }}>
            {entryForm}
            {shown && isNew(shown) && <ExampleNote />}
            {shown?.rejections.map((rejection) => (
              <Note
                key={rejection.id}
                rejection={rejection}
                handwriting={handwritingOf(shown)}
                {...propsOf(rejection.id)}
              />
            ))}
            {/* After all Notes, so that a sticker is above them here and in a Snapshot. */}
            {shown && stickersOf(shown).map((sticker) => (
              <Sticker key={sticker.id} sticker={sticker} {...propsOf(sticker.id)} />
            ))}
          </div>
        </div>
      </section>
    </>
  )
}

/**
 * The part of the Wall that the person sees, in Wall units. It is not outside the window or the area of
 * "Read", and not behind the panel, which ends at `panelBottom` in the window. If that is not large enough
 * for a sticker, `part` is the nearest part that is.
 */
export function visiblePart(panelBottom: number): { part: Area; isLargeEnough: boolean } {
  const element = document.querySelector('.wall')!
  const wall = element.getBoundingClientRect()
  const area = element.closest('.wall-area')!
  const { left, top } = area.getBoundingClientRect()
  // Without the scrollbars of the area.
  const [right, bottom] = [left + area.clientWidth, top + area.clientHeight]
  // Unlike the size of the window, this knows about a pinch zoom.
  const { offsetLeft, offsetTop, width, height } = window.visualViewport!
  const scale = wall.width / WALL_WIDTH
  const least = STICKER_SIZE * scale
  const visible = (low: number, high: number, start: number, end: number) => {
    const from = Math.max(start, Math.min(low, end - least))
    const length = Math.min(high, end) - Math.max(low, start)
    return { from: (from - start) / scale, length: Math.max(least, length) / scale, isEnough: length >= least }
  }
  const x = visible(Math.max(left, offsetLeft), Math.min(right, offsetLeft + width), wall.left, wall.right)
  const y = visible(
    Math.max(top, offsetTop, panelBottom),
    Math.min(bottom, offsetTop + height),
    wall.top,
    wall.bottom,
  )
  return {
    part: { x: x.from, y: y.from, width: x.length, height: y.length },
    isLargeEnough: x.isEnough && y.isEnough,
  }
}

/** The width of an element in CSS pixels, before any pinch zoom. */
export function useWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(WALL_WIDTH)
  useLayoutEffect(() => {
    const element = ref.current!
    const measure = () => setWidth(Math.floor(element.getBoundingClientRect().width))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref])
  return width
}
