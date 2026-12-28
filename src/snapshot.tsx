import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import {
  HEADING_HEIGHT,
  PICTURE_HEIGHTS,
  PICTURE_SCALE,
  PICTURE_WIDTH,
  windowHeight,
  type Frame,
  type FrameShape,
} from './frame'
import { HiddenNote, Note } from './Note'
import { loadFonts, paint } from './paint'
import { WALL_WIDTH, wallHeight } from './placement'
import { Sticker } from './Sticker'
import { backgroundOf, handwritingOf, spacesOf, stickersOf, titleOf, type Wall } from './wall'
import { WallHeading } from './WallHeading'

/** Safari on phones makes no canvas with more pixels. */
const MAX_PIXELS = 16_000_000

const SITE_ADDRESS = import.meta.env.VITE_SITE_ADDRESS?.trim()

/** What the person chose in the preview. It never changes the Wall itself. */
export type SnapshotChoice = {
  shape: 'whole' | FrameShape
  /** The part of the Wall in a square or a portrait. The whole Wall does not use it. */
  frame: Frame
  /** The Rejections whose name and Detail are hidden. */
  hidden: ReadonlySet<string>
}

type SheetProps = { wall: Wall; choice: SnapshotChoice }

/** What a Snapshot shows. It uses the same elements and styles as the page. */
export function SnapshotSheet({ wall, choice }: SheetProps) {
  const { shape, frame, hidden } = choice
  const background = backgroundOf(wall)
  const handwriting = handwritingOf(wall)
  const heading = (
    <WallHeading
      title={titleOf(wall)}
      count={wall.rejections.length}
      handwriting={handwriting}
      hasFixedHeight={shape !== 'whole'}
    />
  )
  const items = <SnapshotItems wall={wall} hidden={hidden} />
  const address = SITE_ADDRESS && <p className="site-address">{SITE_ADDRESS}</p>
  const size = { width: WALL_WIDTH, height: wallHeight(spacesOf(wall)) }
  if (shape === 'whole') {
    return (
      <div className="snapshot" data-background={background} data-handwriting={handwriting}>
        {heading}
        <div className="wall" style={size}>
          {items}
        </div>
        {address}
      </div>
    )
  }
  const scale = PICTURE_WIDTH / frame.width
  return (
    <div
      className="snapshot framed"
      data-background={background}
      data-handwriting={handwriting}
      style={{ width: PICTURE_WIDTH, height: PICTURE_HEIGHTS[shape] }}
    >
      <div className="snapshot-heading" style={{ height: HEADING_HEIGHT }}>
        {heading}
      </div>
      <div className="snapshot-window" style={{ height: windowHeight(shape) }}>
        <div className="wall" style={{ ...size, left: -frame.x * scale, top: -frame.y * scale, scale }}>
          {items}
        </div>
      </div>
      {address}
    </div>
  )
}

/** The Notes with the hidden text already replaced, and the stickers above them. */
export function SnapshotItems({ wall, hidden }: { wall: Wall; hidden: ReadonlySet<string> }) {
  return (
    <>
      {wall.rejections.map((rejection) => {
        const { id, date, x, y, size, tilt, color, attachment } = rejection
        const placement = { x, y, size, tilt, color, attachment }
        if (hidden.has(id)) return <HiddenNote key={id} date={date} {...placement} />
        return <Note key={id} rejection={rejection} handwriting={handwritingOf(wall)} />
      })}
      {stickersOf(wall).map((sticker) => (
        <Sticker key={sticker.id} sticker={sticker} />
      ))}
    </>
  )
}

/** Turns a Wall and the choice into a picture: a PNG file. Rejects if the browser cannot make it. */
export async function drawSnapshot(wall: Wall, choice: SnapshotChoice): Promise<Blob> {
  const host = document.createElement('div')
  host.className = 'snapshot-host'
  document.body.append(host)
  const root = createRoot(host)
  try {
    // An effect of React can call this function, and `flushSync` does not work inside an effect.
    await Promise.resolve()
    const layOut = (key: string) => flushSync(() => root.render(<SnapshotSheet key={key} wall={wall} choice={choice} />))
    layOut('to find the fonts')
    await loadFonts(host)
    // A new layout, because the text of a Note is fitted when the Note is created.
    layOut('to paint')
    const sheet = host.firstElementChild as HTMLElement
    const { width, height } = sheet.getBoundingClientRect()
    const scale =
      choice.shape === 'whole' ? Math.min(2, Math.sqrt(MAX_PIXELS / (width * height))) : PICTURE_SCALE
    return await toPng(await paint(sheet, scale))
  } finally {
    root.unmount()
    host.remove()
  }
}

function toPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((png) => (png ? resolve(png) : reject(new Error('The browser made no picture.'))))
  })
}
