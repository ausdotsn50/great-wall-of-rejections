import { memo, useRef } from 'react'
import { formatDay } from './day'
import { useFittedText } from './fittedText'
import pin from './pin.svg'
import { NOTE_SIZES } from './placement'
import tape from './tape.svg'
import { attachmentOf, emptyWall, newPlacement, type Handwriting, type NoteColor, type PlacedRejection, type Placement, type Rejection } from './wall'
import { classNames, useWallItem, type WallItemProps } from './wallItem'

export const COLORS: Record<NoteColor, string> = {
  yellow: '#ffe45c',
  pink: '#ff9ec4',
  green: '#8fe3c0',
  blue: '#8fd0ff',
  orange: '#ffb765',
  white: '#ffffff',
}

/** Where the Note hangs, and how large it is. */
export function place({ x, y, size, tilt }: Placement) {
  return { left: x, top: y, width: NOTE_SIZES[size], height: NOTE_SIZES[size], rotate: `${tilt}deg` }
}

const ATTACHMENTS = { pin, tape }

/** The pin or the tape of a Note. It says nothing about the text, so a hidden Note shows it too. */
function Attached({ to }: { to: Placement }) {
  const kind = attachmentOf(to)
  return kind === 'none' ? null : <img className={`attachment ${kind}`} src={ATTACHMENTS[kind]} alt="" />
}

function look(placement: Placement) {
  return { ...place(placement), background: COLORS[placement.color] }
}

type Props = WallItemProps & {
  rejection: PlacedRejection
  /** The style of the text around the Note. The text must fit again when it changes. */
  handwriting: Handwriting
}

export const Note = memo(function Note({ rejection, handwriting, ...props }: Props) {
  const note = useRef<HTMLElement>(null)
  const item = useWallItem(note, rejection.id, props)
  useFittedText(note, `${handwriting} ${rejection.size} ${rejection.who} ${rejection.detail}`)

  return (
    <article ref={note} className={classNames('note', props)} style={look(rejection)} aria-label={rejection.who} {...item}>
      <Attached to={rejection} />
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
      <Attached to={placement} />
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
 * Shown until the person adds the first Rejection, where the first real Note will hang if no sticker is there. It is
 * not a Rejection, so it is never saved or counted.
 */
export function ExampleNote() {
  return (
    <article className="note example" style={look(newPlacement(emptyWall))} aria-label="Example Note">
      <strong>Dream Job Inc.</strong>
      <span>5 interviews, then no</span>
      <small>Example</small>
    </article>
  )
}
