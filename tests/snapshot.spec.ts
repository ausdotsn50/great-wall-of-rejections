import { expect, test, type Page } from '@playwright/test'
import { averageColor, boundsOfColor, decode, downloadFromPreview, downloadSnapshot, largestDifference, shareOfColor, type Area, type Picture } from './picture'
import { addRejection, reload, submitRejection, waitUntilSaved } from './saving'

/** Decodes a new Snapshot. */
async function takeSnapshot(page: Page) {
  return decode(page, (await downloadSnapshot(page)).png)
}

test('"Share" shows a preview, and "Download" saves it as a PNG file', async ({ page }) => {
  await page.goto('/')
  await addRejection(page, 'Acme')
  const { name, png } = await downloadSnapshot(page)
  expect(name).toBe('my-wall-of-rejections.png')
  expect(png.subarray(0, 8)).toEqual(Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'))
  // The Wall is 1200 units wide and has a margin of 20 on both sides, at twice the size.
  expect((await decode(page, png)).width).toBe(2480)
})

/** The color of the buttons, and the color of the text on the cork. */
const INK = '#2b2119'
const INK_ON_CORK = '#1a110a'

/** The height of a Wall with one row of Notes: 30 + 170 + 30. */
const ONE_ROW = 230

/** The area of the picture that shows the Wall. `below` is the space under it, in Wall units. */
function wallArea(picture: Picture, height: number, below: number): Area {
  return { x: 40, y: picture.height - (below + height) * 2, width: 2400, height: height * 2 }
}

test('the picture has no entry form, no example Note, and no controls', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('article', { name: 'Example Note' })).toBeVisible()
  const picture = await takeSnapshot(page)
  // With no Rejections, only the title and the count are on the cork.
  const wall = wallArea(picture, ONE_ROW, 20)
  const button = { x: picture.width - 240, y: 0, width: 240, height: 180 }
  for (const area of [wall, button]) {
    expect(shareOfColor(picture, area, '#c8935a')).toBeGreaterThan(0.9)
    for (const color of [INK, INK_ON_CORK, '#ffffff']) expect(shareOfColor(picture, area, color)).toBe(0)
  }
})

test('the picture is the same on a phone and on a wide screen', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto('/')
  for (const who of ['Acme', 'International '.repeat(5).slice(0, 60)]) await addRejection(page, who)
  const wide = await takeSnapshot(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.getByRole('button', { name: 'Read' })).toBeVisible()
  const narrow = await takeSnapshot(page)
  expect([narrow.width, narrow.height]).toEqual([wide.width, wide.height])
  expect(narrow.pixels.equals(wide.pixels)).toBe(true)
})

