import { expect, test, type Page } from '@playwright/test'
import { decode, downloadFromPreview, downloadSnapshot, largestDifference, shareOfColor } from './picture'
import { addRejection, reload, submitRejection, waitUntilSaved } from './saving'
import { finger } from './touch'

const NAMES = [
  'Star', 'Heart', 'Flame', 'Trophy', 'Medal', 'Flexed arm',
  'Coffee cup', 'Broken pencil', 'Paper plane', 'Crying face', 'Party hat', 'NOPE stamp',
]

const panel = (page: Page) => page.getByRole('group', { name: 'Customize' })
const choices = (page: Page) => panel(page).getByRole('group', { name: 'Stickers' }).getByRole('button')
const wall = (page: Page) => page.getByRole('region', { name: 'Wall' })
const stickers = (page: Page) => wall(page).getByRole('button', { name: / sticker$/ })
const sticker = (page: Page, name: string) => wall(page).getByRole('button', { name: `${name} sticker`, exact: true })
const note = (page: Page, who: string) => page.getByRole('article', { name: who, exact: true })
const undo = (page: Page) => page.getByRole('button', { name: 'Undo' })

async function openStickers(page: Page) {
  if ((await panel(page).count()) === 0) await page.getByRole('button', { name: 'Customize' }).click()
  await panel(page).getByRole('tab', { name: 'Stickers' }).click()
}

async function choose(page: Page, ...names: string[]) {
  await openStickers(page)
  for (const name of names) await choices(page).and(page.getByRole('button', { name, exact: true })).click()
  await waitUntilSaved(page)
}

/** Closes the panel, so that it covers nothing and the page has its usual layout. */
const closePanel = (page: Page) => panel(page).getByRole('button', { name: 'Done' }).click()

/** The top left corner of a sticker in Wall units. */
const placeOf = (page: Page, name: string) =>
  sticker(page, name).evaluate((element: HTMLElement) => ({ x: element.offsetLeft, y: element.offsetTop }))

async function centerOf(page: Page, name: string) {
  const box = (await sticker(page, name).boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

async function dragTo(page: Page, name: string, to: { x: number; y: number }) {
  const { x, y } = await centerOf(page, name)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 5 })
  await page.mouse.up()
  await waitUntilSaved(page)
}

