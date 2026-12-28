import { expect, test, type Page } from '@playwright/test'
import {
  averageColor,
  boundsOfColor,
  decode,
  downloadFromPreview,
  largestDifference,
  shareOfColor,
  type Area,
  type Picture,
} from './picture'
import { finger } from './touch'
import { reload, waitUntilSaved } from './saving'

type Text = { who: string; detail: string }

const dialog = (page: Page) => page.getByRole('dialog')
const hideAll = (page: Page) => page.getByRole('checkbox', { name: 'Hide all names and Details' })

/** Opens a Wall in a new browser, with the same date on each Note. */
async function openWall(page: Page, texts: Text[]) {
  await page.goto('/')
  for (const { who, detail } of texts) {
    await page.getByLabel('Detail (optional)').fill(detail)
    await page.getByLabel('Date').fill('2026-12-01')
    await page.getByLabel('Who said no?').fill(who)
    await page.getByLabel('Who said no?').press('Enter')
    await waitUntilSaved(page)
  }
}

const named = (...names: string[]) => names.map((who) => ({ who, detail: '' }))
const showOrHide = (page: Page, who: string) =>
  dialog(page).getByRole('button', { name: new RegExp(`^(Hide ${who}$|Show ${who}\\.)`) })
const area = (page: Page) => page.getByRole('application', { name: 'Area of the picture' })
const size = (page: Page) => page.getByRole('slider', { name: 'Size of the area' })
const shape = (page: Page, name: string) => page.getByRole('radio', { name })

/** The text on a Note, and the title, the count, and the address on the cork. */
const INK = '#2b2119'
const INK_ON_CORK = '#1a110a'
const YELLOW = '#ffe45c'
const PINK = '#ff9ec4'

/** The part of a framed picture that shows the Wall. The rest is for the count and the address. */
const windowOf = ({ width, height }: Picture): Area => ({ x: 0, y: 147, width, height: height - 147 - 51 })

async function takePicture(page: Page) {
  return decode(page, (await downloadFromPreview(page)).png)
}

async function press(page: Page, key: string, times: number) {
  for (let count = 0; count < times; count++) await page.keyboard.press(key)
}

async function share(page: Page) {
  await page.getByRole('button', { name: 'Share' }).click()
  await expect(dialog(page)).toBeVisible()
}

/** Each differs from the others in the length, the number of lines, the size of the text, or the font. */
const SECRETS: Text[] = [
  { who: 'A', detail: '' },
  { who: 'International Widgets', detail: '5 interviews, then no' },
  { who: 'W'.repeat(60), detail: 'W'.repeat(90) },
  { who: '拒'.repeat(60), detail: '绝'.repeat(90) },
  { who: 'שלום עולם 🙅‍♀️', detail: 'Привет, é, हिन्दी' },
]

test('the pictures of Walls that differ only in hidden text are identical files', async ({ browser }) => {
  const files: { name: string; png: Buffer }[] = []
  for (const secret of SECRETS) {
    const page = await browser.newPage()
    await openWall(page, [secret, { who: secret.detail || 'B', detail: secret.who }, secret])
    await share(page)
    await hideAll(page).check()
    files.push(await downloadFromPreview(page))
    await page.close()
  }
  for (const [index, { name, png }] of files.entries()) {
    expect(name).toBe('my-wall-of-rejections.png')
    expect(png.equals(files[0]!.png), SECRETS[index]!.who).toBe(true)
  }
})

test('one hidden Note among visible Notes gives nothing away, in every shape', async ({ browser }) => {
  const files: Buffer[][] = []
  for (const secret of SECRETS) {
    const page = await browser.newPage()
    // The two visible Notes have a name and a Detail that do not change.
    await openWall(page, [{ who: 'Acme', detail: 'two calls' }, secret, { who: 'Cobalt', detail: '' }])
    const pictures: Buffer[] = []
    for (const name of ['Whole Wall', 'Square', 'Portrait']) {
      await share(page)
      await shape(page, name).check()
      // The second Note.
      await dialog(page).getByRole('button', { name: /^Hide/ }).nth(1).click()
      pictures.push((await downloadFromPreview(page)).png)
    }
    files.push(pictures)
    await page.close()
  }
  for (const [index, pictures] of files.entries()) {
    for (const shape of [0, 1, 2]) {
      expect(pictures[shape]!.equals(files[0]![shape]!), `${SECRETS[index]!.who}, shape ${shape}`).toBe(true)
    }
  }
})

