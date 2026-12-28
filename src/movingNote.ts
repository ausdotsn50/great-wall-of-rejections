import { useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { Distance } from './dragging'
import { insideEdges, type Position, type Space } from './placement'
import { moveRejection, moveRejectionBy, type PlacedRejection, type Wall } from './wall'
import type { WallStore } from './wallStore'

/** What a person can do to move a Note. The functions stay the same between renders. */
export type NoteMoves = {
  pickUp: (id: string) => void
  drag: (distance: Distance) => void
  drop: (distance: Distance) => void
  cancel: () => void
  /** One step with the keyboard. It is saved at once. */
  step: (id: string, distance: Distance) => void
}

/** The Note that a person drags, and its place while it is not saved. */
export type MovingNote = Position & {
  id: string
  /**
   * The lowest place since the person picked it up. The Wall keeps space for it until the drop. If
   * the Wall got shorter during the drag, the page could scroll, and the Note would run away upward.
   */
  lowest: Space
}

/** Only the drop changes the saved Wall. Until then, the new place is only on this page. */
export function useMovingNote(store: WallStore) {
  const [moving, setMoving] = useState<MovingNote | null>(null)
  const picked = useRef<PlacedRejection>(undefined)

  const moves = useMemo<NoteMoves>(() => {
    const placeAfter = (distance: Distance): Position => {
      const { x, y } = picked.current!
      return insideEdges({ x: Math.round(x + distance.x), y: Math.round(y + distance.y) }, picked.current!)
    }
    return {
      pickUp(id) {
        picked.current = store.getSnapshot().wall!.rejections.find((rejection) => rejection.id === id)!
        const { x, y, size } = picked.current
        setMoving({ id, x, y, lowest: { x, y, size } })
      },
      drag(distance) {
        const place = placeAfter(distance)
        setMoving((current) => {
          if (!current || (current.x === place.x && current.y === place.y)) return current
          return { ...current, ...place, lowest: place.y > current.lowest.y ? { ...current.lowest, ...place } : current.lowest }
        })
      },
      drop(distance) {
        void store.change(moveRejection(picked.current!.id, placeAfter(distance)))
        setMoving(null)
      },
      cancel: () => setMoving(null),
      step(id, distance) {
        // The Note must be in its new place before it can scroll into view.
        flushSync(() => void store.change(moveRejectionBy(id, distance)))
        document.getElementById(id)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      },
    }
  }, [store])

  return { moving, moves }
}

/** The Notes as the page shows them during a drag. */
export function withMovingNote(wall: Wall, moving: MovingNote | null): PlacedRejection[] {
  if (!moving) return wall.rejections
  const { id, x, y } = moving
  return wall.rejections.map((rejection) => (rejection.id === id ? { ...rejection, x, y } : rejection))
}
