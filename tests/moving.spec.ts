import { expect, test, type Page } from '@playwright/test'
import { decode, downloadSnapshot, shareOfColor } from './picture'
import { addRejection, reload, waitUntilSaved } from './saving'

const WIDE = { width: 1280, height: 720 }
const PHONE = { width: 390, height: 844 }

const notes = (page: Page) => page.getByRole('article')
const note = (page: Page, who: string) => page.getByRole('article', { name: who, exact: true })
const controls = (page: Page) => page.getByRole('group', { name: /^Change / })

async function openWall(page: Page, ...names: string[]) {
  await page.goto('/')
  for (const who of names) await addRejection(page, who)
  await expect(notes(page)).toHaveCount(names.length)
}

/** The center of a Note in the window. The tilt of a Note does not move its center. */
async function centerOf(page: Page, who: string) {
  const box = (await note(page, who).boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

/** The center of a Note in Wall units. */
async function placeOf(page: Page, who: string) {
  const [x, y] = await note(page, who).evaluate((element) => {
    const surface = element.closest('.wall')!.getBoundingClientRect()
    const box = element.getBoundingClientRect()
    const scale = surface.width / 1200
    return [(box.x + box.width / 2 - surface.x) / scale, (box.y + box.height / 2 - surface.y) / scale]
  })
  return { x: Math.round(x!), y: Math.round(y!) }
}

/** Presses the mouse button on a Note and moves by a distance in the window. The button stays down. */
async function startDrag(page: Page, who: string, distance: { x: number; y: number }) {
  const { x, y } = await centerOf(page, who)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + distance.x, y + distance.y, { steps: 5 })
}

// The first Note hangs at (309, 115).
for (const { viewport, distance, place } of [
  { viewport: WIDE, distance: { x: 200, y: 150 }, place: { x: 509, y: 265 } },
  // At 700 pixels, the Wall is 660 pixels wide: 110 pixels are 200 units.
  { viewport: { width: 700, height: 720 }, distance: { x: 110, y: 165 }, place: { x: 509, y: 415 } },
]) {
  test(`the mouse moves a Note, and it stays there on every screen: ${viewport.width}`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await openWall(page, 'Acme')
    expect(await placeOf(page, 'Acme')).toEqual({ x: 309, y: 115 })
    const before = await centerOf(page, 'Acme')
    await startDrag(page, 'Acme', distance)
    // The Note is under the pointer before the person drops it.
    await expect.poll(async () => Math.abs((await centerOf(page, 'Acme')).x - before.x - distance.x)).toBeLessThan(1)
    expect(Math.abs((await centerOf(page, 'Acme')).y - before.y - distance.y)).toBeLessThan(1)
    await page.mouse.up()
    await expect(controls(page)).toHaveCount(0)
    expect(await placeOf(page, 'Acme')).toEqual(place)

    await reload(page)
    await expect(note(page, 'Acme')).toBeVisible()
    expect(await placeOf(page, 'Acme')).toEqual(place)
    for (const size of [PHONE, WIDE]) {
      await page.setViewportSize(size)
      await expect.poll(async () => (await page.locator('.wall').boundingBox())!.width).toBe(size === WIDE ? 1200 : 374)
      const { x, y } = await placeOf(page, 'Acme')
      expect(Math.abs(x - place.x) + Math.abs(y - place.y)).toBeLessThanOrEqual(1)
    }
  })
}

const wallHeight = (page: Page) => page.locator('.wall').evaluate((wall) => (wall as HTMLElement).offsetHeight)

/** The four sides of a Note with its tilt, in Wall units from the same side of the Wall. */
async function roomAround(page: Page, who: string) {
  return note(page, who).evaluate((element) => {
    const surface = element.closest('.wall')!.getBoundingClientRect()
    const box = element.getBoundingClientRect()
    const scale = surface.width / 1200
    return {
      left: (box.left - surface.left) / scale,
      right: (surface.right - box.right) / scale,
      top: (box.top - surface.top) / scale,
      bottom: (surface.bottom - box.bottom) / scale,
    }
  })
}