const centerOfNote = async (page: Page, who: string) => {
  const box = (await note(page, who).boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

/** The Notes that a sticker overlaps, without the tilt of the Notes. */
const covered = (page: Page) =>
  wall(page).evaluate((element) => {
    const sides = ({ offsetLeft: left, offsetTop: top, offsetWidth, offsetHeight }: HTMLElement) =>
      ({ left, top, right: left + offsetWidth, bottom: top + offsetHeight })
    const stickers = [...element.querySelectorAll<HTMLElement>('.sticker')].map(sides)
    return [...element.querySelectorAll<HTMLElement>('article')]
      .filter((one) => {
        const note = sides(one)
        return stickers.some(({ left, right, top, bottom }) => left < note.right && note.left < right && top < note.bottom && note.top < bottom)
      })
      .map((one) => one.ariaLabel)
  })

test('the person puts any of 12 stickers on the Wall, also one of them several times, and they stay', async ({ page }) => {
  await page.goto('/')
  await openStickers(page)
  await expect(choices(page)).toHaveCount(12)
  for (const [index, name] of NAMES.entries()) await expect(choices(page).nth(index)).toHaveAccessibleName(name)
  await choose(page, ...NAMES, 'Star', 'Star')
  for (const isReloaded of [false, true]) {
    if (isReloaded) await reload(page)
    await expect(stickers(page)).toHaveCount(14)
    await expect(sticker(page, 'Star')).toHaveCount(3)
    // Each drawing did load.
    for (const image of await stickers(page).locator('img').all()) {
      expect(await image.evaluate(async (element: HTMLImageElement) => (await element.decode(), element.naturalWidth))).toBeGreaterThan(0)
    }
  }
  // They are no Rejections: the count and the example Note stay as they were.
  await expect(page.getByText('0 rejections')).toBeVisible()
  await expect(note(page, 'Example Note')).toBeVisible()
  // A new Note stays away from them.
  for (const who of ['Acme', 'Borealis', 'Cobalt']) await addRejection(page, who)
  expect(await covered(page)).toEqual([])
})

/** True if a person sees the whole sticker, and nothing covers it. */
const isInFullView = (page: Page, index: number) =>
  stickers(page).nth(index).evaluate((element) => {
    const { left, right, top, bottom } = element.getBoundingClientRect()
    const [x, y] = [(left + right) / 2, (top + bottom) / 2]
    // Not in the corners, because the sticker is round there. Nor at the edge itself, where Safari can show the scrollbar of "Read" for a moment.
    const spots = [[x, y], [x, top + 8], [x, bottom - 8], [left + 8, y], [right - 8, y]] as const
    return spots.every(([x, y]) => document.elementFromPoint(x, y) === element)
  })

for (const { name, viewport, isReading } of [
  { name: 'a wide screen', viewport: { width: 1280, height: 720 }, isReading: false },
  { name: 'a phone', viewport: { width: 390, height: 844 }, isReading: false },
  { name: 'a phone in "Read"', viewport: { width: 390, height: 844 }, isReading: true },
  { name: 'a phone on its side', viewport: { width: 844, height: 390 }, isReading: false },
]) {
  test(`a new sticker is in full view and beside the one before it: ${name}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize(viewport)
    await page.goto('/')
    for (let index = 0; index < 40; index++) await submitRejection(page, `Company ${index}`)
    await waitUntilSaved(page)
    if (isReading) {
      await page.getByRole('button', { name: 'Read' }).click()
      await expect.poll(async () => (await page.locator('.wall').boundingBox())!.width).toBe(1200)
      await wall(page).evaluate((area) => area.scrollTo(700, 500))
    }
    await openStickers(page)
    let count = 0
    // At the top of the page the Wall can be out of view, and then the page moves to the sticker.
    for (const place of ['top', 'middle', 'end']) {
      await page.evaluate((place) => {
        const { scrollHeight } = document.documentElement
        scrollTo(0, { top: 0, middle: scrollHeight / 3, end: scrollHeight }[place]!)
      }, place)
      const scrolled = await page.evaluate(() => scrollY)
      const places = new Set<string>()
      for (let index = 0; index < 3; index++) {
        await choose(page, 'Star')
        await expect(stickers(page)).toHaveCount(++count)
        await expect.poll(() => isInFullView(page, count - 1), `${place}, ${index}`).toBe(true)
        // The ones before it are not covered.
        for (let other = count - 1 - index; other < count; other++) expect(await isInFullView(page, other)).toBe(true)
        places.add(await stickers(page).nth(count - 1).evaluate((element: HTMLElement) => `${element.offsetLeft} ${element.offsetTop}`))
      }
      expect(places.size).toBe(3)
      if (place === 'middle' && !isReading) expect(await page.evaluate(() => scrollY)).toBe(scrolled)
    }
    if (isReading) expect(await wall(page).evaluate((area) => area.scrollLeft)).toBe(700)
  })
}

test('the mouse moves a sticker inside the edges, the Wall grows with it, and a Note under it does not move', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto('/')
  await addRejection(page, 'Acme')
  await choose(page, 'Star')
  await closePanel(page)
  await dragTo(page, 'Star', await centerOfNote(page, 'Acme'))
  // The Note is at (224, 30) and 170 wide, so its middle is at (309, 115).
  expect(await placeOf(page, 'Star')).toEqual({ x: 254, y: 60 })
  await dragTo(page, 'Star', { x: 5, y: 5 })
  expect(await placeOf(page, 'Star')).toEqual({ x: 0, y: 0 })
  await dragTo(page, 'Star', { x: 1279, y: 600 })
  const { x, y } = await placeOf(page, 'Star')
  expect(x).toBe(1200 - 110)
  expect(y).toBeGreaterThan(230)
  const height = () => page.locator('.wall').evaluate((element: HTMLElement) => element.offsetHeight)
  expect(await height()).toBe(y + 110 + 30)
  expect(await note(page, 'Acme').evaluate((element: HTMLElement) => [element.offsetLeft, element.offsetTop])).toEqual([224, 30])

  await reload(page)
  await expect(stickers(page)).toHaveCount(1)
  expect(await placeOf(page, 'Star')).toEqual({ x, y })
  expect(await height()).toBe(y + 110 + 30)
  // The picture is as tall as the Wall: the title and the count above it, and a margin of 20 below it.
  expect((await decode(page, (await downloadSnapshot(page)).png)).height).toBe((120 + y + 110 + 30 + 20) * 2)
  // A moved Note does not take its sticker along.
  await dragTo(page, 'Star', await centerOfNote(page, 'Acme'))
  const from = await centerOfNote(page, 'Acme')
  await page.mouse.move(from.x - 75, from.y + 70)
  await page.mouse.down()
  await page.mouse.move(from.x + 325, from.y + 170, { steps: 5 })
  await page.mouse.up()
  await waitUntilSaved(page)
  expect(await note(page, 'Acme').evaluate((element: HTMLElement) => [element.offsetLeft, element.offsetTop])).toEqual([624, 130])
  expect(await placeOf(page, 'Star')).toEqual({ x: 254, y: 60 })
})

test('everything works with only a keyboard', async ({ page, browserName }) => {
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab'
  await page.goto('/')
  await addRejection(page, 'Acme')
  await openStickers(page)
  await page.getByRole('button', { name: 'Star', exact: true }).press('Enter')
  await page.getByRole('button', { name: 'Heart', exact: true }).press('Enter')
  await expect(panel(page).getByText('Heart sticker added. Stickers on the Wall: 2.')).toBeAttached()
  await page.keyboard.press('Escape')
  await note(page, 'Acme').focus()
  await page.keyboard.press(tab)
  await expect(sticker(page, 'Star')).toBeFocused()
  const { x, y } = await placeOf(page, 'Star')
  await page.keyboard.press('ArrowRight')
  await expect(sticker(page, 'Star')).toHaveAccessibleDescription('Press Enter to select it.')
  await page.keyboard.press('Space')
  await expect(sticker(page, 'Star')).toHaveAccessibleDescription(/^Selected/)
  for (const key of ['ArrowRight', 'ArrowRight', 'ArrowDown']) await page.keyboard.press(key)
  await expect.poll(() => placeOf(page, 'Star')).toEqual({ x: x + 20, y: y + 10 })
  // The moved sticker is in front of the other one.
  await expect(stickers(page).last()).toHaveAccessibleName('Star sticker')

  await page.keyboard.press(tab)
  const deleteButton = page.getByRole('group', { name: 'Change Star sticker' }).getByRole('button', { name: 'Delete' })
  await expect(deleteButton).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(sticker(page, 'Star')).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.press(tab)
  await page.keyboard.press('Enter')
  await expect(stickers(page)).toHaveCount(1)
  await expect(undo(page)).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(sticker(page, 'Star')).toBeFocused()
  await reload(page)
  await expect(stickers(page)).toHaveCount(2)
  expect(await placeOf(page, 'Star')).toEqual({ x: x + 20, y: y + 10 })
})

async function deleteItem(page: Page, name: string) {
  await wall(page).getByRole(name.endsWith('sticker') ? 'button' : 'article', { name, exact: true }).press('Enter')
  await page.getByRole('group', { name: `Change ${name}` }).getByRole('button', { name: 'Delete' }).click()
}

test('"Undo" shows for 10 seconds, and brings back only the latest deletion: a Note or a sticker', async ({ page }) => {
  await page.clock.install()
  await page.goto('/')
  await addRejection(page, 'Acme')
  await choose(page, 'Star', 'Heart')
  await closePanel(page)
  const place = await placeOf(page, 'Star')

  await deleteItem(page, 'Star sticker')
  await expect(page.getByRole('group', { name: 'Sticker deleted' })).toBeVisible()
  await deleteItem(page, 'Acme')
  await expect(page.getByRole('group', { name: 'Note deleted' })).toBeVisible()
  await expect(undo(page)).toHaveCount(1)
  await undo(page).click()
  await expect(note(page, 'Acme')).toBeVisible()
  await expect(stickers(page)).toHaveCount(1)

  await deleteItem(page, 'Acme')
  await deleteItem(page, 'Heart sticker')
  await page.clock.runFor(9_000)
  await undo(page).click()
  await expect(sticker(page, 'Heart')).toBeVisible()
  await expect(page.getByRole('article')).toHaveCount(0)

  await deleteItem(page, 'Heart sticker')
  await page.clock.runFor(10_000)
  await expect(undo(page)).toHaveCount(0)
  await choose(page, 'Star')
  expect(await placeOf(page, 'Star')).toEqual(place)
})

test('a new Note stays away from a sticker, also from a deleted one while "Undo" shows', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto('/')
  await choose(page, 'Star')
  await closePanel(page)
  // Where the first Note goes on an empty Wall.
  await dragTo(page, 'Star', await centerOfNote(page, 'Example Note'))
  expect(await covered(page)).toEqual(['Example Note'])
  await deleteItem(page, 'Star sticker')
  await addRejection(page, 'Acme')
  await undo(page).click()
  await expect(stickers(page)).toHaveCount(1)
  expect(await covered(page)).toEqual([])
  await addRejection(page, 'Borealis')
  expect(await covered(page)).toEqual([])
  // The person can still put it on a Note.
  await dragTo(page, 'Star', await centerOfNote(page, 'Borealis'))
  expect(await covered(page)).toEqual(['Borealis'])
})

/** What is on top at a place of the Wall, in Wall units. */
const onTop = (page: Page, x: number, y: number) =>
  page.locator('.wall').evaluate(
    (element, [x, y]) => {
      const box = element.getBoundingClientRect()
      return document.elementFromPoint(box.x + x!, box.y + y!)?.closest('[aria-label]')?.ariaLabel
    },
    [x, y],
  )

/** The main color of the heart, the star, and the first Note. */
const [RED, GOLD, YELLOW] = ['#f2545b', '#ffd23f', '#ffe45c']

test('stickers are above every Note in their own order, the same on the page and in the picture', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto('/')
  await addRejection(page, 'Acme')
  await choose(page, 'Star', 'Heart')
  await closePanel(page)
  const middle = await centerOfNote(page, 'Acme')
  await dragTo(page, 'Heart', middle)
  await dragTo(page, 'Star', middle)
  // A moved Note goes in front of the other Notes, but stays under the stickers.
  await note(page, 'Acme').press('Enter')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Escape')
  for (const [front, color] of [['Star', GOLD], ['Heart', RED]] as const) {
    if (front === 'Heart') {
      await sticker(page, 'Heart').press('Enter')
      await page.keyboard.press('ArrowDown')
      await page.keyboard.press('ArrowUp')
      await page.keyboard.press('Escape')
    }
    await waitUntilSaved(page)
    expect(await onTop(page, 309, 115)).toBe(`${front} sticker`)
    const picture = await decode(page, (await downloadSnapshot(page)).png)
    const at = (x: number, y: number) => ({ x: (20 + x) * 2, y: (120 + y) * 2, width: 16, height: 16 })
    expect(shareOfColor(picture, at(305, 111), color!)).toBe(1)
    // Beside the sticker, the Note is in reach.
    expect(await onTop(page, 236, 180)).toBe('Acme')
    expect(shareOfColor(picture, at(240, 150), YELLOW!)).toBe(1)
  }
  // An empty corner of a sticker takes no click.
  expect(await onTop(page, 258, 64)).toBe('Acme')
})

test.describe('compared with a screenshot of the page', () => {
  test.use({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 4.5 })

  test('the picture shows every sticker, and as sharp as on the page in the smallest area', async ({ page }) => {
    await page.goto('/')
    // The smallest area shows 240 units with 1080 pixels.
    for (const name of NAMES) {
      await choose(page, name)
      await closePanel(page)
      await page.mouse.move(0, 0)
      await page.evaluate(() => (document.activeElement as HTMLElement).blur())
      const { x, y } = await placeOf(page, name)
      const screen = await decode(page, await sticker(page, name).screenshot())
      await page.getByRole('button', { name: 'Share' }).click()
      await page.getByRole('radio', { name: 'Square' }).check()
      await page.getByRole('slider', { name: 'Size of the area' }).fill('240')
      const area = page.getByRole('application', { name: 'Area of the picture' })
      const frame = () =>
        page.locator('dialog .snapshot-window .wall').evaluate((element: HTMLElement) => ({ x: -element.offsetLeft / 3, y: -element.offsetTop / 3 }))
      await area.focus()
      while ((await frame()).x > x) await page.keyboard.press('ArrowLeft')
      while ((await frame()).x < x - 100) await page.keyboard.press('ArrowRight')
      const at = await frame()
      const picture = await decode(page, (await downloadFromPreview(page)).png)
      const place = { x: Math.round((x - at.x) * 4.5), y: Math.round(147 + (y - at.y) * 4.5) }
      const whole = { x: 0, y: 0, width: 488, height: 488 }
      expect(place.x + 488).toBeLessThanOrEqual(1080)
      expect.soft(largestDifference(screen, whole, picture, place), name).toBeLessThan(60)
      await deleteItem(page, `${name} sticker`)
    }
  })
})

test('changes to stickers in two tabs lose, double, and bring back nothing', async ({ page, context }) => {
  await page.goto('/')
  await addRejection(page, 'Acme')
  const otherTab = await context.newPage()
  await otherTab.goto('/')
  await Promise.all([openStickers(page), openStickers(otherTab)])
  const pick = (tab: Page, name: string) => panel(tab).getByRole('button', { name, exact: true }).click()
  await Promise.all([pick(page, 'Star'), pick(otherTab, 'Heart')])
  await Promise.all([pick(page, 'Flame'), pick(otherTab, 'Trophy')])
  for (const tab of [page, otherTab]) {
    await expect(stickers(tab)).toHaveCount(4)
    await waitUntilSaved(tab)
    await closePanel(tab)
  }
  // Each has its own place, also if both tabs added one at the same time.
  const places = await Promise.all(['Star', 'Heart', 'Flame', 'Trophy'].map((name) => placeOf(page, name)))
  expect(new Set(places.map(({ x, y }) => `${x} ${y}`)).size).toBe(4)

  // One tab moves the sticker while the other one edits the Wall and a Note.
  const start = await centerOf(page, 'Star')
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(start.x + 50, start.y + 100, { steps: 5 })
  await expect(sticker(page, 'Star')).toHaveClass(/moving/)
  await otherTab.getByRole('button', { name: 'Customize' }).click()
  await panel(otherTab).getByLabel('Title').fill('Forty times no')
  await deleteItem(otherTab, 'Heart sticker')
  await expect(sticker(page, 'Heart')).toHaveCount(0)
  await page.mouse.up()
  await waitUntilSaved(page)
  const moved = { x: places[0]!.x + 50, y: places[0]!.y + 100 }
  await expect.poll(() => placeOf(otherTab, 'Star')).toEqual(moved)

  // A drop does not bring back a sticker that another tab deleted.
  await page.mouse.down()
  await page.mouse.move(start.x + 90, start.y + 140, { steps: 5 })
  await deleteItem(otherTab, 'Star sticker')
  await expect(sticker(page, 'Star')).toHaveCount(0)
  await page.mouse.up()
  await waitUntilSaved(page)
  await expect(stickers(page)).toHaveCount(2)
  await undo(otherTab).click()
  await expect(stickers(page)).toHaveCount(3)
  expect(await placeOf(page, 'Star')).toEqual(moved)

  // The controls of a sticker close when another tab deletes it.
  await sticker(page, 'Flame').press('Enter')
  await deleteItem(otherTab, 'Flame sticker')
  await expect(page.getByRole('group', { name: /^Change/ })).toHaveCount(0)
  await expect(wall(page)).toBeFocused()
  await reload(page)
  await expect(stickers(page)).toHaveCount(2)
  await expect(page.locator('main > h1')).toHaveText('Forty times no')
  await expect(note(page, 'Acme')).toBeVisible()
})

test('in the preview, a sticker does not block a tap on the Note under it', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto('/')
  await addRejection(page, 'Acme')
  await choose(page, 'Star')
  await closePanel(page)
  await dragTo(page, 'Star', await centerOfNote(page, 'Acme'))
  await page.getByRole('button', { name: 'Share' }).click()
  const dialog = page.getByRole('dialog')
  for (const shape of ['Whole Wall', 'Square']) {
    await page.getByRole('radio', { name: shape }).check()
    await expect(dialog.locator('.sticker').first()).toBeAttached()
    const box = (await dialog.locator('.sticker').last().boundingBox())!
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    await expect(dialog.getByRole('button', { name: /^Show Acme/ })).toHaveCount(1)
    await dialog.getByRole('button', { name: /^Show Acme/ }).click()
  }
  await expect(dialog.getByRole('button', { name: / sticker$/ })).toHaveCount(0)
})

for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 844 }, { width: 360, height: 640 }, { width: 844, height: 390 }]) {
  test(`all parts of the panel are in view without a scroll, with a size for a finger: ${viewport.width} × ${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport)
    await page.goto('/')
    await page.getByRole('button', { name: 'Customize' }).click()
    for (const part of ['Wall', 'Handwriting', 'Stickers']) {
      await panel(page).getByRole('tab', { name: part }).click()
      for (const control of await panel(page).locator('button, .pick label').all()) {
        await expect(control).toBeInViewport({ ratio: 1 })
        const box = (await control.boundingBox())!
        expect(box.height).toBeGreaterThanOrEqual(44)
        expect(box.width).toBeGreaterThanOrEqual(44)
        expect(await control.evaluate((element) => element.scrollWidth - element.clientWidth), (await control.textContent())!).toBe(0)
      }
      const [height, content] = await panel(page).evaluate((element) => [element.clientHeight, element.scrollHeight])
      expect(content).toBe(height)
      expect(height).toBeLessThanOrEqual(viewport.height * 0.45)
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
  })
}

test.describe('with a real touch', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  test.skip(({ browserName }) => browserName !== 'chromium', 'Playwright can only send real touches in Chromium.')

  test('a press picks up a sticker, and a tap selects it', async ({ page }) => {
    await page.goto('/')
    await addRejection(page, 'Acme')
    await choose(page, 'Star')
    await closePanel(page)
    await sticker(page, 'Star').evaluate((element) => element.scrollIntoView({ block: 'center' }))
    const start = await centerOf(page, 'Star')
    const place = await placeOf(page, 'Star')
    const touch = await finger(page)
    await touch.press(start)
    await expect(sticker(page, 'Star')).toHaveClass(/moving/)
    await touch.moveBy(-60, 40)
    await touch.lift()
    await waitUntilSaved(page)
    await expect(sticker(page, 'Star')).not.toHaveClass(/moving/)
    const after = await placeOf(page, 'Star')
    const scale = 374 / 1200
    expect(Math.abs(after.x - place.x + 60 / scale)).toBeLessThanOrEqual(1)
    expect(Math.abs(after.y - place.y - 40 / scale)).toBeLessThanOrEqual(1)
    await sticker(page, 'Star').tap()
    const controls = page.getByRole('group', { name: 'Change Star sticker' })
    await expect(controls).toBeInViewport({ ratio: 1 })
    await controls.getByRole('button', { name: 'Delete' }).tap()
    await expect(stickers(page)).toHaveCount(0)
  })
})

test('a Wall that was saved before stickers and handwriting opens with the defaults', async ({ page }) => {
  await page.goto('/')
  await addRejection(page, 'Acme')
  await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve) => {
      const open = indexedDB.open('great-wall-of-rejections')
      open.onsuccess = () => resolve(open.result)
    })
    const old = { id: 'a', who: 'Borealis', detail: '', date: '2026-03-04', x: 300, y: 60, size: 'medium', tilt: 0, color: 'pink' }
    const transaction = database.transaction('walls', 'readwrite')
    transaction.objectStore('walls').put({ version: 1, rejections: [old] }, 'wall')
    await new Promise((resolve) => (transaction.oncomplete = resolve))
    database.close()
  })
  await page.reload()
  await note(page, 'Borealis').click()
  await expect(page.getByRole('radio', { name: 'None', exact: true })).toBeChecked()
  await expect(stickers(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'Customize' }).click()
  await panel(page).getByRole('tab', { name: 'Handwriting' }).click()
  await expect(panel(page).getByRole('radio', { name: 'Gochi Hand' })).toBeChecked()
  await choose(page, 'Star')
  await reload(page)
  await expect(stickers(page)).toHaveCount(1)
})