test('the first Snapshot on a new page waits for the fonts', async ({ page }) => {
  await page.goto('/')
  await addRejection(page, 'Acme')
  await waitUntilSaved(page)

  let release = () => {}
  const isReleased = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/*.woff2', async (route) => {
    await isReleased
    await route.continue()
  })
  await page.reload({ waitUntil: 'commit' })
  await page.getByRole('button', { name: 'Share' }).click()
  await expect(page.getByText('Making the picture…')).toBeVisible()
  expect(await page.evaluate(() => [...document.fonts].some((font) => font.status === 'loaded'))).toBe(false)
  release()
  const first = await decode(page, (await downloadFromPreview(page)).png)
  const second = await takeSnapshot(page)
  expect(first.pixels.equals(second.pixels)).toBe(true)
})

test('a site with no address leaves it out of the picture', async ({ page }) => {
  await page.goto('/')
  const picture = await takeSnapshot(page)
  // The title and the count, 100 + 20 units, the Wall, and a margin of 20.
  expect(picture.height).toBe((120 + ONE_ROW + 20) * 2)
})

test.describe('on a site with an address', () => {
  test.use({ baseURL: 'http://localhost:4320' })

  test('the picture shows the address in small text below the Wall', async ({ page }) => {
    await page.goto('/')
    const picture = await takeSnapshot(page)
    const start = (120 + ONE_ROW) * 2
    expect(picture.height).toBeGreaterThan(start + 40)
    const ink = boundsOfColor(picture, { x: 0, y: start, width: picture.width, height: picture.height - start }, INK_ON_CORK)!
    const width = await page.evaluate(async () => {
      const context = document.createElement('canvas').getContext('2d')!
      context.font = '14px Rubik'
      await document.fonts.load(context.font)
      return context.measureText('wall.example').width
    })
    expect(Math.abs(ink.width - width * 2)).toBeLessThan(8)
    expect(Math.abs(ink.x + ink.width / 2 - picture.width / 2)).toBeLessThan(6)
  })
})

test('a very tall Wall gets a smaller scale, under 16 million pixels', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('0 rejections')).toBeVisible()
  for (let index = 1; index <= 125; index++) await submitRejection(page, `Company ${index}`)
  await expect(page.getByText('125 rejections')).toBeVisible()
  await waitUntilSaved(page)
  const { width, height } = await takeSnapshot(page)
  expect(width * height).toBeLessThanOrEqual(16_000_000)
  expect(width * height).toBeGreaterThan(15_900_000)
  // 126 places, with the entry form, are 21 rows of 170 units and 20 gaps of 24, plus the edges.
  expect(width / height).toBeCloseTo(1240 / (120 + 30 + 21 * 170 + 20 * 24 + 30 + 20), 2)
})

test('the person sees a message if the browser cannot make the picture', async ({ page }) => {
  await page.addInitScript(() => {
    // This is what a browser does if the canvas is too large.
    HTMLCanvasElement.prototype.toBlob = (callback) => callback(null)
  })
  await page.goto('/')
  await addRejection(page, 'Acme')
  await page.getByRole('button', { name: 'Share' }).click()
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('The picture could not be made.')
  await expect(page.getByText('Making the picture…')).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Download' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('article', { name: 'Acme' })).toBeVisible()
})

test('no request leaves the browser while a Snapshot is made and downloaded', async ({ page, baseURL }) => {
  await page.goto('/')
  await addRejection(page, 'Secret Company')
  await reload(page)
  await expect(page.getByRole('article')).toHaveCount(1)
  const requests: { url: string; body: string | null }[] = []
  page.on('request', (request) => requests.push({ url: request.url(), body: request.postData() }))
  page.on('websocket', (socket) => requests.push({ url: socket.url(), body: null }))
  await downloadSnapshot(page)
  // Fonts and images of the site itself, with nothing sent along.
  for (const { url, body } of requests) {
    expect(url).toMatch(new RegExp(`^(data:|blob:|${baseURL}/assets/[^?]+$)`))
    expect(body).toBeNull()
  }
})

test('Escape closes the preview, and the focus goes back to "Share"', async ({ page }) => {
  await page.goto('/')
  // With the keyboard, because Safari gives a button no focus after a click.
  await page.getByRole('button', { name: 'Share' }).press('Enter')
  await expect(page.getByRole('dialog').getByRole('link', { name: 'Download' })).toHaveAttribute('href')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Share' })).toBeFocused()
})

test.describe('compared with a screenshot of the page at twice its size', () => {
  test.use({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 })

  /** Takes a screenshot and a Snapshot, and finds the place of an area of the page in the Snapshot. */
  async function takeBoth(page: Page) {
    await page.evaluate(() => document.fonts.ready)
    const wall = (await page.locator('.wall').boundingBox())!
    const screen = await decode(page, await page.screenshot({ fullPage: true }))
    const picture = await takeSnapshot(page)
    // The Wall is 20 units from the left edge and the bottom of the picture.
    const left = wall.x - 20
    const top = wall.y - (picture.height / 2 - 20 - wall.height)
    /** `area` is in CSS pixels of the page. */
    const compare = (area: Area) => {
      const x = Math.round(area.x * 2)
      const y = Math.round(area.y * 2)
      const size = { width: area.width * 2, height: area.height * 2 }
      return largestDifference(screen, { x, y, ...size }, picture, {
        x: x - Math.round(left * 2),
        y: y - Math.round(top * 2),
      })
    }
    return { screen, picture, compare, left, top }
  }

  // Equal pictures give 0. Letters with other edges give up to 32, and another font gives more than 100.
  const LIMIT = 45

  test('each Note has the same color, tilt, font, text size, and line breaks', async ({ page }) => {
    await page.goto('/')
    for (const [who, detail] of [
      ['Otter Games', '5 interviews, then no'],
      ['Kestrel Air', ''],
      ['Sam from  the climbing gym', '"Let us stay friends"'],
      ['International '.repeat(5).slice(0, 60), 'Interviews and more '.repeat(5).slice(0, 90)],
      ['W'.repeat(60), 'W'.repeat(90)],
      ['拒'.repeat(60), '绝'.repeat(90)],
      ['Čeština Œuvre 🙅‍♀️', 'e\u0301te\u0301 שלום abc'],
    ] as const) {
      await page.getByLabel('Detail (optional)').fill(detail)
      await addRejection(page, who)
    }
    const { compare } = await takeBoth(page)
    for (const note of await page.getByRole('article').all()) {
      const box = (await note.boundingBox())!
      // The part that is inside the Note at any tilt.
      const difference = compare({
        x: box.x + box.width / 2 - 75,
        y: box.y + box.height / 2 - 75,
        width: 150,
        height: 150,
      })
      expect.soft(difference, (await note.getAttribute('aria-label'))!).toBeLessThan(LIMIT)
    }
  })

  for (const { name, size } of [
    { name: 'Small', size: 140 },
    { name: 'Large', size: 230 },
  ]) {
    test(`a Note has the same picked look and the same longest text: ${name}`, async ({ page }) => {
      await page.goto('/')
      for (const [who, detail, color] of [
        ['International '.repeat(5).slice(0, 60), 'Interviews and more '.repeat(5).slice(0, 90), 'White'],
        ['W'.repeat(60), 'W'.repeat(90), 'Orange'],
        ['拒'.repeat(60), '绝'.repeat(90), 'White'],
      ] as const) {
        await page.getByLabel('Detail (optional)').fill(detail)
        await addRejection(page, who)
        await page.getByRole('article').last().press('Enter')
        for (const choice of [name, color]) await page.getByRole('radio', { name: choice, exact: true }).click()
        await page.keyboard.press('Escape')
      }
      await page.getByRole('heading').click()
      const { compare } = await takeBoth(page)
      // The part that is inside the Note at any tilt.
      const inside = size * 0.88
      for (const note of await page.getByRole('article').all()) {
        const box = (await note.boundingBox())!
        expect(box.width).toBeGreaterThanOrEqual(size)
        const difference = compare({
          x: box.x + box.width / 2 - inside / 2,
          y: box.y + box.height / 2 - inside / 2,
          width: inside,
          height: inside,
        })
        expect.soft(difference, (await note.getAttribute('aria-label'))!).toBeLessThan(LIMIT)
      }
    })
  }

  test('the title and the total count are the same', async ({ page }) => {
    await page.goto('/')
    for (const who of ['Acme', 'Borealis']) await addRejection(page, who)
    const { compare } = await takeBoth(page)
    for (const line of [page.getByRole('heading'), page.getByText('2 rejections')]) {
      const box = (await line.boundingBox())!
      // The middle of the page, because the button is at its right edge.
      expect(compare({ x: 440, y: box.y, width: 400, height: box.height })).toBeLessThan(LIMIT)
    }
  })

  test('a Note has the same shadow', async ({ page }) => {
    await page.goto('/')
    await addRejection(page, 'Acme')
    const { screen, picture, left, top } = await takeBoth(page)
    const box = (await page.getByRole('article').boundingBox())!
    // Just below the middle of the Note, whose tilt moves its bottom edge up by some units.
    const x = Math.round((box.x + box.width / 2 - 30) * 2)
    const y = Math.round((box.y + box.height - 2) * 2)
    const size = { width: 120, height: 16 }
    const onPage = averageColor(screen, { x, y, ...size })
    const inPicture = averageColor(picture, { x: Math.round(x - left * 2), y: Math.round(y - top * 2), ...size })
    const cork = averageColor(screen, { x, y: y + 120, ...size })
    expect(cork[0] - onPage[0]).toBeGreaterThan(25)
    expect(Math.abs(inPicture[0] - onPage[0])).toBeLessThan(8)
  })

  test('the background has the same dots', async ({ page }) => {
    await page.goto('/')
    await addRejection(page, 'Acme')
    const { screen, picture } = await takeBoth(page)
    // The empty right half of the Wall.
    const area = { x: 1300, y: 320, width: 1100, height: 300 }
    for (const dot of ['#a8743f', '#dcae78']) {
      const share = shareOfColor(screen, area, dot)
      expect(share).toBeGreaterThan(0.005)
      expect(Math.abs(shareOfColor(picture, area, dot) / share - 1)).toBeLessThan(0.15)
    }
    const [red, green, blue] = averageColor(screen, area)
    const average = averageColor(picture, area)
    expect(Math.abs(average[0] - red)).toBeLessThan(2)
    expect(Math.abs(average[1] - green)).toBeLessThan(2)
    expect(Math.abs(average[2] - blue)).toBeLessThan(2)
  })
})
