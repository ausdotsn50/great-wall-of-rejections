import { useEffect, useRef, type KeyboardEvent, type ReactNode, type RefObject, type SubmitEvent } from 'react'
import { useNextToItem } from './nextToItem'

type Props = {
  form: RefObject<HTMLFormElement | null>
  /** The id of the selected Note or sticker. */
  id: string
  label: string
  children: ReactNode
  onSubmit?: (event: SubmitEvent) => void
  onCancel: () => void
  /** Another tab deleted the Note or sticker, and the focus was on it or in the controls. */
  onFocusLost: () => void
}

/**
 * The box with the controls of a selected Note or sticker. They are next to it, but outside the Wall:
 * the Wall can be scaled down, and in "Read" its area cuts off what does not fit.
 */
export function ItemControls({ form, id, label, children, onSubmit, onCancel, onFocusLost }: Props) {
  useNextToItem(form, id)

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
  }, [form, onCancel, id])

  const focusLost = useRef(onFocusLost)
  useEffect(() => {
    focusLost.current = onFocusLost
  })
  useEffect(
    () => () => {
      // Runs after the Note or sticker and the controls left the page. A deletion on this page moves the focus itself.
      const isFocusLost = !document.activeElement || document.activeElement === document.body
      if (isFocusLost && !document.getElementById(id)) focusLost.current()
    },
    [id],
  )

  // The controls come just after their Note or sticker in the Tab order, although they are elsewhere in the page.
  useEffect(() => {
    const item = document.getElementById(id)
    function enterControls(event: globalThis.KeyboardEvent) {
      if (event.key !== 'Tab' || event.shiftKey) return
      event.preventDefault()
      firstControl(form)?.focus()
    }
    item?.addEventListener('keydown', enterControls)
    return () => item?.removeEventListener('keydown', enterControls)
  }, [form, id])

  function leaveControls(event: KeyboardEvent) {
    if (event.key !== 'Tab') return
    const isFirst = event.target === firstControl(form)
    const isLast = event.target === form.current?.querySelector('button:last-of-type')
    if (event.shiftKey ? !isFirst : !isLast) return
    // From the last control, the browser itself then moves on to what comes after the Note or sticker.
    if (event.shiftKey) event.preventDefault()
    document.getElementById(id)?.focus()
  }

  return (
    <form
      ref={form}
      className="controls fields"
      role="group"
      aria-label={label}
      onSubmit={onSubmit}
      onKeyDown={leaveControls}
    >
      {children}
    </form>
  )
}

function firstControl(form: RefObject<HTMLFormElement | null>) {
  return form.current?.querySelector<HTMLElement>('input, button')
}
