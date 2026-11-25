import { describe, expect, it } from 'vitest'
import { NOORA } from '../test/helpers'
import { useCart } from './cart'
import { homeFor, reloadSessionFromStorage, useSession } from './session'

describe('session store', () => {
  it('signIn keeps the token in sessionStorage, not localStorage', () => {
    useSession.getState().signIn('abc', NOORA)
    expect(sessionStorage.getItem('refashion.session')).toBe('abc')
    expect(localStorage.getItem('refashion.session')).toBeNull()
    expect(useSession.getState()).toMatchObject({ token: 'abc', user: NOORA, status: 'signed_in' })
  })

  it('a reload restores the token and waits for /api/auth/me', () => {
    useSession.getState().signIn('abc', NOORA)
    reloadSessionFromStorage()
    expect(useSession.getState()).toMatchObject({ token: 'abc', user: null, status: 'unknown' })
  })

  it('signOut clears the token, the cart and remembers why', () => {
    useSession.getState().signIn('abc', NOORA)
    useCart.getState().add(4)
    useSession.getState().signOut('expired')
    expect(sessionStorage.getItem('refashion.session')).toBeNull()
    expect(useCart.getState().ids).toEqual([])
    expect(useSession.getState()).toMatchObject({ token: null, user: null, status: 'signed_out', reason: 'expired' })
    reloadSessionFromStorage()
    expect(useSession.getState().status).toBe('signed_out')
  })

  it('each role has its own home', () => {
    expect(homeFor('member')).toBe('/')
    expect(homeFor('lab')).toBe('/lab')
  })
})
