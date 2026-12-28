import { memo, useLayoutEffect, useRef } from 'react'
import { formatDay } from './day'
import { newPlacement, type NoteColor, type PlacedRejection, type Placement } from './wall'

const COLORS: Record<NoteColor, string> = {
  yellow: '#ffe45c',
  pink: '#ff9ec4',
  green: '#8fe3c0',
  blue: '#8fd0ff',
  orange: '#ffb765',
}

function look({ x, y, tilt, color }: Placement) {
  return { left: x, top: y, rotate: `${tilt}deg`, background: COLORS[color] }
}

/** All Notes have a fixed size, so a long text gets smaller until it fits. */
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

export const Note = memo(function Note({ rejection }: { rejection: PlacedRejection }) {
  const note = useRef<HTMLElement>(null)

  useLayoutEffect(() => {
    const fit = () => fitText(note.current!)
    fit()
    // A font that arrives later changes the size of the text.
    document.fonts.addEventListener('loadingdone', fit)
    return () => document.fonts.removeEventListener('loadingdone', fit)
  }, [rejection.who, rejection.detail])

  return (
    <article
      ref={note}
      id={rejection.id}
      className="note"
      style={look(rejection)}
      aria-label={rejection.who}
    >
      <strong>{rejection.who}</strong>
      {rejection.detail && <span>{rejection.detail}</span>}
      <time dateTime={rejection.date}>{formatDay(rejection.date)}</time>
    </article>
  )
})

/**
 * Shown on the first visit only, where the first real Note will hang. It is not a Rejection, so it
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
