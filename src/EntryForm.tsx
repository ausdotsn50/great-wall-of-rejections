import { useRef, useState, type SubmitEvent } from 'react'
import { today } from './day'
import { ENTRY_POSITION } from './placement'
import { DETAIL_LIMIT, WHO_LIMIT, type Rejection } from './wall'

/** What the person typed in the form and did not add yet. */
export type Draft = {
  who: string
  detail: string
  /** Null until the person picks a date. The form then shows the current day. */
  date: string | null
}

export const emptyDraft: Draft = { who: '', detail: '', date: null }

type Props = {
  draft: Draft
  onDraftChange: (draft: Draft) => void
  onAdd: (rejection: Rejection) => void
  /** On the Wall the form is a blank note. Elsewhere it is a normal block. */
  isOnWall: boolean
}

export function EntryForm({ draft, onDraftChange, onAdd, isOnWall }: Props) {
  const { who, detail } = draft
  const [currentDay, setCurrentDay] = useState(today)
  const whoInput = useRef<HTMLInputElement>(null)

  function submit(event: SubmitEvent) {
    event.preventDefault()
    whoInput.current?.focus()
    if (!who.trim()) return

    onAdd({
      id: crypto.randomUUID(),
      who: who.trim(),
      detail: detail.trim(),
      date: draft.date || today(),
    })
    onDraftChange(emptyDraft)
  }

  return (
    // The focus event also moves the date to the new day on a page that stays open overnight.
    <form
      className={isOnWall ? 'note entry' : 'note entry above-wall'}
      style={isOnWall ? { left: ENTRY_POSITION.x, top: ENTRY_POSITION.y } : undefined}
      onSubmit={submit}
      onFocus={() => setCurrentDay(today())}
    >
      <input
        ref={whoInput}
        className="who"
        aria-label="Who said no?"
        placeholder="Who said no?"
        autoComplete="off"
        required
        maxLength={WHO_LIMIT}
        value={who}
        onChange={(event) => onDraftChange({ ...draft, who: event.target.value })}
      />
      <input
        aria-label="Detail (optional)"
        placeholder="Detail (optional)"
        autoComplete="off"
        maxLength={DETAIL_LIMIT}
        value={detail}
        onChange={(event) => onDraftChange({ ...draft, detail: event.target.value })}
      />
      <input
        aria-label="Date"
        type="date"
        max="9999-12-31"
        value={draft.date ?? currentDay}
        onChange={(event) => onDraftChange({ ...draft, date: event.target.value })}
      />
      <button>Stick it</button>
    </form>
  )
}
