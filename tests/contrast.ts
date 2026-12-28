import type { Locator } from '@playwright/test'

/** The contrast of two CSS colors, as WCAG 2 defines it: from 1 to 21. */
export function contrast(a: string, b: string) {
  const luminance = (color: string) => {
    // A color with an alpha has another format, and then this fails.
    const channels = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(color)!.slice(1).map((channel) => Number(channel) / 255)
    const [red, green, blue] = channels.map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
    return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!
  }
  const [dark, light] = [luminance(a), luminance(b)].sort((one, other) => one - other)
  return (light! + 0.05) / (dark! + 0.05)
}

/** Every color that the background of an element has, also in the smallest dot of its tile. */
export function backgroundColors(element: Locator): Promise<string[]> {
  return element.evaluate(async (element) => {
    const { backgroundColor, backgroundImage } = getComputedStyle(element)
    const tile = new Image()
    tile.src = /^url\("(.*)"\)$/.exec(backgroundImage)![1]!.replace(/\\(.)/g, '$1')
    await tile.decode()
    const canvas = document.createElement('canvas')
    canvas.width = tile.naturalWidth * 2
    canvas.height = tile.naturalHeight * 2
    const context = canvas.getContext('2d')!
    context.fillStyle = backgroundColor
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(tile, 0, 0, canvas.width, canvas.height)
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
    const colors = new Set<string>()
    for (let start = 0; start < data.length; start += 4) {
      colors.add(`rgb(${data[start]}, ${data[start + 1]}, ${data[start + 2]})`)
    }
    return [...colors]
  })
}

/** The contrast with the least favorable of several colors. */
export function lowestContrast(color: string, backgrounds: string[]) {
  return Math.min(...backgrounds.map((background) => contrast(color, background)))
}
