import { expect, test, type Page } from '@playwright/test'
import { backgroundColors, contrast, lowestContrast } from './contrast'
import { averageColor, decode, downloadFromPreview, shareOfColor, type Area, type Picture } from './picture'
import { addRejection, reload, submitRejection, waitUntilSaved } from './saving'

const DEFAULT_TITLE = 'My wall of rejections'

const customize = (page: Page) => page.getByRole('button', { name: 'Customize' })
const panel = (page: Page) => page.getByRole('group', { name: 'Customize' })
const titleField = (page: Page) => panel(page).getByLabel('Title')
const title = (page: Page) => page.getByRole('main').getByRole('heading', { level: 1 })

test('the person changes the title, and it shows at once and after a reload', async ({ page }) => {
  await page.goto('/')
  await expect(title(page)).toHaveText(DEFAULT_TITLE)
  await expect(customize(page)).toHaveAttribute('aria-expanded', 'false')
  await expect(panel(page)).toHaveCount(0)
  await customize(page).click()
  await expect(titleField(page)).toHaveValue(DEFAULT_TITLE)
  await titleField(page).fill('')
  // Key by key, because a space at the end must not disappear before the next word.
  await titleField(page).pressSequentially('Forty times no')
  await expect(titleField(page)).toHaveValue('Forty times no')
  await expect(title(page)).toHaveText('Forty times no')
  await reload(page)
  await expect(title(page)).toHaveText('Forty times no')
  await expect(panel(page)).toHaveCount(0)
})

for (const empty of ['', '   ']) {
  test(`an empty title goes back to the first one: "${empty}"`, async ({ page }) => {
    await page.goto('/')
    await customize(page).click()
    await titleField(page).fill('Forty times no')
    await expect(title(page)).toHaveText('Forty times no')
    await titleField(page).fill(empty)
    await expect(title(page)).toHaveText(DEFAULT_TITLE)
    // The person can type the next title. The field shows the title again when the person leaves it.
    await expect(titleField(page)).toHaveValue(empty)
    await titleField(page).blur()
    await expect(titleField(page)).toHaveValue(DEFAULT_TITLE)
    await reload(page)
    await expect(title(page)).toHaveText(DEFAULT_TITLE)
  })
}

test('the title has at most 60 characters', async ({ page }) => {
  await page.goto('/')
  await customize(page).click()
  await titleField(page).fill('')
  await titleField(page).pressSequentially('x'.repeat(61))
  await expect(title(page)).toHaveText('x'.repeat(60))
})

test('a title that looks like HTML shows as plain text, also in the preview', async ({ page }) => {
  await page.goto('/')
  await customize(page).click()
  const text = '<img src=x onerror=alert(1)> &amp; <b>no</b>'
  await titleField(page).fill(text)
  await expect(title(page)).toHaveText(text)
  await expect(page.getByRole('main').locator('img, b')).toHaveCount(0)
  await page.getByRole('button', { name: 'Share' }).click()
  await expect(page.getByRole('dialog').locator('h1')).toHaveText(text)
})

const BACKGROUNDS = ['Cork', 'Painted brick', 'Chalkboard', 'Paper']
const background = (page: Page, name: string) => panel(page).getByRole('radio', { name, exact: true })
const backgroundOf = (page: Page, selector: string) =>
  page.locator(selector).evaluate((element) => {
    const { backgroundColor, backgroundImage } = getComputedStyle(element)
    return `${backgroundColor} ${backgroundImage}`
  })

test('the person picks one of four backgrounds, which shows at once, in the preview, and after a reload', async ({ page }) => {
  await page.goto('/')
  await customize(page).click()
  await expect(panel(page).getByRole('radio')).toHaveCount(4)
  await expect(background(page, 'Cork')).toBeChecked()
  const seen = new Set([await backgroundOf(page, 'body')])
  for (const name of BACKGROUNDS.slice(1)) {
    await background(page, name).click()
    await expect(background(page, name)).toBeChecked()
    seen.add(await backgroundOf(page, 'body'))
  }
  expect(seen.size).toBe(4)
  const paper = await backgroundOf(page, 'body')
  await page.getByRole('button', { name: 'Share' }).click()
  expect(await backgroundOf(page, '.stage')).toBe(paper)
  expect(await backgroundOf(page, '.snapshot')).toBe(paper)
  await page.getByRole('button', { name: 'Close' }).click()
  await reload(page)
  await customize(page).click()
  await expect(background(page, 'Paper')).toBeChecked()
  expect(await backgroundOf(page, 'body')).toBe(paper)
})

