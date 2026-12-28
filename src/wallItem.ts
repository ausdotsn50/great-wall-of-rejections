import type { KeyboardEvent, RefObject } from 'react'
import { useDrag, type Distance } from './dragging'
import type { ItemMoves } from './movingNote'

/** How far an arrow key moves the selected Note or sticker, in Wall units. */
const KEY_STEP = 10

export const ARROW_KEYS: Partial<Record<string, Distance>> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
}

export type WallItemProps = {
  isSelected?: boolean
  /** Without this, for example in a Snapshot, a person cannot select it. */
  onSelect?: (id: string) => void
  isMoving?: boolean
  /** Without this, a person cannot move it. */
  moves?: ItemMoves
}

/**
 * What a person can do with a Note and with a sticker in the same way: drag it, select it, and move
 * it with the arrow keys. Returns the properties of its element.
 */
export function useWallItem(
  ref: RefObject<HTMLElement | null>,
  id: string,
  { isSelected = false, onSelect, moves }: WallItemProps,
) {
  useDrag(
    ref,
    '.wall',
    moves && {
      onPickUp: () => moves.pickUp(id),
      onMove: moves.drag,
      onDrop: moves.drop,
      onCancel: moves.cancel,
    },
  )
  if (!onSelect) return undefined
  return {
    // Only on the Wall itself. A Snapshot shows the same Note a second time.
    id,
    tabIndex: 0,
    'aria-description': isSelected
      ? 'Selected. Press an arrow key to move it, or Tab to change it.'
      : 'Press Enter to select it.',
    onClick: () => onSelect(id),
    onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Enter') onSelect(id)
      const direction = ARROW_KEYS[event.key]
      if (!direction || !moves || !isSelected || event.altKey || event.ctrlKey || event.metaKey) return
      // Otherwise the page or the area of the Wall scrolls too.
      event.preventDefault()
      moves.step(id, { x: direction.x * KEY_STEP, y: direction.y * KEY_STEP })
    },
  }
}

export function classNames(base: string, { isSelected, isMoving }: WallItemProps) {
  return [base, isSelected && 'selected', isMoving && 'moving'].filter(Boolean).join(' ')
}
