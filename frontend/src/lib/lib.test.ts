import { describe, expect, it } from 'vitest'
import { dayMonth, daysUntil } from './dates'
import { eur, eurShort, plain } from './money'
import { targetSize } from './resizePhoto'

describe('money', () => {
  it('formats integer cents as euros', () => {
    expect(eur(730)).toBe('€7.30')
    expect(eur(5)).toBe('€0.05')
    expect(eur(150000)).toBe('€1500.00')
    expect(eur(-40)).toBe('-€0.40')
    expect(eurShort(1400)).toBe('€14')
    expect(eurShort(1450)).toBe('€14.50')
    expect(plain(100)).toBe('1.00')
  })
})

describe('dates', () => {
  it('shows day and month, and handles missing zones', () => {
    expect(dayMonth('2026-11-18T12:00:00Z')).toBe('18 Nov')
    expect(dayMonth('2026-11-18T12:00:00')).toBe('18 Nov')
    expect(dayMonth(null)).toBeNull()
    expect(dayMonth('nonsense')).toBeNull()
  })

  it('counts whole days left, never negative', () => {
    const now = new Date('2026-11-26T10:00:00Z')
    expect(daysUntil('2026-12-03T10:00:00Z', now)).toBe(7)
    expect(daysUntil('2026-12-03T09:00:00Z', now)).toBe(7)
    expect(daysUntil('2026-11-20T10:00:00Z', now)).toBe(0)
    expect(daysUntil(null, now)).toBeNull()
  })
})

describe('resizePhoto', () => {
  it('scales the long side to 768 and keeps the aspect ratio', () => {
    expect(targetSize(4000, 3000)).toEqual({ width: 768, height: 576 })
    expect(targetSize(1080, 1920)).toEqual({ width: 432, height: 768 })
    expect(targetSize(640, 480)).toEqual({ width: 640, height: 480 })
  })
})
