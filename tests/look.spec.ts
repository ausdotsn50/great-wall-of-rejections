import { expect, test, type Page } from '@playwright/test'
import { averageColor, decode, downloadFromPreview, shareOfColor } from './picture'
import { addRejection, reload, submitRejection, waitUntilSaved } from './saving'

const notes = (page: Page) => page.getByRole('article')
const note = (page: Page, who: string) => page.getByRole('article', { name: who, exact: true })
const controls = (page: Page) => page.getByRole('group', { name: /^Change / })
const choice = (page: Page, name: string) => controls(page).getByRole('radio', { name, exact: true })

async function openWall(page: Page, ...names: string[]) {
  await page.goto('/')
  for (const who of names) await addRejection(page, who)
  await expect(notes(page)).toHaveCount(names.length)
}

/** The color and the size of a Note, without its tilt. */
const lookOf = (page: Page, who: string) =>
  note(page, who).evaluate((element: HTMLElement) => ({
    color: getComputedStyle(element).backgroundColor,
    width: element.offsetWidth,
    height: element.offsetHeight,
  }))

const COLORS = [
  { name: 'Yellow', color: 'rgb(255, 228, 92)' },
  { name: 'Pink', color: 'rgb(255, 158, 196)' },
  { name: 'Green', color: 'rgb(143, 227, 192)' },
  { name: 'Blue', color: 'rgb(143, 208, 255)' },
  { name: 'Orange', color: 'rgb(255, 183, 101)' },
  { name: 'White', color: 'rgb(255, 255, 255)' },
]

test('the person picks one of six colors, and the Note keeps it', async ({ page }) => {
  await openWall(page, 'Acme')
  await note(page, 'Acme').click()
  await expect(controls(page).getByRole('group', { name: 'Color' }).getByRole('radio')).toHaveCount(6)
  await expect(choice(page, 'Yellow')).toBeChecked()
  for (const { name, color } of COLORS.toReversed()) {
    await choice(page, name).click()
    await expect(choice(page, name)).toBeChecked()
    expect((await lookOf(page, 'Acme')).color).toBe(color)
  }
  await choice(page, 'White').click()
  await reload(page)
  expect((await lookOf(page, 'Acme')).color).toBe('rgb(255, 255, 255)')
})

const SIZES = [
  { name: 'Small', size: 140 },
  { name: 'Medium', size: 170 },
  { name: 'Large', size: 230 },
]

test('the person picks one of three sizes, and the Note keeps it. A new Note is medium', async ({ page }) => {
  await openWall(page, 'Acme')
  await note(page, 'Acme').click()
  await expect(controls(page).getByRole('group', { name: 'Size' }).getByRole('radio')).toHaveCount(3)
  await expect(choice(page, 'Medium')).toBeChecked()
  for (const { name, size } of SIZES) {
    await choice(page, name).click()
    await expect(choice(page, name)).toBeChecked()
    expect(await lookOf(page, 'Acme')).toMatchObject({ width: size, height: size })
  }
  await reload(page)
  expect(await lookOf(page, 'Acme')).toMatchObject({ width: 230, height: 230 })
})

/** The places of all Notes in Wall units, with the corners that their tilt turns outward. */
const boxes = (page: Page) =>
  notes(page).evaluateAll((all) =>
    all.map((element) => {
      const wall = element.closest('.wall')!.getBoundingClientRect()
      const { left, right, top, bottom } = element.getBoundingClientRect()
      const name = element.ariaLabel!
      return { name, left: left - wall.left, right: right - wall.left, top: top - wall.top, bottom: bottom - wall.top }
    }),
  )

/** The Notes that overlap one of the named Notes. */
async function overlapsWith(page: Page, ...names: string[]) {
  const all = await boxes(page)
  return names.flatMap((name) => {
    const one = all.find((box) => box.name === name)!
    return all.filter(
      (other) =>
        other !== one &&
        other.left < one.right && one.left < other.right && other.top < one.bottom && one.top < other.bottom,
    )
  })
}

