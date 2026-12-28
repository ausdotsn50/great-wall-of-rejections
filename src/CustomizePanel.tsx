import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Choices } from './Choices'
import { backgroundOf, TITLE_LIMIT, titleOf, type Background, type Wall, type WallEdit } from './wall'

const BACKGROUND_CHOICES: { value: Background; label: string; background: Background }[] = [
  { value: 'cork', label: 'Cork', background: 'cork' },
  { value: 'brick', label: 'Painted brick', background: 'brick' },
  { value: 'chalkboard', label: 'Chalkboard', background: 'chalkboard' },
  { value: 'paper', label: 'Paper', background: 'paper' },
]

type Props = {
  wall: Wall
  /** Applies at once. */
  onEdit: (edit: WallEdit) => void
  onClose: () => void
}

/** The choices for the look of the whole Wall. It stays at the top of the window, so each change is visible at once. */
export function CustomizePanel({ wall, onEdit, onClose }: Props) {
  const panel = useRef<HTMLDivElement>(null)
  /** What the person types, with the spaces that the saved title does not have. Null while the field has no focus. */
  const [typedTitle, setTypedTitle] = useState<string | null>(null)

  // Not the title field: on a phone, the keyboard would then cover most of the Wall.
  useEffect(() => panel.current!.focus({ preventScroll: true }), [])

  function closeOnEscape(event: KeyboardEvent) {
    // Escape can also cancel a character that is not finished, for example in Japanese.
    if (event.key !== 'Escape' || event.nativeEvent.isComposing) return
    // Otherwise it also closes the controls of a selected Note, and drops the text in them.
    event.stopPropagation()
    onClose()
  }

  return (
    <div
      ref={panel}
      className="customize fields"
      role="group"
      aria-label="Customize"
      tabIndex={-1}
      onKeyDown={closeOnEscape}
    >
      <label className="title-field">
        Title
        <input
          value={typedTitle ?? titleOf(wall)}
          maxLength={TITLE_LIMIT}
          autoComplete="off"
          onChange={(event) => {
            setTypedTitle(event.target.value)
            onEdit({ title: event.target.value })
          }}
          onBlur={() => setTypedTitle(null)}
        />
      </label>
      <Choices
        name="Background"
        choices={BACKGROUND_CHOICES}
        value={backgroundOf(wall)}
        onPick={(background) => onEdit({ background })}
      />
      <button className="button" onClick={onClose}>
        Done
      </button>
    </div>
  )
}
