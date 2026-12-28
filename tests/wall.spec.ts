import { expect, test, type Page } from '@playwright/test'
import { addRejection, reload, submitRejection } from './saving'

const who = (page: Page) => page.getByLabel('Who said no?')
const detail = (page: Page) => page.getByLabel('Detail (optional)')
const date = (page: Page) => page.getByLabel('Date')
const notes = (page: Page) => page.getByRole('article')
const exampleNote = (page: Page) => page.getByRole('article', { name: 'Example Note' })

test('a Rejection becomes a Note and is still there after a reload', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'My wall of rejections' })).toBeVisible()
  await expect(page.getByText('0 rejections')).toBeVisible()

  await who(page).fill('Acme')
  await detail(page).fill('Never replied')
  await date(page).fill('2026-03-04')
  await date(page).press('Enter')

  for (const isReloaded of [false, true]) {
    if (isReloaded) await reload(page)
    await expect(notes(page)).toHaveCount(1)
    await expect(notes(page)).toContainText('Acme')
    await expect(notes(page)).toContainText('Never replied')
    await expect(notes(page)).toContainText('Mar 4, 2026')
    await expect(page.getByText('1 rejection', { exact: true })).toBeVisible()
  }
})

test('the entry form limits the length of the text', async ({ page }) => {
  await page.goto('/')
  await who(page).pressSequentially('w'.repeat(61))
  await expect(who(page)).toHaveValue('w'.repeat(60))
  await detail(page).pressSequentially('d'.repeat(91))
  await expect(detail(page)).toHaveValue('d'.repeat(90))
})

for (const { timezoneId, day } of [
  { timezoneId: 'Pacific/Auckland', day: '2026-06-16' },
  { timezoneId: 'America/Los_Angeles', day: '2026-06-15' },
]) {
  test.describe(timezoneId, () => {
    test.use({ timezoneId })

    test('the date starts as today in local time', async ({ page }) => {
      await page.clock.setFixedTime('2026-06-15T18:00:00Z')
      await page.goto('/')
      await expect(date(page)).toHaveValue(day)
    })
  })
}

test('the date moves to the new day if the page stays open overnight', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 5, 15, 23, 0))
  await page.goto('/')
  await expect(date(page)).toHaveValue('2026-06-15')
  await page.clock.setFixedTime(new Date(2026, 5, 16, 8, 0))
  await who(page).focus()
  await expect(date(page)).toHaveValue('2026-06-16')
})

test('Enter clears the form and keeps the focus on "Who said no?"', async ({ page }) => {
  await page.goto('/')
  const startDate = await date(page).inputValue()
  await who(page).fill('Acme')
  await date(page).fill('2026-03-04')
  await detail(page).fill('Never replied')
  await detail(page).press('Enter')

  await expect(who(page)).toHaveValue('')
  await expect(detail(page)).toHaveValue('')
  await expect(date(page)).toHaveValue(startDate)
  await expect(who(page)).toBeFocused()

  await page.keyboard.type('Borealis')
  await page.keyboard.press('Enter')
  await expect(notes(page)).toHaveCount(2)
})

test('a name of only spaces adds nothing', async ({ page }) => {
  await page.goto('/')
  await addRejection(page, '   ')
  await addRejection(page, '')
  await expect(page.getByText('0 rejections')).toBeVisible()
  await addRejection(page, '  Acme  ')
  await expect(page.getByText('1 rejection', { exact: true })).toBeVisible()
  await expect(notes(page).locator('strong')).toHaveText(/^Acme$/)
})

test('a Rejection with no Detail and a cleared date gets the date of today', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 5, 15, 12, 0))
  await page.goto('/')
  await date(page).fill('')
  await addRejection(page, 'Acme')
  await expect(notes(page)).toContainText('Jun 15, 2026')
})

test('text that looks like HTML shows as plain text', async ({ page }) => {
  await page.goto('/')
  const html = '<img src=x onerror="document.title=1">'
  await detail(page).fill('<b>bold</b> &amp;')
  await addRejection(page, html)
  await expect(notes(page).getByText(html)).toBeVisible()
  await expect(notes(page).getByText('<b>bold</b> &amp;')).toBeVisible()
  await expect(notes(page).locator('img, b')).toHaveCount(0)
  await expect(page).toHaveTitle('My wall of rejections')
})