test('a bigger Note stays inside the Wall, and the Wall grows with it', async ({ page }) => {
  await openWall(page, 'Acme')
  const from = (await note(page, 'Acme').boundingBox())!
  await page.mouse.move(from.x + 90, from.y + 90)
  await page.mouse.down()
  await page.mouse.move(1279, 1, { steps: 5 })
  await page.mouse.up()
  await note(page, 'Acme').click()
  await choice(page, 'Large').click()
  const [acme] = await boxes(page)
  expect(acme!.right).toBeGreaterThan(1198)
  expect(acme!.right).toBeLessThanOrEqual(1200.01)
  expect(acme!.top).toBeGreaterThanOrEqual(-0.01)
  expect(acme!.top).toBeLessThan(20)
  const wall = (await page.locator('.wall').boundingBox())!
  expect(wall.height).toBeGreaterThan(acme!.bottom)
  await reload(page)
  expect(await boxes(page)).toEqual([acme])
})

test('a new Note never overlaps a Note of another size, and other Notes never move', async ({ page }) => {
  await openWall(page, 'Acme', 'Borealis')
  for (const [who, size] of [['Acme', 'Small'], ['Borealis', 'Large']] as const) {
    await note(page, who).click()
    await choice(page, size).click()
    await page.keyboard.press('Escape')
  }
  const before = await boxes(page)
  const added = Array.from({ length: 10 }, (_, index) => `Company ${index}`)
  for (const who of added) await addRejection(page, who)
  await expect(notes(page)).toHaveCount(12)
  expect(await overlapsWith(page, ...added)).toEqual([])
  expect((await boxes(page)).slice(0, 2)).toEqual(before)
})

test('a new Note leaves the whole place of a deleted large Note free, and Undo brings back its look', async ({ page }) => {
  await openWall(page, 'Acme')
  await note(page, 'Acme').click()
  await choice(page, 'Large').click()
  await choice(page, 'White').click()
  const before = { ...(await lookOf(page, 'Acme')), box: (await boxes(page))[0] }
  await controls(page).getByRole('button', { name: 'Delete' }).click()
  const added = Array.from({ length: 7 }, (_, index) => `Company ${index}`)
  for (const who of added) await addRejection(page, who)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(notes(page)).toHaveCount(8)
  expect(await overlapsWith(page, 'Acme')).toEqual([])
  const after = async () => ({
    ...(await lookOf(page, 'Acme')),
    box: (await boxes(page)).find(({ name }) => name === 'Acme'),
  })
  expect(await after()).toEqual(before)
  await reload(page)
  expect(await after()).toEqual(before)
})

test('a pick keeps the controls open and the text that is not saved, also in Safari with the keyboard', async ({ page }) => {
  await openWall(page, 'Acme')
  await note(page, 'Acme').click()
  const who = controls(page).getByLabel('Who said no?')
  await who.fill('Zenith')
  await choice(page, 'Large').click()
  await choice(page, 'Blue').click()
  await expect(who).toHaveValue('Zenith')
  // The arrow keys pick too, as in every group of radio buttons.
  await page.keyboard.press('ArrowRight')
  await expect(choice(page, 'Orange')).toBeChecked()

  // Escape drops only the text, because a pick is already saved.
  await page.keyboard.press('Escape')
  await expect(controls(page)).toHaveCount(0)
  await expect(note(page, 'Acme')).toBeFocused()
  await reload(page)
  expect(await lookOf(page, 'Acme')).toEqual({ color: 'rgb(255, 183, 101)', width: 230, height: 230 })
})

test('picks and other changes in two tabs lose nothing', async ({
  page,
  context,
}) => {
  await openWall(page, 'Acme', 'Borealis')
  const otherTab = await context.newPage()
  await otherTab.goto('/')
  await note(page, 'Acme').click()
  await controls(page).getByLabel('Detail (optional)').fill('Never replied')
  await note(otherTab, 'Acme').click()
  await controls(otherTab).getByLabel('Who said no?').fill('Zenith')

  await choice(page, 'White').click()
  await choice(otherTab, 'Large').click()
  await expect(choice(page, 'Large')).toBeChecked()
  await expect(choice(otherTab, 'White')).toBeChecked()
  await controls(page).getByRole('button', { name: 'Save' }).click()
  await controls(otherTab).getByRole('button', { name: 'Save' }).click()
  for (const tab of [page, otherTab]) {
    await expect(note(tab, 'Zenith')).toContainText('Never replied')
    expect(await lookOf(tab, 'Zenith')).toEqual({ color: 'rgb(255, 255, 255)', width: 230, height: 230 })
  }
})