test('a click on a Note hides or shows only its text, and the date stays', async ({ page }) => {
  await openWall(page, named('Acme', 'Borealis', 'Cobalt'))
  await share(page)
  await expect(hideAll(page)).not.toBeChecked()
  await showOrHide(page, 'Acme').click()
  await expect(showOrHide(page, 'Acme')).toHaveAccessibleName('Show Acme. Its text is hidden in the picture.')
  await expect(showOrHide(page, 'Borealis')).toHaveAccessibleName('Hide Borealis')
  // The switch says that only some are hidden.
  expect(await hideAll(page).evaluate((box: HTMLInputElement) => box.indeterminate)).toBe(true)

  // The preview shows it at once, and has the hidden name nowhere except in the name of the button.
  await expect(dialog(page).getByText('Acme')).toHaveCount(0)
  await expect(dialog(page).getByText('Borealis')).toHaveCount(1)
  await expect(dialog(page).getByText('Dec 1, 2026')).toHaveCount(3)

  await hideAll(page).check()
  for (const who of ['Acme', 'Borealis', 'Cobalt']) await expect(dialog(page).getByText(who)).toHaveCount(0)
  await showOrHide(page, 'Borealis').click()
  await expect(hideAll(page)).not.toBeChecked()
  await expect(dialog(page).getByText('Borealis')).toHaveCount(1)
  await expect(dialog(page).getByText('Acme')).toHaveCount(0)

  await hideAll(page).check()
  await hideAll(page).uncheck()
  for (const who of ['Acme', 'Borealis', 'Cobalt']) await expect(dialog(page).getByText(who)).toHaveCount(1)
})

test('a hidden Note has blurred shapes and its date in the picture', async ({ page }) => {
  await openWall(page, named('W'.repeat(20)))
  await share(page)
  await showOrHide(page, 'W+').click()
  const picture = await takePicture(page)
  // The first Note is at (224, 30) on the Wall, and the Wall is at (20, 120) in the picture, at twice the size.
  const note = { x: (20 + 224) * 2, y: (120 + 30) * 2 }
  const shapes = { x: note.x + 20, y: note.y + 30, width: 260, height: 160 }
  const date = { x: note.x + 20, y: note.y + 260, width: 260, height: 70 }
  expect(shareOfColor(picture, date, INK)).toBeGreaterThan(0.02)
  // Letters have the full ink color. The shapes are paler, but darker than the Note.
  expect(shareOfColor(picture, shapes, INK)).toBe(0)
  expect(shareOfColor(picture, shapes, YELLOW)).toBeLessThan(0.85)
  expect(averageColor(picture, shapes)[0]).toBeLessThan(240)
})

test('a long text fits on its Note in the preview from the start', async ({ page }) => {
  await openWall(page, [{ who: 'W'.repeat(60), detail: 'W'.repeat(90) }])
  await share(page)
  const note = dialog(page).locator('.note')
  await expect(note).toBeVisible()
  expect(await note.evaluate(({ scrollHeight, clientHeight }) => scrollHeight - clientHeight)).toBeLessThanOrEqual(0)
})

test('hiding text never changes the Wall, and a new Snapshot starts with nothing hidden', async ({ page }) => {
  await openWall(page, [{ who: 'Acme', detail: 'two calls' }])
  await share(page)
  await hideAll(page).check()
  await downloadFromPreview(page)
  const note = page.getByRole('article', { name: 'Acme' })
  await expect(note).toHaveText(/^Acmetwo calls/)
  await share(page)
  await expect(hideAll(page)).not.toBeChecked()
  await expect(showOrHide(page, 'Acme')).toHaveAccessibleName('Hide Acme')
  await page.getByRole('button', { name: 'Close' }).click()
  await reload(page)
  await expect(note).toHaveText(/^Acmetwo calls/)
})

