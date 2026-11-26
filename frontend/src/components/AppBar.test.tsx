import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { useCart } from '../state/cart'
import { useSession } from '../state/session'
import { ADMIN, NOORA, renderAt, signedInAs } from '../test/helpers'
import { AppBar, initials } from './AppBar'

describe('AppBar', () => {
  it('member: three nav links, Cart, profile, active page marked', () => {
    signedInAs(NOORA)
    renderAt(<AppBar role="member" />, '/challenges')
    const nav = screen.getByRole('navigation', { name: 'Main' })
    expect(within(nav).getAllByRole('link').map((a) => a.textContent)).toEqual([
      'Give a garment',
      'Challenges',
      'Marketplace',
    ])
    expect(within(nav).getByRole('link', { name: 'Challenges' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: /Cart/ })).toHaveAttribute('href', '/checkout')
    expect(screen.getByRole('link', { name: 'Noora P., My profile' })).toHaveAttribute('href', '/profile')
    expect(screen.queryByText('LAB CONSOLE')).not.toBeInTheDocument()
  })

  it('member: "Give a garment" stays active on the drop-off and challenge pages', () => {
    signedInAs(NOORA)
    renderAt(<AppBar role="member" />, '/drop-off/4K7Q')
    const nav = screen.getByRole('navigation', { name: 'Main' })
    expect(within(nav).getByRole('link', { name: 'Give a garment' })).toHaveAttribute('aria-current', 'page')
    expect(within(nav).getByRole('link', { name: 'Challenges' })).not.toHaveAttribute('aria-current')
  })

  it('member: the cart shows how many pieces are in it', () => {
    signedInAs(NOORA)
    useCart.getState().add(1)
    useCart.getState().add(4)
    renderAt(<AppBar role="member" />, '/')
    expect(screen.getByRole('link', { name: /Cart/ })).toHaveTextContent('Cart2 pieces')
  })

  it('lab: LAB CONSOLE badge, four nav links, no Cart', () => {
    signedInAs(ADMIN)
    renderAt(<AppBar role="lab" />, '/lab/qc')
    expect(screen.getByText('LAB CONSOLE')).toBeInTheDocument()
    const nav = screen.getByRole('navigation', { name: 'Main' })
    expect(within(nav).getAllByRole('link').map((a) => a.textContent)).toEqual([
      'Overview',
      'Quality check',
      'Challenges',
      'Marketplace',
    ])
    expect(within(nav).getByRole('link', { name: 'Quality check' })).toHaveAttribute('aria-current', 'page')
    expect(screen.queryByRole('link', { name: /Cart/ })).not.toBeInTheDocument()
  })

  it('Sign out clears the session', async () => {
    signedInAs(NOORA)
    renderAt(<AppBar role="member" />, '/')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Sign out' }))
    expect(useSession.getState()).toMatchObject({ status: 'signed_out', reason: 'user', token: null })
  })

  it('initials come from the display name', () => {
    expect(initials('Noora P.')).toBe('NP')
    expect(initials('Lab desk')).toBe('LD')
    expect(initials('Madonna')).toBe('M')
  })
})
