import { useRef } from 'react'
import { ItemControls } from './ItemControls'
import { STICKERS } from './stickers'
import type { Sticker } from './wall'

type Props = {
  sticker: Sticker
  onCancel: () => void
  onDelete: () => void
  onFocusLost: () => void
}

/** The controls of the selected sticker. A sticker has no look to change, so this only deletes it. */
export function StickerControls({ sticker, onCancel, onDelete, onFocusLost }: Props) {
  const form = useRef<HTMLFormElement>(null)
  return (
    <ItemControls
      form={form}
      id={sticker.id}
      label={`Change ${STICKERS[sticker.kind].name} sticker`}
      onCancel={onCancel}
      onFocusLost={onFocusLost}
    >
      <div className="actions">
        <button className="button" type="button" onClick={onDelete}>
          Delete
        </button>
      </div>
    </ItemControls>
  )
}