for (const { name, height } of [
  { name: 'Square', height: 1080 },
  { name: 'Portrait', height: 1350 },
]) {
  test.describe(name, () => {
    test.use({ baseURL: 'http://localhost:4320' })

    test('has its exact size, the count of the whole Wall, the address, and background below a short Wall', async ({
      page,
    }) => {
      await openWall(page, named('Acme', 'Borealis', 'Cobalt'))
      await share(page)
      await shape(page, name).check()
      const full = await takePicture(page)
      expect([full.width, full.height]).toEqual([1080, height])
      // 230 of the Wall at 1080 / 1200.
      const below = { x: 0, y: 147 + 210, width: 1080, height: height - 147 - 210 - 51 }
      expect(shareOfColor(full, below, '#c8935a')).toBeGreaterThan(0.85)
      expect(shareOfColor(full, below, YELLOW) + shareOfColor(full, below, INK)).toBe(0)
      expect(shareOfColor(full, below, INK_ON_CORK)).toBe(0)

      await share(page)
      await shape(page, name).check()
      await size(page).fill('240')
      const part = await takePicture(page)
      expect([part.width, part.height]).toEqual([1080, height])
      // The part shows only one Note, but the count is about the whole Wall.
      expect(boundsOfColor(part, windowOf(part), YELLOW)).toBeNull()
      for (const [text, size, line] of [
        ['3 rejections', 24, { x: 0, y: 97, width: 1080, height: 33 }],
        ['wall.example', 21, { x: 0, y: height - 41, width: 1080, height: 32 }],
      ] as const) {
        const ink = await page.evaluate(
          async ([text, font]) => {
            const context = document.createElement('canvas').getContext('2d')!
            context.font = font
            await document.fonts.load(font)
            return context.measureText(text).width
          },
          [text, `${size}px Rubik`] as const,
        )
        for (const picture of [full, part]) {
          expect(Math.abs(boundsOfColor(picture, line, INK_ON_CORK)!.width - ink)).toBeLessThan(6)
        }
      }
    })
  })
}

test('the arrow keys move the area, the slider changes its size, and a Note is cut at its edge', async ({ page }) => {
  await openWall(page, named('Acme', 'Borealis'))
  await share(page)
  await shape(page, 'Square').check()
  await size(page).focus()
  // From 1200 to 600 units, around the center.
  await press(page, 'ArrowLeft', 30)
  await expect(size(page)).toHaveValue('600')
  await area(page).focus()
  // From 300 to 0, and it stops at the edge.
  await press(page, 'ArrowLeft', 17)
  // Then its left edge is at 320 units, inside the first Note, and Borealis from 418 to 588 is complete.
  await press(page, 'ArrowRight', 16)
  await expect(showOrHide(page, 'Acme')).toHaveAccessibleDescription('')
  const picture = await takePicture(page)
  const yellow = boundsOfColor(picture, { x: 0, y: 0, width: 1080, height: 1080 }, YELLOW)!
  expect(yellow.x).toBe(0)
  // The Note ends at 394 units, with a tilt of some degrees, at 1080 / 600 pixels per unit.
  expect(Math.abs(yellow.width - (394 - 320) * 1.8)).toBeLessThan(12)
  const pink = boundsOfColor(picture, { x: 0, y: 0, width: 1080, height: 1080 }, PINK)!
  expect(Math.abs(pink.x + pink.width / 2 - (503 - 320) * 1.8)).toBeLessThan(4)
  expect(Math.abs(pink.y + pink.height / 2 - (147 + 115 * 1.8))).toBeLessThan(4)
})

test('the title band cuts a Note at the top of the area', async ({ page }) => {
  await openWall(page, named(...'ABCDEFGHIJKL'))
  await share(page)
  await shape(page, 'Square').check()
  await size(page).fill('240')
  await area(page).focus()
  await press(page, 'ArrowUp', 40)
  await press(page, 'ArrowDown', 5)
  await press(page, 'ArrowLeft', 13)
  const picture = await takePicture(page)
  const yellow = boundsOfColor(picture, { x: 0, y: 0, width: 1080, height: 1080 }, YELLOW)!
  expect(yellow.y).toBe(147)
})

