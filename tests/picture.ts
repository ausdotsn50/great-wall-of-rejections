import { readFile } from 'node:fs/promises'
import { expect, type Page } from '@playwright/test'

/** The pixels of a picture: red, green, blue, and alpha for each, from left to right and down. */
export type Picture = { width: number; height: number; pixels: Buffer }

/** A part of a picture, in pixels. */
export type Area = { x: number; y: number; width: number; height: number }

/** Shares the Wall and downloads the Snapshot. */
export async function downloadSnapshot(page: Page) {
  await page.getByRole('button', { name: 'Share' }).click()
  return downloadFromPreview(page)
}

/** Downloads the Snapshot from an open preview, closes the preview, and returns the file. */
export async function downloadFromPreview(page: Page) {
  await expect(page.getByRole('dialog').getByRole('link', { name: 'Download' })).toHaveAttribute('href')
  const download = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download' }).click()
  const file = await download
  const png = await readFile(await file.path())
  await page.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  return { name: file.suggestedFilename(), png }
}

/** Shares the Wall, and returns the pixels of the downloaded Snapshot. */
export async function takeSnapshot(page: Page) {
  return decode(page, (await downloadSnapshot(page)).png)
}

/** Returns the pixels of the Snapshot from an open preview, and closes the preview. */
export async function takePicture(page: Page) {
  return decode(page, (await downloadFromPreview(page)).png)
}

/** Decodes a PNG file with the browser. */
export async function decode(page: Page, png: Buffer): Promise<Picture> {
  const { width, height, base64 } = await page.evaluate(async (source) => {
    const image = new Image()
    image.src = `data:image/png;base64,${source}`
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0)
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
    const url = await new Promise<string>((resolve) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result as string)
      reader.readAsDataURL(new Blob([data]))
    })
    return { width: canvas.width, height: canvas.height, base64: url.slice(url.indexOf(',') + 1) }
  }, png.toString('base64'))
  return { width, height, pixels: Buffer.from(base64, 'base64') }
}

/** The average color of an area. */
export function averageColor(picture: Picture, area: Area): [number, number, number] {
  const sum = [0, 0, 0]
  for (let y = area.y; y < area.y + area.height; y++) {
    for (let x = area.x; x < area.x + area.width; x++) {
      const start = (y * picture.width + x) * 4
      for (const channel of [0, 1, 2]) sum[channel]! += picture.pixels[start + channel]!
    }
  }
  return sum.map((total) => total / (area.width * area.height)) as [number, number, number]
}

const BLOCK = 8

/**
 * Compares areas of the same size in two pictures. Returns the largest difference between two small
 * blocks, from 0 to 255. A block evens out the edges of letters, which can differ a little.
 */
export function largestDifference(a: Picture, areaA: Area, b: Picture, positionB: { x: number; y: number }) {
  let largest = 0
  for (let y = 0; y + BLOCK <= areaA.height; y += BLOCK) {
    for (let x = 0; x + BLOCK <= areaA.width; x += BLOCK) {
      const size = { width: BLOCK, height: BLOCK }
      const colorA = averageColor(a, { x: areaA.x + x, y: areaA.y + y, ...size })
      const colorB = averageColor(b, { x: positionB.x + x, y: positionB.y + y, ...size })
      for (const channel of [0, 1, 2]) {
        largest = Math.max(largest, Math.abs(colorA[channel]! - colorB[channel]!))
      }
    }
  }
  return largest
}

/** The share of the pixels of an area, from 0 to 1, that have almost this color. */
export function shareOfColor(picture: Picture, area: Area, hex: string) {
  return [...pixelsOfColor(picture, area, hex)].length / (area.width * area.height)
}

/** The smallest area around all pixels that have almost this color, or null if there are none. */
export function boundsOfColor(picture: Picture, area: Area, hex: string): Area | null {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const [x, y] of pixelsOfColor(picture, area, hex)) {
    left = Math.min(left, x)
    top = Math.min(top, y)
    right = Math.max(right, x + 1)
    bottom = Math.max(bottom, y + 1)
  }
  return left < right ? { x: left, y: top, width: right - left, height: bottom - top } : null
}

function* pixelsOfColor(picture: Picture, area: Area, hex: string): Generator<[number, number]> {
  const color = [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16))
  for (let y = area.y; y < area.y + area.height; y++) {
    for (let x = area.x; x < area.x + area.width; x++) {
      const start = (y * picture.width + x) * 4
      if (color.every((value, channel) => Math.abs(picture.pixels[start + channel]! - value) <= 6)) yield [x, y]
    }
  }
}
