import type { Page } from '@playwright/test'

/** One finger on the screen. Unlike `tap`, these are real touches, so the browser scrolls if it wants to. */
export async function finger(page: Page) {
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
