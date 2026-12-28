import { memo, useRef } from 'react'
import { STICKER_SIZE } from './placement'
import { STICKERS } from './stickers'
import type { Sticker as PlacedSticker } from './wall'
import { classNames, useWallItem, type WallItemProps } from './wallItem'

/** A sticker on the Wall. It is above every Note, because it comes after them in the page. */
export const Sticker = memo(function Sticker({ sticker, ...props }: WallItemProps & { sticker: PlacedSticker }) {
  const element = useRef<HTMLDivElement>(null)
  const { id, kind, x, y } = sticker
  const { name, image } = STICKERS[kind]
  const item = useWallItem(element, id, props)

  return (
    <div
      ref={element}
      className={classNames('sticker', props)}
      style={{ left: x, top: y, width: STICKER_SIZE, height: STICKER_SIZE }}
      {...(item && {
        ...item,
        role: 'button',
        'aria-label': `${name} sticker`,
        onKeyDown(event) {
          item.onKeyDown(event)
          if (event.key !== ' ') return
          event.preventDefault()
          item.onClick()
        },
      })}
    >
      <img src={image} alt="" />
    </div>
  )
})