const styleOf = (page: Page, selector: string, property: 'color' | 'outlineColor' | 'backgroundColor') =>
  page.locator(selector).evaluate((element, property) => getComputedStyle(element)[property], property)

/** The color of the outline of the element that has the focus. */
async function focusColor(page: Page) {
  expect(await page.locator(':focus').evaluate((element) => getComputedStyle(element).outlineStyle)).toBe('solid')
  return styleOf(page, ':focus', 'outlineColor')
}

test.describe('on a site with an address', () => {
  test.use({ baseURL: 'http://localhost:4320', viewport: { width: 1000, height: 720 } })

  for (const name of BACKGROUNDS) {
    test(`all text and all outlines are easy to see on every color of the background: ${name}`, async ({ page }) => {
      await page.goto('/')
      await addRejection(page, 'Acme')
      await customize(page).click()
      // With the keyboard, because the browser shows no outline after a click.
      await background(page, name).press('Space')
      expect(contrast(await focusColor(page), 'rgb(255, 255, 255)')).toBeGreaterThanOrEqual(3)
      await customize(page).focus()
      const colors = await backgroundColors(page.locator('body'))
      // Not only one color, so the tile did load.
      expect(colors.length).toBeGreaterThan(2)
      const outlines = { 'focus on a button': await focusColor(page) } as Record<string, string>
      for (const button of ['.customize-button', '.share-button', '.view-switch']) {
        const color = await styleOf(page, button, 'backgroundColor')
        outlines[button] = color
        expect(contrast(await styleOf(page, button, 'color'), color), button).toBeGreaterThanOrEqual(4.5)
      }

      const note = page.getByRole('article', { name: 'Acme' })
      await note.press('Enter')
      outlines['focus on a Note'] = await focusColor(page)
      await page.keyboard.press('Tab')
      expect(contrast(await focusColor(page), 'rgb(255, 255, 255)')).toBeGreaterThanOrEqual(3)
      outlines['selected Note'] = await styleOf(page, '.note.selected', 'outlineColor')
      await page.getByRole('button', { name: 'Read' }).click()
      outlines['"Read" area'] = await styleOf(page, '.wall-area', 'outlineColor')
      for (const [part, color] of Object.entries(outlines)) {
        expect.soft(lowestContrast(color, colors), part).toBeGreaterThanOrEqual(3)
      }

      for (const text of ['main > h1', '.count']) {
        expect.soft(lowestContrast(await styleOf(page, text, 'color'), colors), text).toBeGreaterThanOrEqual(4.5)
      }
      await page.getByRole('button', { name: 'Share' }).click()
      for (const shape of ['Whole Wall', 'Square', 'Portrait']) {
        await page.getByRole('radio', { name: shape }).check()
        const colors = await backgroundColors(page.locator('dialog .snapshot'))
        for (const text of ['h1', '.count', '.site-address']) {
          const color = await styleOf(page, `dialog .snapshot ${text}`, 'color')
          expect.soft(lowestContrast(color, colors), `${text}, ${shape}`).toBeGreaterThanOrEqual(4.5)
        }
      }
    })
  }
})

const LONGEST = [
  { text: 'wide letters', title: 'W'.repeat(60) },
  { text: 'words', title: 'International '.repeat(5).slice(0, 60) },
  { text: 'Chinese characters', title: '拒'.repeat(60) },
]

