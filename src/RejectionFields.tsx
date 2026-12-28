import type { RefObject } from 'react'
import { DETAIL_LIMIT, WHO_LIMIT, type Rejection, type RejectionEdit } from './wall'

type Props = {
  value: Omit<Rejection, 'id'>
  /** Gets only the part that the person changed. */
  onChange: (edit: RejectionEdit) => void
  whoInput: RefObject<HTMLInputElement | null>
}

/** The inputs for one Rejection, with the same limits for a new one and for a change. */
export function RejectionFields({ value, onChange, whoInput }: Props) {
  return (
    <>
      <input
        ref={whoInput}
        className="who"
        aria-label="Who said no?"
        placeholder="Who said no?"
        autoComplete="off"
        required
        maxLength={WHO_LIMIT}
        value={value.who}
        onChange={(event) => onChange({ who: event.target.value })}
      />
      <input
        aria-label="Detail (optional)"
        placeholder="Detail (optional)"
        autoComplete="off"
        maxLength={DETAIL_LIMIT}
        value={value.detail}
        onChange={(event) => onChange({ detail: event.target.value })}
      />
      <input
        aria-label="Date"
        type="date"
        max="9999-12-31"
        value={value.date}
        onChange={(event) => onChange({ date: event.target.value })}
      />
    </>
  )
}