/** The contrast of two CSS colors, as WCAG 2 defines it: from 1 to 21. */
function contrast(a: string, b: string) {
  const luminance = (color: string) => {
    // A color with an alpha has another format, and then this fails.
    const channels = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(color)!.slice(1).map((channel) => Number(channel) / 255)
    const [red, green, blue] = channels.map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
    return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!
  }
  const [dark, light] = [luminance(a), luminance(b)].sort((one, other) => one - other)
  return (light! + 0.05) / (dark! + 0.05)
}

test('the name, the Detail, and the date have enough contrast on every color', async ({ page }) => {
  expect(contrast('rgb(0, 0, 0)', 'rgb(255, 255, 255)')).toBe(21)
  await page.goto('/')
  await page.getByLabel('Detail (optional)').fill('Never replied')
  await addRejection(page, 'Acme')
  await note(page, 'Acme').click()
  for (const { name } of COLORS) {
    await choice(page, name).click()
    const { background, texts } = await note(page, 'Acme').evaluate((element) => ({
      background: getComputedStyle(element).backgroundColor,
      texts: [...element.children].map((child) => {
        const { color, opacity } = getComputedStyle(child)
        return { color, opacity }
      }),
    }))
    expect(texts).toHaveLength(3)
    for (const { color, opacity } of texts) {
      expect(opacity).toBe('1')
      expect(contrast(color, background), name).toBeGreaterThanOrEqual(4.5)
    }
  }
})

const LONGEST = [
  { text: 'wide letters', who: 'W'.repeat(60), detail: 'W'.repeat(90) },
  { text: 'words', who: 'International '.repeat(5).slice(0, 60), detail: 'Interviews and more '.repeat(5).slice(0, 90) },
  { text: 'Chinese characters', who: '拒'.repeat(60), detail: '绝'.repeat(90) },
]

for (const { text, who, detail } of LONGEST) {
  test(`the longest name and Detail fit in every size: ${text}`, async ({ page }) => {
    await page.goto('/')
    await page.getByLabel('Detail (optional)').fill(detail)
    await addRejection(page, who)
    await page.evaluate(() => document.fonts.ready)
    await notes(page).click()
    for (const { name, size } of SIZES) {
      await choice(page, name).click()
      await expect(async () => {
        const lines = await notes(page).evaluate((element: HTMLElement) =>
          ([...element.children] as HTMLElement[]).map((line) => ({
            left: line.offsetLeft,
            right: line.offsetLeft + line.scrollWidth,
            top: line.offsetTop,
            bottom: line.offsetTop + line.offsetHeight,
            fontSize: parseFloat(getComputedStyle(line).fontSize),
          })),
        )
        expect(lines).toHaveLength(3)
        let end = 0
        for (const { left, right, top, bottom, fontSize } of lines) {
          // The browser rounds each of these numbers to a whole unit.
          expect(top).toBeGreaterThanOrEqual(end - 1)
          expect(left).toBeGreaterThanOrEqual(0)
          expect(right).toBeLessThanOrEqual(size)
          expect(fontSize).toBeGreaterThan(5)
          end = bottom
        }
        expect(end).toBeLessThanOrEqual(size)
      }).toPass({ timeout: 3000 })
    }
  })
}

