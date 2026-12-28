import { useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { Distance } from './dragging'
import { insideEdges, type Position, type Space } from './placement'
import { footprintOf, moveItem, moveItemBy, stickersOf, type Wall, type WallItem } from './wall'
import type { WallStore } from './wallStore'

/** What a person can do to move a Note or a sticker. The functions stay the same between renders. */
export type ItemMoves = {
  pickUp: (id: string) => void
  drag: (distance: Distance) => void
  drop: (distance: Distance) => void
  cancel: () => void
  /** One step with the keyboard. It is saved at once. */
  step: (id: string, distance: Distance) => void
}

/** The Note or sticker that a person drags, and its place while it is not saved. */
export type MovingItem = Position & {
  id: string
  /**
   * The lowest place since the person picked it up. The Wall keeps space for it until the drop. If
   * the Wall got shorter during the drag, the page could scroll, and it would run away upward.
   */
  lowest: Space
}

/** Only the drop changes the saved Wall. Until then, the new place is only on this page. */
export function useMovingItem(store: WallStore) {
  const [moving, setMoving] = useState<MovingItem | null>(null)
  const picked = useRef<WallItem>(undefined)

  const moves = useMemo<ItemMoves>(() => {
    const placeAfter = (distance: Distance): Position => {
      const { x, y } = picked.current!
      return insideEdges({ x: Math.round(x + distance.x), y: Math.round(y + distance.y) }, footprintOf(picked.current!))
    }
    return {
      pickUp(id) {
        const wall = store.getSnapshot().wall!
        picked.current = [...wall.rejections, ...stickersOf(wall)].find((item) => item.id === id)!
        const { x, y, size } = footprintOf(picked.current)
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
        void store.change(moveItem(picked.current!.id, placeAfter(distance)))
        setMoving(null)
      },
      cancel: () => setMoving(null),
      step(id, distance) {
        // It must be in its new place before it can scroll into view.
        flushSync(() => void store.change(moveItemBy(id, distance)))
        document.getElementById(id)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      },
    }
  }, [store])

  return { moving, moves }
}

/** The Wall as the page shows it during a drag. */
export function withMovingItem(wall: Wall, moving: MovingItem | null): Wall {
  if (!moving) return wall
  const { id, x, y } = moving
  const moved = <Item extends WallItem>(item: Item) => (item.id === id ? { ...item, x, y } : item)
  return { ...wall, rejections: wall.rejections.map(moved), stickers: stickersOf(wall).map(moved) }
}
