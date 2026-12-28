import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { Note } from './Note'
import { loadFonts, paint } from './paint'
import { WALL_WIDTH, wallHeight } from './placement'
import type { Wall } from './wall'
import { WallHeading } from './WallHeading'

/** Safari on phones makes no canvas with more pixels. */
const MAX_PIXELS = 16_000_000

const SITE_ADDRESS = import.meta.env.VITE_SITE_ADDRESS?.trim()

/** What a Snapshot shows. It uses the same elements and styles as the page. */
function SnapshotSheet({ wall }: { wall: Wall }) {
  return (
    <div className="snapshot">
      <WallHeading count={wall.rejections.length} />
      <div className="wall" style={{ width: WALL_WIDTH, height: wallHeight(wall.rejections) }}>
        {wall.rejections.map((rejection) => (
          <Note key={rejection.id} rejection={rejection} />
        ))}
      </div>
      {SITE_ADDRESS && <p className="site-address">{SITE_ADDRESS}</p>}
    </div>
  )
}

/** Turns a Wall into a picture: a PNG file. Rejects if the browser cannot make it. */
export async function drawSnapshot(wall: Wall): Promise<Blob> {
  const host = document.createElement('div')
  host.className = 'snapshot-host'
  document.body.append(host)
  const root = createRoot(host)
  try {
    // An effect of React can call this function, and `flushSync` does not work inside an effect.
    await Promise.resolve()
    const layOut = (key: string) => flushSync(() => root.render(<SnapshotSheet key={key} wall={wall} />))
    layOut('to find the fonts')
    await loadFonts(host)
    // A new layout, because the text of a Note is fitted when the Note is created.
    layOut('to paint')
    const sheet = host.firstElementChild as HTMLElement
    const { width, height } = sheet.getBoundingClientRect()
    const scale = Math.min(2, Math.sqrt(MAX_PIXELS / (width * height)))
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