test('the mouse moves the area and changes its size, and a drag on a Note does not hide it', async ({ page }) => {
  await openWall(page, named('Acme', 'Borealis'))
  await share(page)
  await shape(page, 'Square').check()
  const slider = (await size(page).boundingBox())!
  await page.mouse.move(slider.x + slider.width - 10, slider.y + slider.height / 2)
  await page.mouse.down()
  await page.mouse.move(slider.x + slider.width / 2, slider.y + slider.height / 2, { steps: 5 })
  await page.mouse.up()
  expect(Number(await size(page).inputValue())).toBeGreaterThan(600)
  expect(Number(await size(page).inputValue())).toBeLessThan(840)

  const before = (await area(page).boundingBox())!
  // This Note is inside the area.
  const note = (await showOrHide(page, 'Borealis').boundingBox())!
  await page.mouse.move(note.x + note.width / 2, note.y + note.height / 2)
  await page.mouse.down()
  await page.mouse.move(note.x + note.width / 2 - 30, note.y + note.height / 2, { steps: 5 })
  await page.mouse.up()
  await expect.poll(async () => Math.abs((await area(page).boundingBox())!.x - before.x + 30)).toBeLessThan(1)
  await expect(showOrHide(page, 'Borealis')).toHaveAccessibleName('Hide Borealis')
  // A click still works after the drag.
  await showOrHide(page, 'Borealis').click()
  await expect(showOrHide(page, 'Borealis')).toHaveAccessibleName(/^Show/)
})

test('a Note outside the area says so', async ({ page }) => {
  await openWall(page, named('Acme', 'Borealis', 'Cobalt', 'Dune', 'Elm'))
  await share(page)
  await expect(showOrHide(page, 'Elm')).toHaveAccessibleDescription('')
  await shape(page, 'Square').check()
  await size(page).fill('240')
  await expect(showOrHide(page, 'Elm')).toHaveAccessibleDescription('Outside the area of the picture.')
  await expect(showOrHide(page, 'Borealis')).toHaveAccessibleDescription('')
})

test('the download is never an older choice, also if a change comes while the picture is made', async ({ page }) => {
  await page.addInitScript(() => {
    const makePng = HTMLCanvasElement.prototype.toBlob
    const held: (() => void)[] = []
    Object.assign(window, { held })
    HTMLCanvasElement.prototype.toBlob = function (callback) {
      // Holds the finished file. A late start of `toBlob` itself can take Chromium some seconds.
      makePng.call(this, (png) => held.push(() => callback(png)))
    }
  })
  await openWall(page, named('Acme'))
  await share(page)
  const heldCount = () => page.evaluate(() => (window as unknown as { held: unknown[] }).held.length)
  const release = () => page.evaluate(() => (window as unknown as { held: (() => void)[] }).held.shift()!())
  const download = dialog(page).getByRole('link', { name: 'Download' })
  await expect.poll(heldCount).toBe(1)
  await showOrHide(page, 'Acme').click()
  await release()
  // The second picture is made, so the first one is finished by now.
  await expect.poll(heldCount).toBe(1)
  await expect(download).not.toHaveAttribute('href')
  await expect(download).toBeDisabled()
  await release()
  await expect(download).toHaveAttribute('href')
  // The next change takes the finished picture away in the same moment.
  const hadPicture = await showOrHide(page, 'Acme').evaluate(async (button: HTMLElement) => {
    button.click()
    await Promise.resolve()
    return document.querySelector('dialog a')!.hasAttribute('href')
  })
  expect(hadPicture).toBe(false)
  await expect.poll(heldCount).toBe(1)
  await showOrHide(page, 'Acme').click()
  await release()
  // Again, the second picture starts only after the first one is finished.
  await expect.poll(heldCount).toBe(1)
  await expect(download).not.toHaveAttribute('href')
  await release()
  const picture = await takePicture(page)
  expect(shareOfColor(picture, { x: 508, y: 330, width: 260, height: 160 }, INK)).toBe(0)
})

test.describe('with a very sharp screen', () => {
  // The smallest area has 1080 / 240 pixels per unit.
  test.use({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 4.5 })

  test('the text in a small area is as sharp as on the page', async ({ page }) => {
    await openWall(page, [{ who: 'Otter Games', detail: '5 interviews, then no' }])
    await page.evaluate(() => document.fonts.ready)
    const box = (await page.getByRole('article').boundingBox())!
    const screen = await decode(page, await page.screenshot())
    await share(page)
    await shape(page, 'Square').check()
    await size(page).fill('240')
    await area(page).focus()
    await press(page, 'ArrowUp', 3)
    // From 480 to 220 units.
    await press(page, 'ArrowLeft', 13)
    const picture = await takePicture(page)
    // The middle of the Note is at (309, 115) on the Wall.
    const onPage = {
      x: Math.round((box.x + box.width / 2 - 75) * 4.5),
      y: Math.round((box.y + box.height / 2 - 75) * 4.5),
      width: 675,
      height: 675,
    }
    const inPicture = { x: Math.round((309 - 75 - 220) * 4.5), y: Math.round(147 + (115 - 75) * 4.5) }
    expect(largestDifference(screen, onPage, picture, inPicture)).toBeLessThan(60)
  })
})

