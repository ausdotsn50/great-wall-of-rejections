/**
 * Paints page elements on a canvas. The browser does the layout, and this reads the result: the
 * place of each box and line of text, and the computed styles. So the look has one source, the
 * elements and their CSS. The canvas uses the fonts of the page, so no font can arrive too late.
 *
 * It knows only the CSS that a Snapshot needs: `background-color`, one `background-image` that is a
 * tile with its own size, one outer `box-shadow`, `rotate` around the center, and text. It paints in
 * document order. If a Snapshot needs more, for example an `<img>` or `opacity`, add it here.
 */

/** Loads each font that the text in `root` uses. A font that cannot load is also missing on the page. */
export async function loadFonts(root: Element): Promise<void> {
  const texts = new Map<string, string>()
  for (const element of [root, ...root.querySelectorAll('*')]) {
    for (const node of element.childNodes) {
      if (!(node instanceof Text)) continue
      const font = fontOf(getComputedStyle(element))
      texts.set(font, (texts.get(font) ?? '') + node.data)
    }
  }
  await Promise.allSettled([...texts].map(([font, text]) => document.fonts.load(font, text)))
}

/**
 * Paints `root` on a new canvas at `scale` pixels per CSS pixel. It removes the rotation of the
 * elements to measure them, so `root` must be a copy that is thrown away.
 */
export async function paint(root: HTMLElement, scale: number): Promise<HTMLCanvasElement> {
  const elements = [root, ...root.querySelectorAll<HTMLElement>('*')]
  const tiles = await loadTiles(elements)
  const angles = new Map(elements.map((element) => [element, parseFloat(getComputedStyle(element).rotate)]))
  // The browser gives only the outer bounds of a rotated box.
  for (const element of elements) element.style.rotate = 'none'

  const origin = root.getBoundingClientRect()
  const canvas = document.createElement('canvas')
  canvas.width = Math.floor(origin.width * scale)
  canvas.height = Math.floor(origin.height * scale)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('The browser has no canvas for the picture.')
  context.scale(scale, scale)
  context.translate(-origin.x, -origin.y)
  paintElement(root)
  return canvas

  function paintElement(element: HTMLElement) {
    const style = getComputedStyle(element)
    const box = element.getBoundingClientRect()
    context!.save()
    const angle = angles.get(element)
    if (angle) {
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
      context!.translate(x, y)
      context!.rotate((angle * Math.PI) / 180)
      context!.translate(-x, -y)
    }
    paintShadow(context!, style, box)
    context!.fillStyle = style.backgroundColor
    context!.fillRect(box.x, box.y, box.width, box.height)
    const tile = tiles.get(style.backgroundImage)
    if (tile) paintTile(context!, tile, box, scale)
    for (const child of element.childNodes) {
      if (child instanceof Text) paintText(context!, child, style)
      else if (child instanceof HTMLElement) paintElement(child)
    }
    context!.restore()
  }
}

/** Loads the background images, by their computed `background-image`. */
async function loadTiles(elements: HTMLElement[]): Promise<Map<string, HTMLImageElement>> {
  const sources = new Set(elements.map((element) => getComputedStyle(element).backgroundImage))
  sources.delete('none')
  const tiles = new Map<string, HTMLImageElement>()
  await Promise.all(
    [...sources].map(async (source) => {
      const url = /^url\("(.*)"\)$/.exec(source)?.[1]
      if (!url) throw new Error(`A picture cannot show this background: ${source}`)
      tiles.set(source, await loadImage(url.replace(/\\(.)/g, '$1')))
    }),
  )
  return tiles
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error(`This image did not load: ${url}`))
    image.src = url
  })
}

function paintTile(context: CanvasRenderingContext2D, image: HTMLImageElement, box: DOMRect, scale: number) {
  // Drawn at the size of the picture first. A pattern made of the image itself is blurred.
  const tile = document.createElement('canvas')
  tile.width = Math.ceil(image.naturalWidth * scale)
  tile.height = Math.ceil(image.naturalHeight * scale)
  tile.getContext('2d')!.drawImage(image, 0, 0, tile.width, tile.height)
  const pattern = context.createPattern(tile, 'repeat')!
  pattern.setTransform(
    new DOMMatrix()
      .translate(box.x, box.y)
      .scale(image.naturalWidth / tile.width, image.naturalHeight / tile.height),
  )
  context.fillStyle = pattern
  context.fillRect(box.x, box.y, box.width, box.height)
}

function paintShadow(context: CanvasRenderingContext2D, style: CSSStyleDeclaration, box: DOMRect) {
  if (style.boxShadow === 'none') return
  // Browsers write a computed shadow as: color x y blur spread.
  const parts = /^(.+\)) (\S+)px (\S+)px (\S+)px (\S+)px$/.exec(style.boxShadow)
  if (!parts) throw new Error(`A picture cannot show this shadow: ${style.boxShadow}`)
  const [x, y, blur, spread] = parts.slice(2).map(Number) as [number, number, number, number]

  context.save()
  // A canvas does not scale or rotate a shadow with the shape, but CSS does.
  const { a, b, c, d } = context.getTransform()
  context.shadowColor = parts[1]!
  context.shadowOffsetX = a * x + c * y
  context.shadowOffsetY = b * x + d * y
  context.shadowBlur = blur * Math.hypot(a, b)
  // The shape that casts the shadow. The background of the element covers it.
  context.fillStyle = '#000'
  context.fillRect(box.x - spread, box.y - spread, box.width + 2 * spread, box.height + 2 * spread)
  context.restore()
}

function paintText(context: CanvasRenderingContext2D, node: Text, style: CSSStyleDeclaration) {
  context.font = fontOf(style)
  context.fillStyle = style.color
  const { fontBoundingBoxAscent: ascent, fontBoundingBoxDescent: descent } = context.measureText('')
  for (const { text, x, top, height } of linesOf(node)) {
    // Safari rounds the measures of a font on a canvas, but not on the page. The share is right in both.
    context.fillText(text, x, top + (height * ascent) / (ascent + descent))
  }
}

function fontOf({ fontStyle, fontWeight, fontSize, fontFamily }: CSSStyleDeclaration): string {
  return `${fontStyle} ${fontWeight} ${fontSize} ${fontFamily}`
}

type Line = { text: string; x: number; top: number; height: number }

/** Finds where the browser broke the text into lines. */
function linesOf(node: Text): Line[] {
  const lines: Line[] = []
  const range = document.createRange()
  let index = 0
  for (const character of node.data) {
    range.setStart(node, index)
    index += character.length
    range.setEnd(node, index)
    // At a line break, the end of the line before can give an extra box with no width.
    const box = [...range.getClientRects()].findLast(({ width }) => width > 0)
    let line = lines.at(-1)
    if (box && (!line || box.top > line.top + line.height / 2)) {
      line = { text: '', x: box.x, top: box.top, height: box.height }
      lines.push(line)
    }
    if (/\s/.test(character)) {
      // The page shows no more than one of several spaces.
      if (box) line!.text += ' '
    } else if (line) {
      // A character with no box of its own, such as an accent, belongs to the one before it.
      line.text += character
    }
    if (box) line!.x = Math.min(line!.x, box.x)
  }
  return lines
}
