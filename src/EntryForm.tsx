import { useRef, useState, type SubmitEvent } from 'react'
import { today } from './day'
import { DETAIL_LIMIT, WHO_LIMIT, type Rejection } from './wall'

export function EntryForm({ onAdd }: { onAdd: (rejection: Rejection) => void }) {
  const [who, setWho] = useState('')
  const [detail, setDetail] = useState('')
  const [currentDay, setCurrentDay] = useState(today)
  /** Null until the person picks a date. The form then shows the current day. */
  const [pickedDate, setPickedDate] = useState<string | null>(null)
  const whoInput = useRef<HTMLInputElement>(null)

  function submit(event: SubmitEvent) {
    event.preventDefault()
    whoInput.current?.focus()
    if (!who.trim()) return

    onAdd({
      id: crypto.randomUUID(),
      who: who.trim(),
      detail: detail.trim(),
      date: pickedDate || today(),
    })
    setWho('')
    setDetail('')
    setPickedDate(null)
  }

  return (
    // The focus event also moves the date to the new day on a page that stays open overnight.
    <form className="note entry" onSubmit={submit} onFocus={() => setCurrentDay(today())}>
      <input
        ref={whoInput}
        className="who"
        aria-label="Who said no?"
        placeholder="Who said no?"
        autoComplete="off"
        required
        maxLength={WHO_LIMIT}
        value={who}
        onChange={(event) => setWho(event.target.value)}
      />
      <input
        aria-label="Detail (optional)"
        placeholder="Detail (optional)"
        autoComplete="off"
        maxLength={DETAIL_LIMIT}
        value={detail}
        onChange={(event) => setDetail(event.target.value)}
      />
      <input
        aria-label="Date"
        type="date"
        max="9999-12-31"
        value={pickedDate ?? currentDay}
        onChange={(event) => setPickedDate(event.target.value)}
      />
      <button>Stick it</button>
    </form>
  )
}
