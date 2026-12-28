/** Today in local time, as YYYY-MM-DD. */
export function today(): string {
  const now = new Date()
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((part) => String(part).padStart(2, '0'))
    .join('-')
}

/** Shows a YYYY-MM-DD day as, for example, "Mar 4, 2026". */
export function formatDay(day: string): string {
  return new Date(`${day}T00:00`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}
