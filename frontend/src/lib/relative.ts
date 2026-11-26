/** "just now", "2 h ago", "today", "yesterday", "3 days ago", "1 week ago" (LabQC / LabMarket wording). */
export function relative(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return ''
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`)
  if (Number.isNaN(d.getTime())) return ''
  const mins = Math.max(0, Math.round((now.getTime() - d.getTime()) / 60_000))
  if (mins < 10) return 'just now'
  if (mins < 60) return `${mins} min ago`
  const hours = Math.round(mins / 60)
  if (hours < 12) return `${hours} h ago`
  const startOfToday = new Date(now)
  startOfToday.setHours(0, 0, 0, 0)
  if (d >= startOfToday) return 'today'
  const days = Math.ceil((startOfToday.getTime() - d.getTime()) / 86_400_000)
  if (days <= 1) return 'yesterday'
  if (days < 7) return `${days} days ago`
  const weeks = Math.floor(days / 7)
  return weeks === 1 ? '1 week ago' : `${weeks} weeks ago`
}
