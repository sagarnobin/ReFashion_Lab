const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "18 Nov" in the viewer's time zone. */
export function dayMonth(iso: string | null | undefined): string | null {
  if (!iso) return null
  // The API sends UTC; SQLite timestamps can come without a zone.
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`)
  if (Number.isNaN(d.getTime())) return null
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`
}

/** Whole days from now until `iso` (never negative). */
export function daysUntil(iso: string | null | undefined, now: Date = new Date()): number | null {
  if (!iso) return null
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`)
  if (Number.isNaN(d.getTime())) return null
  return Math.max(0, Math.ceil((d.getTime() - now.getTime()) / 86_400_000))
}