/** Fails if a part of the title is cut, or lies on one of the other elements or outside the window. */
async function expectWholeTitle(page: Page) {
  const { lines, box, overlaps, isCut } = await title(page).evaluate((element) => {
    const range = document.createRange()
    range.selectNodeContents(element)
    const lines = [...range.getClientRects()]
    const others = [...document.querySelectorAll('.wall-actions button, .count, .entry, .wall')]
    return {
      box: element.getBoundingClientRect(),
      lines,
      isCut: element.scrollWidth > element.clientWidth || lines.some(({ left, right }) => left < 0 || right > innerWidth),
      overlaps: others
        .filter((other) => {
          const b = other.getBoundingClientRect()
          return lines.some((a) => a.left < b.right && b.left < a.right && a.top + 4 < b.bottom && b.top < a.bottom - 4)
        })
        .map((other) => other.className),
    }
  })
  expect(lines.length).toBeGreaterThan(1)
  expect(box.height).toBeGreaterThan(44)
  expect(isCut).toBe(false)
  expect(overlaps).toEqual([])
}

for (const { text, title: longest } of LONGEST) {
  for (const width of [1280, 700, 390, 360]) {
    test(`a title of 60 characters fits on the page: ${text}, ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 })
      await page.goto('/')
      await customize(page).click()
      await titleField(page).fill(longest)
      await expect(title(page)).toHaveText(longest.trim())
      await page.evaluate(() => document.fonts.ready)
      await expectWholeTitle(page)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
        await page.evaluate(() => document.documentElement.clientWidth),
      )
    })
  }

  test(`a title of 60 characters fits in every shape of the picture: ${text}`, async ({ page }) => {
    await page.goto('/')
    await customize(page).click()
    await titleField(page).fill(longest)
    await expect(title(page)).toHaveText(longest.trim())
    const sizes: number[] = []
    for (const shape of ['Whole Wall', 'Square', 'Portrait']) {
      await page.getByRole('button', { name: 'Share' }).click()
      await page.getByRole('radio', { name: shape }).check()
      const places = await page.locator('dialog .snapshot').evaluate((sheet) => {
        const heading = sheet.querySelector('h1')!
        const { left, right, top } = sheet.getBoundingClientRect()
        const range = document.createRange()
        range.selectNodeContents(heading)
        const lines = [...range.getClientRects()]
        const scale = (right - left) / (sheet as HTMLElement).offsetWidth
        return {
          fontSize: parseFloat(getComputedStyle(heading).fontSize),
          left: Math.min(...lines.map((line) => line.left - left)) / scale,
          right: Math.min(...lines.map((line) => right - line.right)) / scale,
          top: Math.min(...lines.map((line) => line.top - top)) / scale,
          above: (sheet.querySelector('.count')!.getBoundingClientRect().top - Math.max(...lines.map((line) => line.bottom))) / scale,
          wall: (sheet.querySelector('.wall')!.getBoundingClientRect().top - sheet.querySelector('.count')!.getBoundingClientRect().bottom) / scale,
        }
      })
      // The box of a line can be a little higher than its letters.
      for (const space of [places.left, places.right, places.top]) expect(space, shape).toBeGreaterThanOrEqual(0)
      expect(places.above, shape).toBeGreaterThan(-6)
      expect(places.wall, shape).toBeGreaterThanOrEqual(0)
      sizes.push(places.fontSize)
      await page.getByRole('button', { name: 'Close' }).click()
    }
    expect(Math.min(...sizes)).toBeGreaterThan(14)
  })
}

/** The main color of each tile, a second color of it, and the color of the title on it. */
const LOOKS = [
  { name: 'Painted brick', base: '#91b4b5', detail: '#76999c', text: '#1a110a' },
  { name: 'Chalkboard', base: '#2c443d', detail: '#58736a', text: '#f6f3ea' },
  { name: 'Paper', base: '#efe7d3', detail: '#a9c1d2', text: '#1a110a' },
]

for (const { name, base, detail, text } of LOOKS) {
  test(`every shape of the picture shows the title and the background, and no controls: ${name}`, async ({ page }) => {
    await page.goto('/')
    await addRejection(page, 'Acme')
    await customize(page).click()
    await titleField(page).fill('WWWW')
    await background(page, name).click()
    for (const shape of ['Whole Wall', 'Square', 'Portrait']) {
      await page.getByRole('button', { name: 'Share' }).click()
      await page.getByRole('radio', { name: shape }).check()
      const picture = await decode(page, (await downloadFromPreview(page)).png)
      const isWhole = shape === 'Whole Wall'
      const heading = { x: picture.width / 2 - 200, y: isWhole ? 56 : 21, width: 400, height: isWhole ? 88 : 66 }
      expect(shareOfColor(picture, heading, text), shape).toBeGreaterThan(0.05)
      // The corners beside the title have only the background. On the page, the buttons are there.
      for (const x of [0, picture.width - 300]) {
        const corner = { x, y: 0, width: 300, height: 140 }
        expect(shareOfColor(picture, corner, base), shape).toBeGreaterThan(0.25)
        expect(shareOfColor(picture, corner, detail), shape).toBeGreaterThan(0.0002)
        for (const color of ['#2b2119', '#ffffff']) expect(shareOfColor(picture, corner, color), shape).toBe(0)
      }
    }
  })
}

/** The average difference between each column of pixels and the next one. */
function columnSteps(picture: Picture, area: Area) {
  return Array.from({ length: area.width - 1 }, (_, index) => {
    let sum = 0
    for (let y = area.y; y < area.y + area.height; y++) {
      const start = (y * picture.width + area.x + index) * 4
      for (const channel of [0, 1, 2]) sum += Math.abs(picture.pixels[start + channel]! - picture.pixels[start + 4 + channel]!)
    }
    return sum / area.height
  })
}

/** The same for rows: turns the area by 90 degrees. */
function rowSteps(picture: Picture, area: Area) {
  const pixels = Buffer.alloc(area.width * area.height * 4)
  for (let y = 0; y < area.height; y++) {
    for (let x = 0; x < area.width; x++) {
      const from = ((area.y + y) * picture.width + area.x + x) * 4
      picture.pixels.copy(pixels, (x * area.height + y) * 4, from, from + 4)
    }
  }
  const turned = { width: area.height, height: area.width, pixels }
  return columnSteps(turned, { x: 0, y: 0, width: area.height, height: area.width })
}

test('the joints of the bricks and the lines of the paper have equal distances, also from tile to tile', async ({ page }) => {
  await page.goto('/')
  for (let index = 0; index < 13; index++) await addRejection(page, `Company ${index}`)
  await customize(page).click()
  for (const { name, color, distance, line } of [
    // Through the middle of the second row of bricks, over two tiles, at twice the size.
    { name: 'Painted brick', color: '#76999c', distance: 128, line: { x: 0, y: 72, width: 800, height: 1 } },
    { name: 'Paper', color: '#a9c1d2', distance: 64, line: { x: 10, y: 0, width: 1, height: 1100 } },
  ]) {
    await background(page, name).click()
    await page.getByRole('button', { name: 'Share' }).click()
    const picture = await decode(page, (await downloadFromPreview(page)).png)
    const starts: number[] = []
    let wasOn = false
    for (let index = 0; index < line.width * line.height; index++) {
      const at = line.width > 1 ? { x: line.x + index, y: line.y } : { x: line.x, y: line.y + index }
      const isOn = shareOfColor(picture, { ...at, width: 1, height: 1 }, color) === 1
      if (isOn && !wasOn) starts.push(index)
      wasOn = isOn
    }
    expect(starts.length, name).toBeGreaterThan(5)
    for (const [index, start] of starts.slice(1).entries()) expect(start - starts[index]!, name).toBe(distance)
  }
})

for (const { name, width, height } of [
  { name: 'Painted brick', width: 192, height: 96 },
  { name: 'Chalkboard', width: 320, height: 260 },
  { name: 'Paper', width: 160, height: 128 },
]) {
  test(`the tiles of the background show no seams: ${name}`, async ({ page }) => {
    await page.goto('/')
    // The Wall gets three rows of Notes, so that the empty margin on the left is high enough.
    for (let index = 0; index < 13; index++) await addRejection(page, `Company ${index}`)
    await customize(page).click()
    await background(page, name).click()
    await page.getByRole('button', { name: 'Share' }).click()
    const picture = await decode(page, (await downloadFromPreview(page)).png)
    // At twice the size. Two tiles wide above the first Note, and as high as the picture at the left edge.
    for (const { steps, period } of [
      { steps: columnSteps(picture, { x: 0, y: 0, width: 800, height: 280 }), period: width * 2 },
      { steps: rowSteps(picture, { x: 0, y: 0, width: 60, height: picture.height }), period: height * 2 },
    ]) {
      const isSeam = (index: number) => (index + 1) % period === 0
      const seams = steps.filter((_, index) => isSeam(index))
      const inside = steps.filter((_, index) => !isSeam(index))
      expect(seams.length).toBeGreaterThan(0)
      expect(Math.max(...seams)).toBeLessThanOrEqual(Math.max(...inside) / 2)
    }
  })
}

test('the picture shows the Wall at the moment of sharing, also if another tab changes it', async ({ page, context }) => {
  await page.goto('/')
  await customize(page).click()
  await titleField(page).fill('Before')
  await background(page, 'Paper').click()
  await waitUntilSaved(page)
  await page.getByRole('button', { name: 'Share' }).click()
  const otherTab = await context.newPage()
  await otherTab.goto('/')
  await customize(otherTab).click()
  await titleField(otherTab).fill('After')
  await background(otherTab, 'Chalkboard').click()
  await expect(page.locator('main > h1')).toHaveText('After')
  await expect(page.locator('body')).toHaveAttribute('data-background', 'chalkboard')
  await expect(page.locator('dialog h1')).toHaveText('Before')
  const picture = await decode(page, (await downloadFromPreview(page)).png)
  expect(averageColor(picture, { x: 0, y: 0, width: 300, height: 100 })[0]).toBeGreaterThan(200)
})

test('a new title in one tab and a new background in another tab both stay', async ({ page, context }) => {
  await page.goto('/')
  const otherTab = await context.newPage()
  await otherTab.goto('/')
  await customize(page).click()
  await customize(otherTab).click()
  // At the same time, so that neither tab knows about the other change yet.
  await Promise.all([titleField(page).fill('Forty times no'), background(otherTab, 'Chalkboard').click()])
  for (const tab of [page, otherTab]) {
    await expect(title(tab)).toHaveText('Forty times no')
    await expect(background(tab, 'Chalkboard')).toBeChecked()
  }
  await waitUntilSaved(otherTab)
  await reload(page)
  await expect(title(page)).toHaveText('Forty times no')
  await expect(page.locator('body')).toHaveAttribute('data-background', 'chalkboard')
})

test('the panel works with only a keyboard, and the focus goes in and comes back', async ({ page, browserName }) => {
  // Safari moves to buttons and radio buttons with Option and Tab.
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab'
  await page.goto('/')
  await addRejection(page, 'Acme')
  await page.keyboard.press('Escape')
  await customize(page).press('Enter')
  await expect(panel(page)).toBeFocused()
  await page.keyboard.press(tab)
  await expect(panel(page).getByRole('tab', { name: 'Wall' })).toBeFocused()
  for (const [key, name] of [['ArrowRight', 'Handwriting'], ['ArrowRight', 'Stickers'], ['ArrowRight', 'Wall']] as const) {
    await page.keyboard.press(key)
    await expect(panel(page).getByRole('tab', { name })).toBeFocused()
    await expect(panel(page).getByRole('tabpanel')).toHaveAccessibleName(name)
  }
  await page.keyboard.press(tab)
  await expect(titleField(page)).toBeFocused()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('Never again')
  await expect(title(page)).toHaveText('Never again')
  await page.keyboard.press(tab)
  await expect(background(page, 'Cork')).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(background(page, 'Painted brick')).toBeChecked()
  await page.keyboard.press(tab)
  await expect(panel(page).getByRole('button', { name: 'Done' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(panel(page)).toHaveCount(0)
  await expect(customize(page)).toBeFocused()

  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect(panel(page)).toHaveCount(0)
  await expect(customize(page)).toBeFocused()
  await expect(title(page)).toHaveText('Never again')
})

test('Escape in the panel keeps the controls of a Note and the text in them', async ({ page }) => {
  await page.goto('/')
  await addRejection(page, 'Acme')
  await customize(page).click()
  await page.getByRole('article').press('Enter')
  const controls = page.getByRole('group', { name: 'Change Acme' })
  await controls.getByLabel('Who said no?').fill('Zenith')
  await titleField(page).focus()
  await page.keyboard.press('Escape')
  await expect(panel(page)).toHaveCount(0)
  await expect(controls.getByLabel('Who said no?')).toHaveValue('Zenith')
})

for (const viewport of [
  { width: 1280, height: 720 },
  { width: 390, height: 844 },
  { width: 360, height: 640 },
  { width: 844, height: 390 },
]) {
  test.describe(`in a window of ${viewport.width} × ${viewport.height}`, () => {
    test.use({ viewport })

    test('the panel leaves most of the window to the title and the Wall, also after a scroll', async ({ page }) => {
      // Without this, the smooth scroll to the last Note can still run when the test scrolls to the top.
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto('/')
      for (let index = 0; index < 20; index++) await addRejection(page, `Company ${index}`)
      await page.evaluate(() => scrollTo(0, 0))
      await customize(page).click()
      await expect(title(page)).toBeInViewport({ ratio: 1 })
      for (const label of await panel(page).locator('fieldset label').all()) {
        // The whole name of each background is readable, and a finger can tap it.
        expect(await label.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0)
        expect(await label.evaluate((element) => [element.clientHeight, element.scrollHeight])).toEqual([44, 44])
      }
      for (const top of [0, 10_000]) {
        await page.evaluate((top) => scrollTo(0, top), top)
        await expect(panel(page)).toBeInViewport({ ratio: 0.99 })
        const box = (await panel(page).boundingBox())!
        expect(box.height).toBeLessThanOrEqual(viewport.height * 0.45 + 1)
        expect(box.width).toBeLessThanOrEqual(viewport.width)
      }
      await expect(page.getByRole('region', { name: 'Wall' })).toBeInViewport()
    })

    test('the panel, the controls of a Note, and "Undo" all stay usable together', async ({ page }) => {
      await page.goto('/')
      for (const who of ['Acme', 'Borealis']) await addRejection(page, who)
      await customize(page).click()
      // A normal click fails if another element covers the button.
      await page.getByRole('article', { name: 'Acme' }).click()
      await page.getByRole('radio', { name: 'Blue' }).click()
      await page.getByRole('group', { name: 'Change Acme' }).getByRole('button', { name: 'Delete' }).click()
      await expect(page.getByRole('button', { name: 'Undo' })).toBeFocused()
      await background(page, 'Chalkboard').click()
      await titleField(page).fill('Never again')
      await page.getByRole('button', { name: 'Undo' }).click()
      await expect(page.getByRole('article')).toHaveCount(2)
      await page.getByRole('article', { name: 'Borealis' }).click()
      await page.getByRole('group', { name: 'Change Borealis' }).getByRole('button', { name: 'Save' }).click()
      await panel(page).getByRole('button', { name: 'Done' }).click()
      await expect(panel(page)).toHaveCount(0)
      await expect(title(page)).toHaveText('Never again')
    })
  })
}

test('a short title has the same size in every shape of the picture as on the page', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Share' }).click()
  for (const shape of ['Whole Wall', 'Square', 'Portrait']) {
    await page.getByRole('radio', { name: shape }).check()
    await expect(page.locator('dialog h1')).toHaveCSS('font-size', '44px')
  }
})

for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 844 }]) {
  test(`a Note that gets the focus is not behind the panel: ${viewport.width}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize(viewport)
    await page.goto('/')
    for (let index = 0; index < 60; index++) await submitRejection(page, `Company ${index}`)
    await expect(page.getByRole('article')).toHaveCount(60)
    await customize(page).click()
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
    // From the last Note back to the first one, as with Shift and Tab.
    for (let index = 59; index >= 0; index--) {
      const note = page.getByRole('article').nth(index)
      await note.focus()
      const [box, cover] = [(await note.boundingBox())!, (await panel(page).boundingBox())!]
      expect(box.y).toBeGreaterThanOrEqual(cover.y + cover.height - 1)
    }
  })
}
