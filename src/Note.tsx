import type { Rejection } from './wall'
import { formatDay } from './day'

const COLORS = ['#ffe45c', '#ff9ec4', '#8fe3c0', '#8fd0ff', '#ffb765']

/** The index picks a color and a small tilt, so that neighbors differ. */
function look(index: number) {
  return { background: COLORS[index % COLORS.length], rotate: `${(((index * 37) % 9) - 4) * 0.9}deg` }
}

export function Note({ rejection, index }: { rejection: Rejection; index: number }) {
  return (
    <article className="note" style={look(index)} aria-label={rejection.who}>
      <strong>{rejection.who}</strong>
      {rejection.detail && <span>{rejection.detail}</span>}
      <time dateTime={rejection.date}>{formatDay(rejection.date)}</time>
    </article>
  )
}

/** Shown on the first visit only. It is not a Rejection, so it is never saved or counted. */
export function ExampleNote() {
  return (
    <article className="note example" style={look(0)} aria-label="Example Note">
      <strong>Dream Job Inc.</strong>
      <span>5 interviews, then no</span>
      <small>Example</small>
    </article>
  )
}
