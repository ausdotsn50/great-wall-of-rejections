type Choice<Value extends string> = {
  value: Value
  label: string
  /** Shows the choice as a field of this color. The label is then only a name for screen readers. */
  color?: string
}

type Props<Value extends string> = {
  /** Says what the person chooses. Also the name of the group. */
  name: string
  choices: readonly Choice<Value>[]
  value: Value
  onPick: (value: Value) => void
}

/** One row of choices in the controls of a Note. A choice applies at once. */
export function Choices<Value extends string>({ name, choices, value, onPick }: Props<Value>) {
  return (
    <fieldset className="pick" aria-label={name}>
      {choices.map((choice) => (
        <label key={choice.value} style={{ background: choice.color }} title={choice.color && choice.label}>
          <input
            type="radio"
            name={name}
            aria-label={choice.label}
            checked={choice.value === value}
            onChange={(event) => {
              // Safari does not focus a radio button after a click, and Escape then forgets the Note.
              event.currentTarget.focus()
              onPick(choice.value)
            }}
          />
          {!choice.color && choice.label}
        </label>
      ))}
    </fieldset>
  )
}
