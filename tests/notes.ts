import { expect, type Page } from '@playwright/test'
import { addRejection } from './saving'

const notes = (page: Page) => page.getByRole('article')

/** Opens a new Wall with one Note for each name. */
export async function openWall(page: Page, ...names: string[]) {
  await page.goto('/')
  for (const who of names) await addRejection(page, who)
  await expect(notes(page)).toHaveCount(names.length)
}

/** The sizes of a Note, by their names in the controls. The numbers are in Wall units. */
export const SIZES = [
  { name: 'Small', size: 140 },
  { name: 'Medium', size: 170 },
  { name: 'Large', size: 230 },
]

/** The longest names and Details that the entry form allows, in letters that need much room. */
export const LONGEST = [
  { text: 'wide letters', who: 'W'.repeat(60), detail: 'W'.repeat(90) },
  { text: 'words', who: 'International '.repeat(5).slice(0, 60), detail: 'Interviews and more '.repeat(5).slice(0, 90) },
  { text: 'Chinese characters', who: '拒'.repeat(60), detail: '绝'.repeat(90) },
]

/** Fails if a line of text on the only Note is outside it or on another line. The numbers are in Wall units. */
export async function expectTextFits(page: Page, size: number) {
  await expect(async () => {
    const lines = await notes(page).evaluate((element: HTMLElement) =>
      [...element.querySelectorAll<HTMLElement>(':scope > :not(.attachment)')].map((line) => ({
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
