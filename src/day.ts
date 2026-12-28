/** Today in local time, as YYYY-MM-DD. */
export function today(): string {
  const now = new Date()
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((part) => String(part).padStart(2, '0'))
    .join('-')
}

/** True for a real calendar day as YYYY-MM-DD, from the year 1 as in a date field. */
export function isDay(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || text.startsWith('0000')) return false
  const day = new Date(`${text}T00:00Z`)
  // Some browsers read February 30 as a day in March.
  return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(text)
}

/** Shows a YYYY-MM-DD day as, for example, "Mar 4, 2026". */
export function formatDay(day: string): string {
  return new Date(`${day}T00:00`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}
