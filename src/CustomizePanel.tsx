import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Choices } from './Choices'
import { STICKERS } from './stickers'
import {
  backgroundOf,
  handwritingOf,
  stickersOf,
  TITLE_LIMIT,
  titleOf,
  type Background,
  type Handwriting,
  type StickerKind,
  type Wall,
  type WallEdit,
} from './wall'

const BACKGROUND_CHOICES: { value: Background; label: string; background: Background }[] = [
  { value: 'cork', label: 'Cork', background: 'cork' },
  { value: 'brick', label: 'Painted brick', background: 'brick' },
  { value: 'chalkboard', label: 'Chalkboard', background: 'chalkboard' },
  { value: 'paper', label: 'Paper', background: 'paper' },
]

const HANDWRITING_CHOICES: { value: Handwriting; label: string; handwriting: Handwriting }[] = [
  { value: 'gochi-hand', label: 'Gochi Hand', handwriting: 'gochi-hand' },
  { value: 'patrick-hand', label: 'Patrick Hand', handwriting: 'patrick-hand' },
  { value: 'caveat', label: 'Caveat', handwriting: 'caveat' },
]

/** Only one part shows at a time, so that on a phone each part fits in the panel and all three names are in view. */
const PARTS = ['Wall', 'Handwriting', 'Stickers'] as const

type Props = {
  wall: Wall
  /** Applies at once. */
  onEdit: (edit: WallEdit) => void
  /** Puts a sticker on the visible part of the Wall. `panelBottom` is where this panel ends in the window. */
  onStick: (kind: StickerKind, panelBottom: number) => void
  onClose: () => void
}

/** The choices for the look of the whole Wall. It stays at the top of the window, so each change is visible at once. */
export function CustomizePanel({ wall, onEdit, onStick, onClose }: Props) {
  const panel = useRef<HTMLDivElement>(null)
  const [part, setPart] = useState<(typeof PARTS)[number]>('Wall')
  /** What the person types, with the spaces that the saved title does not have. Null while the field has no focus. */
  const [typedTitle, setTypedTitle] = useState<string | null>(null)

  /** For screen readers, because the focus stays in the panel. The number makes each message a new one. */
  const [news, setNews] = useState('')

  function stick(kind: StickerKind) {
    onStick(kind, panel.current!.getBoundingClientRect().bottom)
    setNews(`${STICKERS[kind].name} sticker added. Stickers on the Wall: ${stickersOf(wall).length + 1}.`)
  }

  // Not the title field: on a phone, the keyboard would then cover most of the Wall.
  useEffect(() => panel.current!.focus({ preventScroll: true }), [])

  // The CSS uses it, so that the browser does not scroll a Note to a place behind the panel.
  useLayoutEffect(() => {
    const element = panel.current!
    const page = document.documentElement
    const measure = () => page.style.setProperty('--panel-height', `${element.offsetHeight}px`)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => {
      observer.disconnect()
      page.style.removeProperty('--panel-height')
    }
  }, [])

  function closeOnEscape(event: KeyboardEvent) {
    // Escape can also cancel a character that is not finished, for example in Japanese.
    if (event.key !== 'Escape' || event.nativeEvent.isComposing) return
    // Otherwise it also closes the controls of a selected Note, and drops the text in them.
    event.stopPropagation()
    onClose()
  }

  function changePartWithKeys(event: KeyboardEvent<HTMLElement>) {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
    if (!step) return
    event.preventDefault()
    const next = (PARTS.indexOf(part) + step + PARTS.length) % PARTS.length
    setPart(PARTS[next]!)
    ;(event.currentTarget.children[next] as HTMLElement).focus()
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
      <div className="parts" role="tablist" aria-label="What to customize" onKeyDown={changePartWithKeys}>
        {PARTS.map((name) => (
          <button
            key={name}
            role="tab"
            id={`part-${name}`}
            aria-selected={name === part}
            aria-controls="part"
            tabIndex={name === part ? 0 : -1}
            onClick={() => setPart(name)}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="part" id="part" role="tabpanel" aria-labelledby={`part-${part}`}>
        {part === 'Wall' && (
          <>
            <label className="title-field">
              Title
              <input
                // Not what the person typed before another tab changed the title or loaded a backup.
                value={typedTitle !== null && typedTitle.trim() === wall.title ? typedTitle : titleOf(wall)}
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
          </>
        )}
        {part === 'Handwriting' && (
          <Choices
            name="Handwriting"
            choices={HANDWRITING_CHOICES}
            value={handwritingOf(wall)}
            onPick={(handwriting) => onEdit({ handwriting })}
          />
        )}
        {part === 'Stickers' && (
          <div className="sticker-choices" role="group" aria-label="Stickers">
            {(Object.keys(STICKERS) as StickerKind[]).map((kind) => (
              <button key={kind} aria-label={STICKERS[kind].name} title={STICKERS[kind].name} onClick={() => stick(kind)}>
                <img src={STICKERS[kind].image} alt="" />
              </button>
            ))}
          </div>
        )}
        <span className="news" aria-live="polite">
          {news}
        </span>
      </div>
      <button className="button close" onClick={onClose}>
        Done
      </button>
    </div>
  )
}
