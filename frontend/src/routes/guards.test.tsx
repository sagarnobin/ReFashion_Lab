import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useSession } from '../state/session'
import { ADMIN, mockFetch, NOORA, renderAt, signedInAs } from '../test/helpers'
import { AppRoutes } from './AppRoutes'
import { safeNext } from './guards'

const where = () => screen.getByTestId('location').textContent

describe('route guards', () => {
  it('signed-out users go to sign-in and keep where they were going', () => {
    mockFetch({ 'GET /api/health': { body: { status: 'ok' } } })
    renderAt(<AppRoutes />, '/profile')
    expect(where()).toBe('/signin?next=%2Fprofile')
  })

  it('after an expired session the sign-in page knows why', () => {
    mockFetch({ 'GET /api/health': { body: { status: 'ok' } } })
    useSession.setState({ status: 'signed_out', reason: 'expired' })
    renderAt(<AppRoutes />, '/')
    expect(where()).toBe('/signin?reason=expired')
    expect(screen.getByText(/Your session ended/)).toBeInTheDocument()
  })

  it('a member opening a Lab page is sent home', () => {
    signedInAs(NOORA)
    renderAt(<AppRoutes />, '/lab/qc')
    expect(where()).toBe('/')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent("Got clothes you don't wear any more?")
  })

  it('Lab staff opening a member page are sent to the console', () => {
    signedInAs(ADMIN)
    renderAt(<AppRoutes />, '/market')
    expect(where()).toBe('/lab')
    expect(screen.getByText('LAB CONSOLE')).toBeInTheDocument()
  })

  it('the right role sees the page', () => {
    signedInAs(ADMIN)
    renderAt(<AppRoutes />, '/lab/qc')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Quality check')
  })

  it('signed-in users skip the sign-in page', () => {
    signedInAs(NOORA)
    renderAt(<AppRoutes />, '/signin')
    expect(where()).toBe('/')
  })

  it('unknown paths go to your home', () => {
    signedInAs(ADMIN)
    renderAt(<AppRoutes />, '/nowhere')
    expect(where()).toBe('/lab')
  })

  it('?next= is only followed inside your own role', () => {
    expect(safeNext('/profile', 'member')).toBe('/profile')
    expect(safeNext('/lab/qc', 'member')).toBe('/')
    expect(safeNext('/lab/qc', 'lab')).toBe('/lab/qc')
    expect(safeNext('/market', 'lab')).toBe('/lab')
    expect(safeNext('//evil.example', 'member')).toBe('/')
    expect(safeNext('https://evil.example', 'member')).toBe('/')
    expect(safeNext(null, 'lab')).toBe('/lab')
  })
})