for (const name of ['Whole Wall', 'Square']) {
  test.describe('the preview', () => {
    test.use({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 })

    test(`looks the same as the picture: ${name}`, async ({ page }) => {
      await openWall(page, [{ who: 'Otter Games', detail: '5 interviews, then no' }, ...named('Borealis', 'Cobalt')])
      await share(page)
      await shape(page, name).check()
      await showOrHide(page, 'Borealis').click()
      await page.mouse.move(0, 0)
      const sheet = dialog(page).locator('.snapshot')
      const preview = await decode(page, await sheet.screenshot())
      const picture = await takePicture(page)
      const zoom = picture.width / preview.width
      const block = 8
      let largest = 0
      for (let y = block; y + 2 * block < preview.height; y += block) {
        for (let x = block; x + 2 * block < preview.width; x += block) {
          const shown = averageColor(preview, { x, y, width: block, height: block })
          const side = Math.round(block * zoom)
          const painted = averageColor(picture, { x: Math.round(x * zoom), y: Math.round(y * zoom), width: side, height: side })
          for (const channel of [0, 1, 2]) largest = Math.max(largest, Math.abs(shown[channel]! - painted[channel]!))
        }
      }
      // Equal looks give up to 62, because the letters are small. Another text alignment gives more than 110.
      expect(largest).toBeLessThan(85)
    })
  })
}

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('a tap on a Note inside the area hides it, and the area stays', async ({ page }) => {
    await openWall(page, named('Acme', 'Borealis', 'Cobalt'))
    await page.getByRole('button', { name: 'Share' }).tap()
    await shape(page, 'Portrait').tap()
    const before = await area(page).boundingBox()
    await showOrHide(page, 'Borealis').tap()
    await expect(showOrHide(page, 'Borealis')).toHaveAccessibleName(/^Show/)
    await expect(showOrHide(page, 'Acme')).toHaveAccessibleName('Hide Acme')
    expect(await area(page).boundingBox()).toEqual(before)
    // Nothing is wider than the screen, and a Note is large enough for a finger.
    expect(await page.evaluate(() => document.querySelector('dialog')!.scrollWidth)).toBeLessThanOrEqual(366)
    expect((await showOrHide(page, 'Borealis').boundingBox())!.width).toBeGreaterThan(40)
  })

  test('a finger moves the area and changes its size, and a long press is a slow tap', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Playwright can only send real touches in Chromium.')
    await openWall(page, named('Acme', 'Borealis', 'Cobalt'))
    await share(page)
    await shape(page, 'Square').check()
    const touch = await finger(page)
    await size(page).scrollIntoViewIfNeeded()
    const slider = (await size(page).boundingBox())!
    await touch.press({ x: slider.x + slider.width - 10, y: slider.y + slider.height / 2 })
    await touch.moveBy(-slider.width / 2, 0)
    await touch.lift()
    await expect.poll(async () => Number(await size(page).inputValue())).toBeLessThan(840)

    await showOrHide(page, 'Borealis').scrollIntoViewIfNeeded()
    const before = (await area(page).boundingBox())!
    const note = (await showOrHide(page, 'Borealis').boundingBox())!
    await touch.press({ x: note.x + note.width / 2, y: note.y + note.height / 2 })
    // The movement starts only after the press picked up the area.
    await expect(dialog(page).locator('.stage')).toHaveClass(/moving/)
    await touch.moveBy(-25, 0)
    await touch.lift()
    await expect.poll(async () => Math.abs((await area(page).boundingBox())!.x - before.x + 25)).toBeLessThan(1.5)
    await expect(showOrHide(page, 'Borealis')).toHaveAccessibleName('Hide Borealis')

    await touch.press({ x: note.x + note.width / 2, y: note.y + note.height / 2 })
    await expect(dialog(page).locator('.stage')).toHaveClass(/moving/)
    await touch.lift()
    await expect(showOrHide(page, 'Borealis')).toHaveAccessibleName(/^Show/)
  })
})