for (const viewport of [WIDE, PHONE]) {
  test(`a Note stays inside the left, right, and top edges, and the Wall grows at the bottom: ${viewport.width}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport)
    await openWall(page, 'Acme')
    const { height, width } = viewport
    for (const { side, distance } of [
      { side: 'left', distance: { x: -width, y: 0 } },
      { side: 'right', distance: { x: 2 * width, y: 0 } },
      { side: 'top', distance: { x: 0, y: -height } },
    ] as const) {
      await startDrag(page, 'Acme', distance)
      await page.mouse.up()
      await waitUntilSaved(page)
      const room = await roomAround(page, 'Acme')
      expect(room[side]).toBeGreaterThanOrEqual(-0.01)
      expect(room[side]).toBeLessThan(1.5)
    }

    const before = await wallHeight(page)
    await startDrag(page, 'Acme', { x: 0, y: height * 0.4 })
    await expect.poll(() => wallHeight(page)).toBeGreaterThan(before + 100)
    await page.mouse.up()
    await waitUntilSaved(page)
    const { bottom } = await roomAround(page, 'Acme')
    expect(bottom).toBeGreaterThan(10)
    expect(bottom).toBeLessThan(31)
    const after = await wallHeight(page)
    await reload(page)
    await expect(note(page, 'Acme')).toBeVisible()
    expect(await wallHeight(page)).toBe(after)
  })
}

/** The Note that a person sees at a point of the window. */
const noteAt = (page: Page, point: { x: number; y: number }) =>
  page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('article')?.ariaLabel, point)

test('a moved Note is in front during and after the drag, also after a reload and in the Snapshot', async ({ page }) => {
  await openWall(page, 'Acme', 'Borealis', 'Cobalt')
  // Acme covers the left half of Borealis.
  await startDrag(page, 'Acme', { x: 110, y: 0 })
  await expect(note(page, 'Acme')).toHaveClass(/moving/)
  const overlap = { x: (await centerOf(page, 'Acme')).x + 40, y: (await centerOf(page, 'Acme')).y }
  expect(await noteAt(page, overlap)).toBe('Acme')
  await page.mouse.up()
  await expect(note(page, 'Acme')).not.toHaveClass(/moving/)
  await expect(notes(page)).toHaveText([/Borealis/, /Cobalt/, /Acme/])
  expect(await noteAt(page, overlap)).toBe('Acme')
  // The focus stays on the Note, although its element moved in the document.
  await expect(note(page, 'Acme')).toBeFocused()

  await reload(page)
  await expect(notes(page)).toHaveText([/Borealis/, /Cobalt/, /Acme/])
  expect(await noteAt(page, overlap)).toBe('Acme')

  const picture = await decode(page, (await downloadSnapshot(page)).png)
  const scale = picture.width / 1240
  const surface = (await page.locator('.wall').boundingBox())!
  const heading = 28 + 44 + 48 // Above the Wall: the space at the edge, the title, and the count.
  const area = {
    x: Math.round((overlap.x - surface.x + 20) * scale),
    y: Math.round((overlap.y - surface.y + heading) * scale),
    width: 20,
    height: 10,
  }
  // Acme is yellow and Borealis is pink.
  expect(shareOfColor(picture, area, '#ffe45c')).toBe(1)
})

test('a small movement during a click still selects, and a drag selects nothing and keeps the open controls', async ({
  page,
}) => {
  await openWall(page, 'Acme', 'Borealis', 'Cobalt')
  await startDrag(page, 'Acme', { x: 2, y: 2 })
  await page.mouse.up()
  await expect(controls(page)).toHaveAccessibleName('Change Acme')
  expect(await placeOf(page, 'Acme')).toEqual({ x: 309, y: 115 })

  // A drag of another Note. The controls of Acme cover Borealis, but not the center of Cobalt.
  await controls(page).getByLabel('Who said no?').fill('Half-typed')
  await startDrag(page, 'Cobalt', { x: 200, y: 300 })
  await page.mouse.up()
  await waitUntilSaved(page)
  expect(await placeOf(page, 'Cobalt')).toEqual({ x: 897, y: 415 })
  await expect(controls(page)).toHaveAccessibleName('Change Acme')
  await expect(controls(page).getByLabel('Who said no?')).toHaveValue('Half-typed')

  // The controls follow the selected Note.
  const gap = async () => (await controls(page).boundingBox())!.x - (await centerOf(page, 'Acme')).x
  const before = await gap()
  await startDrag(page, 'Acme', { x: 100, y: 200 })
  await expect.poll(gap).toBeCloseTo(before)
  await page.mouse.up()
  await waitUntilSaved(page)
  expect(await gap()).toBeCloseTo(before)
  await expect(controls(page).getByLabel('Who said no?')).toHaveValue('Half-typed')

  // The next click is a normal click again.
  await page.getByRole('heading').click()
  await expect(controls(page)).toHaveCount(0)
  await expect(note(page, 'Half-typed')).toBeVisible()
})

test('the arrow keys move the selected Note by 10 units, and no quick key press is lost', async ({ page }) => {
  await openWall(page, 'Acme', 'Borealis')
  await note(page, 'Acme').focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await expect(controls(page)).toHaveAccessibleName('Change Acme')
  // The Note was not selected at the first key press.
  expect(await placeOf(page, 'Acme')).toEqual({ x: 309, y: 115 })

  await page.keyboard.press('ArrowRight')
  await expect.poll(() => placeOf(page, 'Acme')).toEqual({ x: 319, y: 115 })
  // All events in one task, faster than any person or any save.
  await note(page, 'Acme').evaluate((element) => {
    const keys = [...Array(30).fill('ArrowDown'), ...Array(5).fill('ArrowUp'), ...Array(7).fill('ArrowLeft')]
    for (const key of keys) {
      element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
    }
  })
  await expect.poll(() => placeOf(page, 'Acme')).toEqual({ x: 249, y: 365 })
  await expect(notes(page)).toHaveText([/Borealis/, /Acme/])
  await expect(note(page, 'Acme')).toBeFocused()

  // In a field, the arrow keys move the text cursor.
  await controls(page).getByLabel('Who said no?').focus()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowUp')
  await waitUntilSaved(page)
  expect(await placeOf(page, 'Acme')).toEqual({ x: 249, y: 365 })

  await reload(page)
  await expect(notes(page)).toHaveText([/Borealis/, /Acme/])
  expect(await placeOf(page, 'Acme')).toEqual({ x: 249, y: 365 })
})

for (const mode of ['Fit', 'Read']) {
  test(`the arrow keys keep the Note in view and inside the edges, and do not scroll by themselves: "${mode}"`, async ({
    page,
  }) => {
    await page.setViewportSize(PHONE)
    await openWall(page, 'Acme')
    if (mode === 'Read') {
      await page.getByRole('button', { name: 'Read' }).click()
      await expect.poll(async () => (await page.locator('.wall').boundingBox())!.width).toBe(1200)
    }
    await note(page, 'Acme').focus()
    await page.keyboard.press('Enter')
    const scroll = () =>
      page.evaluate(() => [scrollX, scrollY, ...[...document.querySelectorAll('.wall-area')].map((a) => a.scrollLeft)])
    // The whole Note is in view, and in "Read" the Wall can scroll to both sides.
    await note(page, 'Acme').evaluate((element) => element.scrollIntoView({ block: 'nearest', inline: 'center' }))
    const before = await scroll()
    if (mode === 'Read') expect(before[2]).toBeGreaterThan(50)
    await page.keyboard.press('ArrowLeft')
    await expect.poll(() => placeOf(page, 'Acme')).toEqual({ x: 299, y: 115 })
    expect(await scroll()).toEqual(before)

    const press = async (key: string, times: number) => {
      for (let count = 0; count < times; count++) await page.keyboard.press(key)
    }
    await press('ArrowDown', 60)
    await expect.poll(() => placeOf(page, 'Acme')).toEqual({ x: 299, y: 715 })
    await expect(note(page, 'Acme')).toBeInViewport({ ratio: 0.99 })
    await press('ArrowRight', 90)
    await expect(note(page, 'Acme')).toBeInViewport({ ratio: 0.99 })
    expect((await roomAround(page, 'Acme')).right).toBeGreaterThanOrEqual(-0.01)
    await press('ArrowUp', 75)
    expect((await roomAround(page, 'Acme')).top).toBeGreaterThanOrEqual(-0.01)
    await expect(note(page, 'Acme')).toBeInViewport({ ratio: 0.99 })
  })
}

/** Moves a Note down with the keyboard, which makes the Wall taller. Leaves it not selected. */
async function hangLower(page: Page, who: string, units: number) {
  await note(page, who).focus()
  await page.keyboard.press('Enter')
  await expect(controls(page)).toBeVisible()
  await note(page, who).evaluate((element, steps) => {
    for (let count = 0; count < steps; count++) {
      element.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))
    }
  }, units / 10)
  await page.keyboard.press('Escape')
  await expect(controls(page)).toHaveCount(0)
  await waitUntilSaved(page)
}

test('a Note stays under the pointer when the page scrolls during the drag', async ({ page }) => {
  await page.setViewportSize(WIDE)
  await openWall(page, 'Acme', 'Borealis')
  await hangLower(page, 'Borealis', 2000)
  await page.evaluate(() => scrollTo(0, 0))
  await startDrag(page, 'Acme', { x: 50, y: 50 })
  const before = await centerOf(page, 'Acme')
  await page.evaluate(() => scrollTo(0, 400))
  await expect.poll(async () => Math.round((await centerOf(page, 'Acme')).y - before.y)).toBe(0)
  await page.mouse.up()
  await expect(note(page, 'Acme')).not.toHaveClass(/moving/)
  expect(await placeOf(page, 'Acme')).toEqual({ x: 359, y: 565 })
})

test('the lowest Note moves up only as far as the pointer, although the Wall then gets shorter', async ({ page }) => {
  await page.setViewportSize(WIDE)
  await openWall(page, 'Acme')
  await hangLower(page, 'Acme', 2000)
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
  const place = await placeOf(page, 'Acme')
  const height = await wallHeight(page)
  const before = await centerOf(page, 'Acme')
  await startDrag(page, 'Acme', { x: 0, y: -200 })
  await expect.poll(async () => Math.round((await centerOf(page, 'Acme')).y - before.y)).toBe(-200)
  await page.mouse.up()
  await expect(note(page, 'Acme')).not.toHaveClass(/moving/)
  expect(await placeOf(page, 'Acme')).toEqual({ x: place.x, y: place.y - 200 })
  await expect.poll(() => wallHeight(page)).toBe(height - 200)
})

test('a Note that is held at the bottom of the window moves on past the bottom of the Wall', async ({ page }) => {
  await page.setViewportSize(WIDE)
  await openWall(page, 'Acme')
  const { x, y } = await centerOf(page, 'Acme')
  await startDrag(page, 'Acme', { x: 0, y: 715 - y })
  await expect.poll(() => wallHeight(page)).toBeGreaterThan(1500)
  // The scrolling stops when the pointer leaves the edge.
  await page.mouse.move(x, 400)
  const height = await wallHeight(page)
  await page.mouse.move(x + 100, 400)
  expect(await wallHeight(page)).toBe(height)
  await expect(note(page, 'Acme')).toBeInViewport({ ratio: 0.99 })
  await page.mouse.up()
  await waitUntilSaved(page)
  const place = await placeOf(page, 'Acme')
  expect(place.y).toBeGreaterThan(700)
  await reload(page)
  await expect(note(page, 'Acme')).toBeAttached()
  expect(await placeOf(page, 'Acme')).toEqual(place)
})

test('in "Read", a Note moves to a part of the Wall that was out of view, also past the bottom', async ({ page }) => {
  await page.setViewportSize(PHONE)
  await openWall(page, 'Acme')
  await page.getByRole('button', { name: 'Read' }).click()
  await expect.poll(async () => (await page.locator('.wall').boundingBox())!.width).toBe(1200)
  const wall = page.getByRole('region', { name: 'Wall' })
  await wall.evaluate((area) => area.scrollTo(150, 0))
  const { x, y } = await centerOf(page, 'Acme')
  await startDrag(page, 'Acme', { x: 385 - x, y: 0 })
  await expect.poll(() => wall.evaluate((area) => area.scrollLeft)).toBeGreaterThan(800)
  await page.mouse.move(200, 838)
  await expect.poll(() => wallHeight(page)).toBeGreaterThan(1200)
  await page.mouse.move(200, 400)
  await expect.poll(async () => Math.round((await centerOf(page, 'Acme')).y)).toBeLessThan(400 + 5)
  await expect(note(page, 'Acme')).toBeInViewport({ ratio: 0.99 })
  await page.mouse.up()
  await waitUntilSaved(page)
  const place = await placeOf(page, 'Acme')
  expect(place.x).toBeGreaterThan(800)
  expect(place.y).toBeGreaterThan(y)
  // The Wall never scrolls sideways past its own edge.
  expect(await wall.evaluate((area) => area.scrollWidth)).toBe(1200)
})

/** One finger on the screen. Unlike `tap`, these are real touches, so the browser scrolls if it wants to. */
async function finger(page: Page) {
  const session = await page.context().newCDPSession(page)
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', points: { x: number; y: number }[]) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: points })
  let at = { x: 0, y: 0 }
  return {
    async press(point: { x: number; y: number }) {
      at = point
      await send('touchStart', [at])
    },
    async moveBy(x: number, y: number) {
      const from = at
      for (let step = 1; step <= 8; step++) {
        at = { x: from.x + (x * step) / 8, y: from.y + (y * step) / 8 }
        await send('touchMove', [at])
      }
    },
    lift: () => send('touchEnd', []),
    interrupt: () => send('touchCancel', []),
  }
}

test.describe('with a real touch', () => {
  test.use({ viewport: { width: 390, height: 600 }, hasTouch: true, isMobile: true })
  test.skip(({ browserName }) => browserName !== 'chromium', 'Playwright can only send real touches in Chromium.')

  for (const mode of ['Fit', 'Read']) {
    test(`a press picks up a Note, and then the page does not scroll: "${mode}"`, async ({ page }) => {
      await openWall(page, 'Acme', 'Borealis')
      await hangLower(page, 'Acme', 1000)
      await hangLower(page, 'Borealis', 3000)
      if (mode === 'Read') {
        await page.getByRole('button', { name: 'Read' }).click()
        await expect.poll(async () => (await page.locator('.wall').boundingBox())!.width).toBe(1200)
      }
      await note(page, 'Acme').evaluate((element) => element.scrollIntoView({ block: 'center', inline: 'center' }))
      const scroll = () =>
        page.evaluate(() => {
          const area = document.querySelector('.wall-area')!
          return [Math.round(scrollY), area.scrollLeft, area.scrollTop]
        })
      const [scrolled, place, start] = [await scroll(), await placeOf(page, 'Acme'), await centerOf(page, 'Acme')]
      const touch = await finger(page)
      await touch.press(start)
      await expect(note(page, 'Acme')).toHaveClass(/moving/)
      await touch.moveBy(60, -90)
      await expect.poll(async () => Math.round((await centerOf(page, 'Acme')).y - start.y)).toBe(-90)
      expect(Math.round((await centerOf(page, 'Acme')).x - start.x)).toBe(60)
      expect(await scroll()).toEqual(scrolled)
      await touch.lift()
      await expect(notes(page)).toHaveText([/Borealis/, /Acme/])
      await waitUntilSaved(page)
      await expect(controls(page)).toHaveCount(0)
      const scale = mode === 'Read' ? 1 : 374 / 1200
      const after = await placeOf(page, 'Acme')
      expect(Math.abs(after.x - place.x - 60 / scale)).toBeLessThanOrEqual(1)
      expect(Math.abs(after.y - place.y + 90 / scale)).toBeLessThanOrEqual(1)
    })
  }

  test('a swipe that starts on a Note scrolls the page and does not move the Note', async ({ page }) => {
    await openWall(page, 'Acme', 'Borealis')
    await hangLower(page, 'Borealis', 3000)
    await page.evaluate(() => scrollTo(0, 0))
    const touch = await finger(page)
    await touch.press(await centerOf(page, 'Acme'))
    await touch.moveBy(0, -200)
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100)
    await touch.lift()
    // The page can roll on after the swipe, and then the Note is not where it was measured.
    await page.evaluate(async () => {
      for (let still = 0, last = scrollY; still < 10; last = scrollY) {
        await new Promise(requestAnimationFrame)
        still = scrollY === last ? still + 1 : 0
      }
    })
    await note(page, 'Acme').evaluate((element) => element.scrollIntoView({ block: 'center' }))
    // The next touch is the proof that the page handled the first one.
    await touch.press(await centerOf(page, 'Acme'))
    await expect(note(page, 'Acme')).toHaveClass(/moving/)
    expect(await placeOf(page, 'Acme')).toEqual({ x: 309, y: 115 })
    await expect(notes(page)).toHaveText([/Acme/, /Borealis/])

    // A long press without movement is a slow tap.
    await touch.lift()
    await expect(controls(page)).toHaveAccessibleName('Change Acme')
    await expect(note(page, 'Acme')).not.toHaveClass(/moving/)
    await expect(notes(page)).toHaveText([/Acme/, /Borealis/])
  })

  test('an interrupted touch puts the Note back to its saved place', async ({ page }) => {
    await openWall(page, 'Acme', 'Borealis')
    const touch = await finger(page)
    await touch.press(await centerOf(page, 'Acme'))
    await expect(note(page, 'Acme')).toHaveClass(/moving/)
    await touch.moveBy(0, 80)
    await expect.poll(async () => (await placeOf(page, 'Acme')).y).toBeGreaterThan(300)
    await touch.interrupt()
    await expect(note(page, 'Acme')).not.toHaveClass(/moving/)
    for (const isReloaded of [false, true]) {
      if (isReloaded) await reload(page)
      await expect(notes(page)).toHaveText([/Acme/, /Borealis/])
      expect(await placeOf(page, 'Acme')).toEqual({ x: 309, y: 115 })
    }
  })
})

/** Sends only the events of a touch. The browser itself does not scroll or make a click. */
async function sendTouchEvent(page: Page, who: string, type: string, x: number, y: number) {
  await note(page, who).dispatchEvent(type, {
    pointerType: 'touch',
    pointerId: 7,
    isPrimary: true,
    button: type === 'pointermove' ? -1 : 0,
    buttons: type === 'pointerup' ? 0 : 1,
    clientX: x,
    clientY: y,
    bubbles: true,
    cancelable: true,
  })
}

test('a touch picks up a Note after 300 milliseconds, and not if the finger moves away before', async ({ page }) => {
  await page.clock.install()
  await openWall(page, 'Acme')
  await page.clock.pauseAt(new Date(Date.now() + 3_600_000))
  const { x, y } = await centerOf(page, 'Acme')

  await sendTouchEvent(page, 'Acme', 'pointerdown', x, y)
  await page.clock.runFor(299)
  await expect(note(page, 'Acme')).not.toHaveClass(/moving/)
  await page.clock.runFor(1)
  await expect(note(page, 'Acme')).toHaveClass(/moving/)
  await sendTouchEvent(page, 'Acme', 'pointermove', x + 100, y + 40)
  await sendTouchEvent(page, 'Acme', 'pointerup', x + 100, y + 40)
  await expect(note(page, 'Acme')).not.toHaveClass(/moving/)
  expect(await placeOf(page, 'Acme')).toEqual({ x: 409, y: 155 })

  await sendTouchEvent(page, 'Acme', 'pointerdown', x + 100, y + 40)
  await page.clock.runFor(200)
  await sendTouchEvent(page, 'Acme', 'pointermove', x + 100, y + 60)
  await page.clock.runFor(1000)
  await sendTouchEvent(page, 'Acme', 'pointermove', x + 100, y + 200)
  await sendTouchEvent(page, 'Acme', 'pointerup', x + 100, y + 200)
  await expect(note(page, 'Acme')).not.toHaveClass(/moving/)
  expect(await placeOf(page, 'Acme')).toEqual({ x: 409, y: 155 })

  // A second finger before the pick-up is a pinch.
  await sendTouchEvent(page, 'Acme', 'pointerdown', x + 100, y + 40)
  await page.locator('main').dispatchEvent('pointerdown', { pointerType: 'touch', pointerId: 8, bubbles: true })
  await page.clock.runFor(1000)
  await expect(note(page, 'Acme')).not.toHaveClass(/moving/)

  // An interrupted touch puts the Note back.
  await sendTouchEvent(page, 'Acme', 'pointerdown', x + 100, y + 40)
  await page.clock.runFor(300)
  await sendTouchEvent(page, 'Acme', 'pointermove', x + 200, y + 240)
  await expect.poll(() => placeOf(page, 'Acme')).toEqual({ x: 509, y: 355 })
  await sendTouchEvent(page, 'Acme', 'pointercancel', x + 200, y + 240)
  await expect(note(page, 'Acme')).not.toHaveClass(/moving/)
  expect(await placeOf(page, 'Acme')).toEqual({ x: 409, y: 155 })
})

test('a move and a change in another tab at the same time lose nothing', async ({ page, context }) => {
  await openWall(page, 'Acme', 'Borealis', 'Cobalt')
  const otherTab = await context.newPage()
  await otherTab.goto('/')
  await expect(notes(otherTab)).toHaveCount(3)

  // The other tab moves and edits the Note during the drag: the text stays, and the drop decides the place.
  await startDrag(page, 'Acme', { x: 100, y: 200 })
  await expect(note(page, 'Acme')).toHaveClass(/moving/)
  await note(otherTab, 'Acme').click()
  await otherTab.keyboard.press('ArrowDown')
  await waitUntilSaved(otherTab)
  await controls(otherTab).getByLabel('Detail (optional)').fill('Never replied')
  await controls(otherTab).getByRole('button', { name: 'Save' }).click()
  // The element of the Note moved in the document of this page, and the drag goes on.
  await expect(notes(page)).toHaveText([/Borealis/, /Cobalt/, /^AcmeNever replied/])
  expect(await placeOf(page, 'Acme')).toEqual({ x: 409, y: 315 })
  await page.mouse.move(309 + 40 + 200, 400)
  await page.mouse.up()
  await waitUntilSaved(page)
  const dropped = await placeOf(page, 'Acme')
  expect(dropped).not.toEqual({ x: 409, y: 315 })
  await expect.poll(() => placeOf(otherTab, 'Acme')).toEqual(dropped)
  await expect(notes(otherTab)).toHaveText([/Borealis/, /Cobalt/, /^AcmeNever replied/])

  // The other tab deletes the Note during the drag: the drop does not bring it back.
  await startDrag(page, 'Acme', { x: 100, y: 0 })
  await note(otherTab, 'Acme').click()
  await controls(otherTab).getByRole('button', { name: 'Delete' }).click()
  await expect(notes(page)).toHaveText([/Borealis/, /Cobalt/])
  await page.mouse.up()
  await waitUntilSaved(page)
  await otherTab.getByRole('button', { name: 'Undo' }).click()
  for (const tab of [page, otherTab]) {
    await expect(notes(tab)).toHaveText([/Borealis/, /Cobalt/, /^AcmeNever replied/])
    expect(await placeOf(tab, 'Acme')).toEqual(dropped)
  }
  await reload(page)
  await expect(notes(page)).toHaveCount(3)
})

test('"Undo" brings back a moved Note to the place that it had when it was deleted', async ({ page }) => {
  await openWall(page, 'Acme', 'Borealis')
  await startDrag(page, 'Acme', { x: 150, y: 250 })
  await page.mouse.up()
  await expect(notes(page)).toHaveText([/Borealis/, /Acme/])
  await note(page, 'Acme').click()
  await controls(page).getByRole('button', { name: 'Delete' }).click()
  await expect(notes(page)).toHaveText([/Borealis/])
  await page.getByRole('button', { name: 'Undo' }).click()
  for (const isReloaded of [false, true]) {
    if (isReloaded) await reload(page)
    await expect(notes(page)).toHaveText([/Borealis/, /Acme/])
    expect(await placeOf(page, 'Acme')).toEqual({ x: 459, y: 365 })
  }
})
