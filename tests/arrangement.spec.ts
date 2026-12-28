import { expect, test, type Page } from '@playwright/test'
import { addRejection, reload } from './saving'

const WIDE = { width: 1280, height: 720 }
const PHONE = { width: 390, height: 844 }

const wall = (page: Page) => page.getByRole('region', { name: 'Wall' })
const notes = (page: Page) => page.getByRole('article')
const form = (page: Page) => page.locator('form')

async function addRejections(page: Page, count: number) {
  const before = parseInt(await page.getByText(/^\d+ rejections?$/).innerText())
  for (let index = before + 1; index <= before + count; index++) {
    await addRejection(page, `Company ${index}`)
    await expect(page.getByRole('article', { name: `Company ${index}`, exact: true })).toBeAttached()
  }
}

/** The center of each Note in Wall units. The tilt of a Note does not move its center. */
async function centers(page: Page) {
  return wall(page).evaluate((area) => {
    const surface = area.querySelector('.wall')!.getBoundingClientRect()
    const scale = surface.width / 1200
    return [...area.querySelectorAll('article')].map((note) => {
      const box = note.getBoundingClientRect()
      return [
        Math.round((box.x + box.width / 2 - surface.x) / scale),
        Math.round((box.y + box.height / 2 - surface.y) / scale),
      ]
    })
  })
}

test.describe('1280 pixels wide', () => {
  test.use({ viewport: WIDE })

  test('new Notes fill the Wall beside and below the entry form, and stay there', async ({ page }) => {
    await page.goto('/')
    await addRejections(page, 5)
    const firstRow = [
      [309, 115],
      [503, 115],
      [697, 115],
      [891, 115],
      [1085, 115],
    ]
    expect(await centers(page)).toEqual(firstRow)

    await addRejections(page, 2)
    const all = [...firstRow, [115, 309], [309, 309]]
    expect(await centers(page)).toEqual(all)
    await reload(page)
    await expect(notes(page)).toHaveCount(7)
    expect(await centers(page)).toEqual(all)

    const entry = (await form(page).boundingBox())!
    expect([entry.width, entry.height]).toEqual([170, 170])
    for (const note of await notes(page).all()) {
      const box = (await note.boundingBox())!
      expect(box.x > entry.x + entry.width || box.y > entry.y + entry.height).toBe(true)
    }
  })
})

const sidewaysScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

test('a narrower window shows the same arrangement, scaled down, with no sideways page scroll', async ({ page }) => {
  await page.setViewportSize(WIDE)
  await page.goto('/')
  await addRejections(page, 8)
  const arrangement = await centers(page)

  for (const width of [900, 390, 360]) {
    await page.setViewportSize({ width, height: 800 })
    await expect.poll(() => sidewaysScroll(page)).toBe(0)
    const box = (await page.locator('.wall').boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(width)
    expect(box.width).toBeGreaterThan(width * 0.9)
    expect(await centers(page)).toEqual(arrangement)
  }

  await page.setViewportSize(WIDE)
  await expect.poll(async () => (await page.locator('.wall').boundingBox())!.width).toBe(1200)
  expect(await centers(page)).toEqual(arrangement)
})

test('the entry form is above the Wall at full size on a phone, and on the Wall from 700 pixels', async ({ page }) => {
  await page.setViewportSize({ width: 699, height: 800 })
  await page.goto('/')
  await addRejections(page, 1)
  await page.getByLabel('Who said no?').fill('Half-typed name')

  for (const width of [699, 390, 360]) {
    await page.setViewportSize({ width, height: 800 })
    await expect.poll(async () => (await page.locator('.wall').boundingBox())!.width).toBeLessThan(width)
    const entry = (await form(page).boundingBox())!
    const surface = (await page.locator('.wall').boundingBox())!
    expect(entry.width).toBeGreaterThanOrEqual(170)
    expect(entry.y + entry.height).toBeLessThanOrEqual(surface.y)
    // The place of the form stays free, so that the arrangement is the same on every screen.
    expect(await centers(page)).toEqual([[309, 115]])
  }

  for (const { width, wallWidth } of [
    { width: 700, wallWidth: 660 },
    { width: 1280, wallWidth: 1200 },
  ]) {
    await page.setViewportSize({ width, height: 800 })
    // The Wall gets its new scale just after the window changes, so wait before measuring.
    await expect.poll(async () => (await page.locator('.wall').boundingBox())!.width).toBeCloseTo(wallWidth)
    await expect(page.locator('.wall').locator('form')).toBeVisible()
    await expect(page.getByLabel('Who said no?')).toHaveValue('Half-typed name')
    const entry = (await form(page).boundingBox())!
    const surface = (await page.locator('.wall').boundingBox())!
    const scale = surface.width / 1200
    expect((entry.x - surface.x) / scale).toBeCloseTo(30)
    expect((entry.y - surface.y) / scale).toBeCloseTo(30)
    expect(entry.width / scale).toBeCloseTo(170)
  }
})

for (const viewport of [WIDE, PHONE]) {
  test(`the Wall gets taller and the page scrolls to a new Note out of view: ${viewport.width}`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await page.goto('/')
    await addRejections(page, 1)
    await expect(notes(page)).toBeInViewport({ ratio: 1 })
    const startHeight = (await page.locator('.wall').boundingBox())!.height

    await addRejections(page, 60)
    await expect(notes(page).last()).toBeInViewport({ ratio: 0.99 })
    const surface = (await page.locator('.wall').boundingBox())!
    const last = (await notes(page).last().boundingBox())!
    expect(surface.height).toBeGreaterThan(startHeight * 5)
    expect(last.y + last.height).toBeLessThan(surface.y + surface.height)

    // The person can go on typing: the page returns to the form.
    await page.keyboard.type('Next')
    await expect(page.getByLabel('Who said no?')).toHaveValue('Next')
    await expect(page.getByLabel('Who said no?')).toBeInViewport()
  })
}