test('the first visit shows a faded example Note until the first real entry', async ({ page }) => {
  await page.goto('/')
  await expect(exampleNote(page)).toContainText('Dream Job Inc.')
  await expect(exampleNote(page)).toContainText('5 interviews, then no')
  await expect(exampleNote(page)).toHaveCSS('opacity', /^0\.\d+$/)
  await expect(page.getByText('0 rejections')).toBeVisible()

  await reload(page)
  await expect(exampleNote(page)).toBeVisible()

  await addRejection(page, 'Acme')
  await expect(exampleNote(page)).toHaveCount(0)
  await reload(page)
  await expect(notes(page)).toHaveCount(1)
  await expect(exampleNote(page)).toHaveCount(0)
})

test('a change in one tab appears in the other tab, and both keep all Notes', async ({ page, context }) => {
  const otherTab = await context.newPage()
  await page.goto('/')
  await otherTab.goto('/')

  await addRejection(page, 'Acme')
  await expect(notes(otherTab)).toHaveText([/Acme/])
  await addRejection(otherTab, 'Borealis')
  await expect(notes(page)).toHaveText([/Acme/, /Borealis/])

  await reload(page)
  await expect(notes(page)).toHaveText([/Acme/, /Borealis/])
})

test('a failed save shows that the Wall is not saved, and keeps the Note on the page', async ({ page }) => {
  await page.addInitScript(() => {
    IDBObjectStore.prototype.put = function () {
      throw new DOMException('No space left', 'QuotaExceededError')
    }
  })
  await page.goto('/')
  await expect(exampleNote(page)).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await submitRejection(page, 'Acme')
  await expect(page.getByRole('alert')).toContainText('Your Wall is not saved.')
  await expect(notes(page)).toHaveText([/Acme/])
})

test('a browser that blocks storage shows that new Notes are not saved', async ({ page }) => {
  await page.addInitScript(() => {
    IDBFactory.prototype.open = () => {
      throw new DOMException('Storage is off', 'SecurityError')
    }
  })
  await page.goto('/')
  await expect(page.getByRole('alert')).toContainText('not saved')
  await submitRejection(page, 'Acme')
  await expect(notes(page)).toHaveText([/Acme/])
})

for (const { text, name, note } of [
  { text: 'wide letters', name: 'W'.repeat(60), note: 'W'.repeat(90) },
  { text: 'words', name: 'International '.repeat(5).slice(0, 60), note: 'Interviews and more '.repeat(5).slice(0, 90) },
  { text: 'Chinese characters', name: '拒'.repeat(60), note: '绝'.repeat(90) },
]) {
  test(`the longest name and Detail fit on a Note of the usual size: ${text}`, async ({ page }) => {
    await page.goto('/')
    await detail(page).fill(note)
    await addRejection(page, name)
    await page.evaluate(() => document.fonts.ready)
    await expect(async () => {
      const size = await notes(page).evaluate((element: HTMLElement) => {
        const lines = [...element.children] as HTMLElement[]
        return {
          width: element.offsetWidth,
          height: element.offsetHeight,
          textBottom: Math.max(...lines.map((line) => line.offsetTop + line.offsetHeight)),
          textRight: Math.max(...lines.map((line) => line.offsetLeft + line.scrollWidth)),
        }
      })
      expect(size).toMatchObject({ width: 170, height: 170 })
      expect(size.textBottom).toBeLessThanOrEqual(170)
      expect(size.textRight).toBeLessThanOrEqual(170)
    }).toPass({ timeout: 3000 })
  })
}

test('the fonts load from the site itself, and no request goes to another domain', async ({ page, baseURL }) => {
  const requests: string[] = []
  page.on('request', (request) => requests.push(request.url()))
  await page.goto('/')
  await addRejection(page, 'Acme')
  await expect(notes(page)).toHaveCount(1)
  const fonts = await page.evaluate(async () => {
    await document.fonts.ready
    return [...document.fonts].filter((font) => font.status === 'loaded').map((font) => font.family.replaceAll('"', ''))
  })
  expect(fonts).toContain('Gochi Hand')
  expect(fonts).toContain('Rubik')
  expect(requests.filter((url) => !url.startsWith(baseURL!) && !url.startsWith('data:'))).toEqual([])
  expect(requests.some((url) => url.endsWith('.woff2'))).toBe(true)
})