test('the picture shows a hidden Note in its color and size, with the same shapes on every size', async ({ page }) => {
  await openWall(page, 'Acme')
  const shapes: { width: number; height: number; place: string }[][] = []
  for (const { name, size } of SIZES) {
    await note(page, 'Acme').press('Enter')
    await choice(page, name).click()
    await choice(page, 'White').click()
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Share' }).click()
    const dialog = page.getByRole('dialog')
    const toggle = dialog.getByRole('button', { name: 'Hide Acme' })
    const outline = () => toggle.evaluate((element: HTMLElement) => [element.offsetWidth, element.offsetHeight])
    expect(await outline()).toEqual([size, size])
    await toggle.click()
    shapes.push(
      await dialog.locator('.hidden-text i').evaluateAll((all) =>
        (all as HTMLElement[]).map(({ offsetWidth, offsetHeight, offsetLeft, offsetTop }) => ({
          width: offsetWidth,
          height: offsetHeight,
          place: `${offsetLeft} ${offsetTop}`,
        })),
      ),
    )
    const picture = await decode(page, (await downloadFromPreview(page)).png)
    // The Note hangs at (224, 30) on the Wall, and the Wall is at (20, 120) in the picture, at twice the size.
    const at = (x: number, y: number) => ({ x: (244 + x) * 2, y: (150 + y) * 2, width: 16, height: 16 })
    // Near the middle of the right edge, inside and outside.
    expect(shareOfColor(picture, at(size - 14, size / 2), '#ffffff')).toBe(1)
    expect(shareOfColor(picture, at(size + 5, size / 2), '#ffffff')).toBe(0)
    // The shapes and the date are on it.
    expect(averageColor(picture, { ...at(20, 25), width: 160 })[0]).toBeLessThan(200)
    expect(shareOfColor(picture, { ...at(10, size - 40), width: 160, height: 60 }, '#2b2119')).toBeGreaterThan(0.02)
  }
  expect(shapes[0]).toHaveLength(3)
  expect(shapes[1]).toEqual(shapes[0])
  expect(shapes[2]).toEqual(shapes[0])
})

test('the preview says that a large Note is in the area of the picture if only its last part is', async ({ page }) => {
  await openWall(page, 'Acme')
  for (const [size, isInside] of [['Large', true], ['Medium', false]] as const) {
    await note(page, 'Acme').press('Enter')
    await choice(page, size).click()
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Share' }).click()
    await page.getByRole('radio', { name: 'Square' }).check()
    // The area is 600 units wide and starts at 300 units. Then 6 steps of 20 units to the right.
    await page.getByRole('slider', { name: 'Size of the area' }).fill('600')
    const area = page.getByRole('application', { name: 'Area of the picture' })
    await area.focus()
    for (let step = 0; step < 6; step++) await page.keyboard.press('ArrowRight')
    const toggle = page.getByRole('button', { name: 'Hide Acme' })
    // The Note starts at 224 units. It ends at 454 if it is large, and at 394 if it is medium.
    if (isInside) await expect(toggle).not.toHaveAccessibleDescription(/Outside/)
    else await expect(toggle).toHaveAccessibleDescription(/Outside/)
    await page.getByRole('button', { name: 'Close' }).click()
  }
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

  for (const height of [844, 390]) {
    test(`the controls stay fully on the screen after each pick, with a size for a finger: ${height} high`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height })
      await page.goto('/')
      for (let index = 1; index <= 17; index++) await submitRejection(page, `Company ${index}`)
      await waitUntilSaved(page)
      // At the top and right edge, in the middle, and in the last row.
      for (const index of [5, 8, 17]) {
        await note(page, `Company ${index}`).tap()
        for (const name of ['Large', 'White', 'Small', 'Yellow']) {
          await choice(page, name).tap()
          await expect(choice(page, name)).toBeChecked()
          await expect(controls(page)).toBeInViewport({ ratio: 1 })
          const box = (await controls(page).boundingBox())!
          const noteBox = (await note(page, `Company ${index}`).boundingBox())!
          const isAside = box.x >= noteBox.x + noteBox.width || box.x + box.width <= noteBox.x
          expect(isAside || box.y >= noteBox.y + noteBox.height || box.y + box.height <= noteBox.y).toBe(true)
        }
        for (const radio of await controls(page).getByRole('radio').all()) {
          const box = (await radio.boundingBox())!
          expect(box.height).toBeGreaterThanOrEqual(44)
          expect(box.width).toBeGreaterThanOrEqual(32)
        }
        await page.keyboard.press('Escape')
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
    })
  }
})
