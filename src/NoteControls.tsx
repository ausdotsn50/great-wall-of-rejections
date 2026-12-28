import { useEffect, useRef, type KeyboardEvent, type SubmitEvent } from 'react'
import { useNextToNote } from './nextToNote'
import { RejectionFields } from './RejectionFields'
import type { Rejection, RejectionEdit } from './wall'

type Props = {
  rejection: Rejection
  /** What the person changed in the fields and did not save yet. */
  edit: RejectionEdit
  onEdit: (edit: RejectionEdit) => void
  onSave: () => void
  onCancel: () => void
  onDelete: () => void
  /** Another tab deleted the Note, and the focus was on the Note or in the controls. */
  onFocusLost: () => void
}

/**
 * The controls of the selected Note. They are next to the Note, but outside the Wall: the Wall can
 * be scaled down, and in "Read" its area cuts off what does not fit.
 */
export function NoteControls({ rejection, edit, onEdit, onSave, onCancel, onDelete, onFocusLost }: Props) {
  const { id } = rejection
  const form = useRef<HTMLFormElement>(null)
  const whoInput = useRef<HTMLInputElement>(null)
  useNextToNote(form, id)

  useEffect(() => {
    function closeOnEscape(event: globalThis.KeyboardEvent) {
      // Escape can also cancel a character that is not finished, for example in Japanese.
      if (event.key !== 'Escape' || event.isComposing) return
      // If the person already moved on to another element, the focus stays there.
      if (form.current!.contains(document.activeElement)) document.getElementById(id)?.focus()
      onCancel()
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [onCancel, id])

  const focusLost = useRef(onFocusLost)
  useEffect(() => {
    focusLost.current = onFocusLost
  })
  useEffect(
    () => () => {
      // Runs after the Note and the controls left the page. A deletion on this page moves the focus itself.
      const isFocusLost = !document.activeElement || document.activeElement === document.body
      if (isFocusLost && !document.getElementById(id)) focusLost.current()
    },
    [id],
  )

  // The controls come just after their Note in the Tab order, although they are elsewhere in the page.
  useEffect(() => {
    const note = document.getElementById(id)
    function enterControls(event: globalThis.KeyboardEvent) {
      if (event.key !== 'Tab' || event.shiftKey) return
      event.preventDefault()
      whoInput.current?.focus()
    }
    note?.addEventListener('keydown', enterControls)
    return () => note?.removeEventListener('keydown', enterControls)
  }, [id])

  function leaveControls(event: KeyboardEvent) {
    if (event.key !== 'Tab') return
    const isFirst = event.target === whoInput.current
    const isLast = event.target === form.current?.querySelector('button:last-of-type')
    if (event.shiftKey ? !isFirst : !isLast) return
    // From the last control, the browser itself then moves on to what comes after the Note.
    if (event.shiftKey) event.preventDefault()
    document.getElementById(id)?.focus()
  }

  function submit(event: SubmitEvent) {
    event.preventDefault()
    if (edit.who !== undefined && !edit.who.trim()) whoInput.current?.focus()
    else onSave()
  }

  return (
    <form
      ref={form}
      className="controls fields"
      role="group"
      aria-label={`Change ${rejection.who}`}
      onSubmit={submit}
      onKeyDown={leaveControls}
    >
      <RejectionFields value={{ ...rejection, ...edit }} onChange={onEdit} whoInput={whoInput} />
      <div className="actions">
        <button className="button">Save</button>
        <button className="button" type="button" onClick={onDelete}>
          Delete
        </button>
      </div>
    </form>
  )
}
