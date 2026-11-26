import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { AppRoutes } from '../../routes/AppRoutes'
import { useCart } from '../../state/cart'
import { useToasts } from '../../state/toasts'
import { EARNINGS, entry, LISTINGS, trail } from '../../test/fixtures'
import { mockFetch, NOORA, renderAt, signedInAs } from '../../test/helpers'

describe('Checkout', () => {
  it('totals change with delivery; pay shows the demo dialog then the order', async () => {
    const bodies: unknown[] = []
    mockFetch({
      'GET /api/listings': { body: LISTINGS },
      'POST /api/orders': (init) => {
        bodies.push(JSON.parse(String(init.body)))
        return {
          status: 201,
          body: { id: 'OR-2041', delivery: 'post', delivery_cents: 490, total_cents: 2090, paid_at: 'x', lines: [], simulated: true },
        }
      },
    })
    signedInAs(NOORA)
    useCart.getState().add(1)
    useCart.getState().add(2)
    renderAt(<AppRoutes />, '/checkout')
    expect(await screen.findByText('Flannel cushion cover')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Pay now · €16.00' })).toBeInTheDocument()

    const user = userEvent.setup()
    await user.click(screen.getByLabelText(/Home delivery/))
    expect(screen.getByRole('button', { name: 'Pay now · €20.90' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Pay now · €20.90' }))

    const dialog = await screen.findByRole('dialog', { name: 'Paid €20.90' })
    expect(within(dialog).getByText('DEMO MODE')).toBeInTheDocument()
    expect(bodies[0]).toEqual({ listing_ids: [1, 2], delivery: 'post' })
    expect(useCart.getState().ids).toEqual([])
    await user.click(within(dialog).getByRole('button', { name: 'See my order' }))
    expect(screen.getByText('ORDER OR-2041 · PAID')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Thank you, Noora.' })).toBeInTheDocument()
    expect(screen.getByText(/Your pieces are on their way\./)).toBeInTheDocument()
  })

  it('a piece that sold meanwhile leaves the cart with a note', async () => {
    mockFetch({ 'GET /api/listings': { body: LISTINGS } })
    signedInAs(NOORA)
    useCart.getState().add(1)
    useCart.getState().add(99) // no longer live
    renderAt(<AppRoutes />, '/checkout')
    expect(await screen.findByText('1 piece is no longer available and was removed.')).toBeInTheDocument()
    expect(useCart.getState().ids).toEqual([1])
  })

  it('a 409 at payment removes the sold pieces and explains', async () => {
    mockFetch({
      'GET /api/listings': { body: LISTINGS },
      'POST /api/orders': { status: 409, body: { detail: { message: 'Some pieces are no longer available', listing_ids: [2] } } },
    })
    signedInAs(NOORA)
    useCart.getState().add(1)
    useCart.getState().add(2)
    renderAt(<AppRoutes />, '/checkout')
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Pay now · €16.00' }))
    await waitFor(() => expect(useCart.getState().ids).toEqual([1]))
    expect(useToasts.getState().toasts.at(-1)?.message).toBe(
      'Some pieces are no longer available. It was removed from your cart.',
    )
  })

  it('an empty cart has no Pay button', async () => {
    mockFetch({ 'GET /api/listings': { body: LISTINGS } })
    signedInAs(NOORA)
    renderAt(<AppRoutes />, '/checkout')
    expect(await screen.findByText(/Your cart is empty\./)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Pay now/ })).toBeNull()
  })
})

describe('My profile', () => {
  const items = [
    entry(),
    entry({
      id: 16,
      garment_id: 'RF-0150',
      title: 'Denim pencil case',
      status: 'returned',
      trail: trail(2, true),
      feedback: 'The bottom seam is coming loose at one corner.',
      guide_step: null,
      guide_steps: null,
    }),
  ]

  it('shows the trail and lets a maker resubmit a returned piece', async () => {
    let resubmitted = false
    mockFetch({
      'GET /api/me/items': { body: items },
      'POST /api/items/16/submit': () => {
        resubmitted = true
        return { body: { ...items[1], status: 'qc_waiting', title: 'Denim pencil case' } }
      },
    })
    signedInAs(NOORA)
    renderAt(<AppRoutes />, '/profile?item=16')
    expect(await screen.findByRole('heading', { name: 'Denim pencil case' })).toBeInTheDocument()
    expect(screen.getByText('Returned with feedback')).toBeInTheDocument()
    expect(screen.getByText('20 Nov')).toBeInTheDocument()
    expect(screen.getAllByText('not yet')).toHaveLength(2)
    expect(screen.getByText('The bottom seam is coming loose at one corner.')).toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Fixed it: resubmit for check' }))
    await waitFor(() => expect(resubmitted).toBe(true))

    // The list shows guide progress for the piece being made.
    expect(screen.getByText('Made by you · step 3 of 7')).toBeInTheDocument()
  })

  it('earnings: split bars and one payout request', async () => {
    let requested = false
    mockFetch({
      'GET /api/me/items': { body: items },
      'GET /api/me/earnings': () => ({
        body: requested ? { ...EARNINGS, ready_cents: 0, requested_cents: 730 } : EARNINGS,
      }),
      'POST /api/me/payouts': () => {
        requested = true
        return { status: 201, body: { id: 3, amount_cents: 730, status: 'requested' } }
      },
    })
    signedInAs(NOORA)
    renderAt(<AppRoutes />, '/profile')
    const user = userEvent.setup()
    await user.click(screen.getByRole('tab', { name: 'Earnings and payouts' }))
    expect(await screen.findByText('€7.30')).toBeInTheDocument()
    expect(screen.getByText('2 items')).toBeInTheDocument()
    expect(screen.getByText('Plus donor credits from 1 garment')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Fee 1.00, you 2.80, Lab 0.80, donor 0.40' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Fee 1.00, you 0.60, Lab 5.40' })).toBeInTheDocument()
    expect(screen.getByText('Maker (challenge)')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Request payout' }))
    expect(await screen.findByText('Payout requested · €7.30')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Request payout' })).toBeNull()
    expect(useToasts.getState().toasts.map((t) => t.message)).toContain('Payout of €7.30 requested')
  })

  it('tabs work with the arrow keys', async () => {
    mockFetch({ 'GET /api/me/items': { body: items }, 'GET /api/me/earnings': { body: EARNINGS } })
    signedInAs(NOORA)
    renderAt(<AppRoutes />, '/profile')
    const user = userEvent.setup()
    const first = screen.getByRole('tab', { name: 'My items' })
    first.focus()
    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('tab', { name: 'Earnings and payouts' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'Earnings and payouts' })).toHaveFocus()
    await user.keyboard('{ArrowRight}')
    expect(first).toHaveAttribute('aria-selected', 'true')
  })
})