test('"Read" shows a scaled Wall at full size in its own scroll area, and "Fit" goes back', async ({ page }) => {
  await page.setViewportSize(PHONE)
  await page.goto('/')
  await addRejections(page, 40)
  const arrangement = await centers(page)
  const fitWidth = (await page.locator('.wall').boundingBox())!.width

  await page.getByRole('button', { name: 'Read' }).click()
  await expect.poll(async () => (await page.locator('.wall').boundingBox())!.width).toBe(1200)
  expect(await centers(page)).toEqual(arrangement)
  expect(await sidewaysScroll(page)).toBe(0)
  const area = (await wall(page).boundingBox())!
  expect(area.width).toBeLessThanOrEqual(PHONE.width)
  expect(area.height).toBeLessThan(PHONE.height)

  const lastInRow = page.getByRole('article', { name: 'Company 5', exact: true })
  await expect(lastInRow).not.toBeInViewport()
  await wall(page).evaluate((element) => element.scrollTo(1200, 0))
  await wall(page).scrollIntoViewIfNeeded()
  await expect(lastInRow).toBeInViewport({ ratio: 0.99 })

  // A new Note scrolls into view inside the area too.
  await addRejections(page, 1)
  await expect(notes(page).last()).toBeInViewport({ ratio: 0.99 })

  await page.getByRole('button', { name: 'Fit' }).click()
  await expect.poll(async () => (await page.locator('.wall').boundingBox())!.width).toBe(fitWidth)
  await expect(page.getByRole('button', { name: 'Read' })).toBeVisible()

  await page.setViewportSize(WIDE)
  await expect(page.getByRole('button', { name: /Read|Fit/ })).toHaveCount(0)
})

test.describe('with a touch screen', () => {
  test.use({ viewport: PHONE, hasTouch: true, isMobile: true })

  for (const mode of ['Fit', 'Read']) {
    test(`pinch zoom works on the Wall in "${mode}"`, async ({ page, browserName }) => {
      test.skip(browserName !== 'chromium', 'Playwright can only pinch in Chromium.')
      await page.goto('/')
      await addRejections(page, 20)
      if (mode === 'Read') await page.getByRole('button', { name: 'Read' }).click()
      await wall(page).evaluate((element) => element.scrollIntoView())
      const wallWidth = () => page.locator('.wall').evaluate((element) => element.getBoundingClientRect().width)
      const width = await wallWidth()

      const session = await page.context().newCDPSession(page)
      await session.send('Input.synthesizePinchGesture', {
        x: PHONE.width / 2,
        y: (await wall(page).boundingBox())!.y + 100,
        scaleFactor: 2,
        gestureSourceType: 'touch',
      })
      await expect.poll(() => page.evaluate(() => window.visualViewport!.scale)).toBeGreaterThan(1.5)
      // The zoom enlarges the page on the screen. The Wall itself keeps its scale.
      expect(await wallWidth()).toBe(width)
    })
  }
})
