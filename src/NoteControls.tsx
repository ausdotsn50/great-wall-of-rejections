import { useRef, type SubmitEvent } from 'react'
import { flushSync } from 'react-dom'
import { Choices } from './Choices'
import { ItemControls } from './ItemControls'
import { COLORS } from './Note'
import type { NoteSize } from './placement'
import { RejectionFields } from './RejectionFields'
import { attachmentOf, type Attachment, type NoteColor, type NoteLook, type PlacedRejection, type RejectionEdit } from './wall'

const COLOR_LABELS: Record<NoteColor, string> = {
  yellow: 'Yellow',
  pink: 'Pink',
  green: 'Green',
  blue: 'Blue',
  orange: 'Orange',
  white: 'White',
}

const COLOR_CHOICES = (Object.keys(COLOR_LABELS) as NoteColor[]).map((value) => ({
  value,
  label: COLOR_LABELS[value],
  color: COLORS[value],
}))

const SIZE_CHOICES: { value: NoteSize; label: string }[] = [
  { value: 'small', label: 'Small' },
  { value: 'medium', label: 'Medium' },
  { value: 'large', label: 'Large' },
]

const ATTACHMENT_CHOICES: { value: Attachment; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'pin', label: 'Pin' },
  { value: 'tape', label: 'Tape' },
]

type Props = {
  rejection: PlacedRejection
  /** What the person changed in the fields and did not save yet. */
  edit: RejectionEdit
  onEdit: (edit: RejectionEdit) => void
  /** The person picked another look. It applies at once, and the fields keep their text. */
  onLookChange: (look: Partial<NoteLook>) => void
  onSave: () => void
  onCancel: () => void
  onDelete: () => void
  /** Another tab deleted the Note, and the focus was on the Note or in the controls. */
  onFocusLost: () => void
}

/** The controls of the selected Note. */
export function NoteControls({ rejection, edit, onEdit, onLookChange, onSave, onCancel, onDelete, onFocusLost }: Props) {
  const form = useRef<HTMLFormElement>(null)
  const whoInput = useRef<HTMLInputElement>(null)

  function pick(look: Partial<NoteLook>) {
    // The controls follow a Note that gets another size, so they must be in their new place first.
    flushSync(() => onLookChange(look))
    form.current?.scrollIntoView({ block: 'nearest' })
  }

  function submit(event: SubmitEvent) {
    event.preventDefault()
    if (edit.who !== undefined && !edit.who.trim()) whoInput.current?.focus()
    else onSave()
  }

  return (
    <ItemControls
      form={form}
      id={rejection.id}
      label={`Change ${rejection.who}`}
      onSubmit={submit}
      onCancel={onCancel}
      onFocusLost={onFocusLost}
    >
      <RejectionFields value={{ ...rejection, ...edit }} onChange={onEdit} whoInput={whoInput} />
      <Choices name="Color" choices={COLOR_CHOICES} value={rejection.color} onPick={(color) => pick({ color })} />
      <Choices name="Size" choices={SIZE_CHOICES} value={rejection.size} onPick={(size) => pick({ size })} />
      <Choices
        name="Attach with"
        choices={ATTACHMENT_CHOICES}
        value={attachmentOf(rejection)}
        onPick={(attachment) => pick({ attachment })}
      />
      <div className="actions">
        <button className="button">Save</button>
        <button className="button" type="button" onClick={onDelete}>
          Delete
        </button>
      </div>
    </ItemControls>
  )
}
