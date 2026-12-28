import { memo, useLayoutEffect, useRef, type KeyboardEvent } from 'react'
import { formatDay } from './day'
import { useDrag, type Distance } from './dragging'
import type { NoteMoves } from './movingNote'
import { NOTE_SIZES } from './placement'
import { newPlacement, type NoteColor, type PlacedRejection, type Placement, type Rejection } from './wall'

export const COLORS: Record<NoteColor, string> = {
  yellow: '#ffe45c',
  pink: '#ff9ec4',
  green: '#8fe3c0',
  blue: '#8fd0ff',
  orange: '#ffb765',
  white: '#ffffff',
}

/** How far an arrow key moves the selected Note, in Wall units. */
const KEY_STEP = 10

export const ARROW_KEYS: Partial<Record<string, Distance>> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
}

/** Where the Note hangs, and how large it is. */
export function place({ x, y, size, tilt }: Placement) {
  return { left: x, top: y, width: NOTE_SIZES[size], height: NOTE_SIZES[size], rotate: `${tilt}deg` }
}

function look(placement: Placement) {
  return { ...place(placement), background: COLORS[placement.color] }
}

/** The text does not change the size of a Note, so a long text gets smaller until it fits. */
function fitText(note: HTMLElement) {
  const setScale = (percent: number) => note.style.setProperty('--text-scale', `${percent / 100}`)
  setScale(100)
  if (!isTooFull(note)) return

  // A binary search, because each try costs a new layout and a Wall can have many long texts.
  let fits = 20
  let tooBig = 100
  while (tooBig - fits > 4) {
    const middle = Math.round((fits + tooBig) / 2)
    setScale(middle)
    if (isTooFull(note)) tooBig = middle
    else fits = middle
  }
  setScale(fits)
}

function isTooFull(note: HTMLElement) {
  return note.scrollHeight > note.clientHeight || note.scrollWidth > note.clientWidth
}

type Props = {
  rejection: PlacedRejection
  isSelected?: boolean
  /** Without this, for example in a Snapshot, a person cannot select the Note. */
  onSelect?: (id: string) => void
  isMoving?: boolean
  /** Without this, a person cannot move the Note. */
  moves?: NoteMoves
}

export const Note = memo(function Note({ rejection, isSelected = false, onSelect, isMoving = false, moves }: Props) {
  const note = useRef<HTMLElement>(null)
  useDrag(
    note,
    '.wall',
    moves && {
      onPickUp: () => moves.pickUp(rejection.id),
      onMove: moves.drag,
      onDrop: moves.drop,
      onCancel: moves.cancel,
    },
  )

  useLayoutEffect(() => {
    const fit = () => fitText(note.current!)
    fit()
    // A font that arrives later changes the size of the text.
    document.fonts.addEventListener('loadingdone', fit)
    return () => document.fonts.removeEventListener('loadingdone', fit)
  }, [rejection.who, rejection.detail, rejection.size])

  return (
    <article
      ref={note}
      className={['note', isSelected && 'selected', isMoving && 'moving'].filter(Boolean).join(' ')}
      style={look(rejection)}
      aria-label={rejection.who}
      {...(onSelect && {
        // Only on the Wall itself. A Snapshot shows the same Note a second time.
        id: rejection.id,
        tabIndex: 0,
        'aria-description': isSelected ? 'Selected. Press an arrow key to move it, or Tab to change it.' : 'Press Enter to select it.',
        onClick: () => onSelect(rejection.id),
        onKeyDown: (event: KeyboardEvent) => {
          if (event.key === 'Enter') onSelect(rejection.id)
          const direction = ARROW_KEYS[event.key]
          if (!direction || !moves || !isSelected || event.altKey || event.ctrlKey || event.metaKey) return
          // Otherwise the page or the area of the Wall scrolls too.
          event.preventDefault()
          moves.step(rejection.id, { x: direction.x * KEY_STEP, y: direction.y * KEY_STEP })
        },
      })}
    >
      <strong>{rejection.who}</strong>
      {rejection.detail && <span>{rejection.detail}</span>}
      <time dateTime={rejection.date}>{formatDay(rejection.date)}</time>
    </article>
  )
})

/**
 * A Note in a Snapshot whose text is hidden. It gets no name and no Detail at all, so nothing in the
 * picture can depend on them. The shapes are the same on every Note.
 */
export const HiddenNote = memo(function HiddenNote({ date, ...placement }: Placement & Pick<Rejection, 'date'>) {
  return (
    <article className="note" style={look(placement)}>
      <div className="hidden-text">
        <i />
        <i />
        <i />
      </div>
      <time dateTime={date}>{formatDay(date)}</time>
    </article>
  )
})

/**
 * Shown until the person adds the first Rejection, where the first real Note will hang. It is not a Rejection, so it
 * is never saved or counted.
 */
export function ExampleNote() {
  return (
    <article className="note example" style={look(newPlacement([]))} aria-label="Example Note">
      <strong>Dream Job Inc.</strong>
      <span>5 interviews, then no</span>
      <small>Example</small>
    </article>
  )
}
