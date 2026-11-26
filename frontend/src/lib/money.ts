/** Money is integer cents, EUR. "€7.30" */
export function eur(cents: number): string {
  const sign = cents < 0 ? '-' : ''
  const abs = Math.abs(Math.round(cents))
  return `${sign}€${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`
}

/** Marketplace style: "€14", or "€14.50" when there are cents. */
export function eurShort(cents: number): string {
  return cents % 100 === 0 ? `€${cents / 100}` : eur(cents)
}

/** Split-bar aria text: "1.00" */
export function plain(cents: number): string {
  return eur(cents).replace('€', '')
}

/** "14.50" / "14,50" / "14" → 1450 cents; null when it isn't a price. */
export function parseEuros(text: string): number | null {
  const t = text.trim().replace(',', '.').replace(/^€\s*/, '')
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(t)) return null
  return Math.round(parseFloat(t) * 100)
}
