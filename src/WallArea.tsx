import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { ExampleNote, Note } from './Note'
import { withMovingNote, type MovingNote, type NoteMoves } from './movingNote'
import { wallHeight, WALL_WIDTH } from './placement'
import { isNew, type Wall } from './wall'

type Props = {
  /** Null until the saved Wall is read. */
  wall: Wall | null
  /** The Rejection that the person added last on this page. */
  addedId: string | null
  /** The entry form, if it is on the Wall. */
  entryForm: ReactNode
  /** The Rejection of the selected Note. */
  selectedId: string | null
  onSelect: (id: string) => void
  /** The Note that the person drags now. */
  moving: MovingNote | null
  moves: NoteMoves
}

/** The Wall with its Notes at their saved positions, scaled down if the page is too narrow. */
export function WallArea({ wall, addedId, entryForm, selectedId, onSelect, moving, moves }: Props) {
  const area = useRef<HTMLElement>(null)
  const width = useWidth(area)
  const rejections = wall ? withMovingNote(wall, moving) : []
  const height = wallHeight(moving ? [...rejections, moving.lowest] : rejections)
  const [wantsToRead, setWantsToRead] = useState(false)
  const isTooWide = width < WALL_WIDTH
  const isReading = isTooWide && wantsToRead
  const scale = isTooWide && !isReading ? width / WALL_WIDTH : 1

  useEffect(() => {
    if (!addedId) return
    // Does nothing if the whole Note is in view.
    document.getElementById(addedId)?.scrollIntoView({
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      block: 'nearest',
      inline: 'nearest',
    })
  }, [addedId])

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
            {wall && isNew(wall) && <ExampleNote />}
            {rejections.map((rejection) => (
              <Note
                key={rejection.id}
                rejection={rejection}
                isSelected={rejection.id === selectedId}
                onSelect={onSelect}
                isMoving={rejection.id === moving?.id}
                moves={moves}
              />
            ))}
          </div>
        </div>
      </section>
    </>
  )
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
