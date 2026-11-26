import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { AppRoutes } from '../../routes/AppRoutes'
import { useSession } from '../../state/session'
import { useToasts } from '../../state/toasts'
import { DROPS, OVERVIEW } from '../../test/labFixtures'
import { ADMIN, mockFetch, renderAt, signedInAs } from '../../test/helpers'

const toasts = () => useToasts.getState().toasts.map((t) => t.message)

function base(extra: Record<string, unknown> = {}) {
  const seen: string[] = []
  const bodies: Record<string, unknown> = {}
  mockFetch({
    'GET /api/lab/overview': (_i, url) => {
      seen.push(url.search)
      return { body: OVERVIEW }
    },
    'GET /api/lab/drop-offs': { body: DROPS },
    'GET /api/lab/payouts': { body: [{ id: 2, user_id: 4, user_name: 'Aino L.', amount_cents: 1500, status: 'requested', created_at: 'x' }] },
    'POST /api/lab/drop-offs/7RM2/receive': (init) => {
      bodies['7RM2'] = JSON.parse(String(init.body))
      return { body: { drop_off: DROPS[1], item_id: 40, challenge: { id: 'CH-032' } } }
    },
    'POST /api/lab/drop-offs/4K7Q/receive': (init) => {
      bodies['4K7Q'] = JSON.parse(String(init.body))
      const challenge = bodies['4K7Q'] && (bodies['4K7Q'] as { decision: string }).decision === 'challenge' ? { id: 'CH-033' } : null
      return { body: { drop_off: DROPS[0], item_id: 41, challenge } }
    },
    'POST /api/lab/payouts/2/pay': { body: { id: 2, user_id: 4, user_name: 'Aino L.', amount_cents: 1500, status: 'paid', created_at: 'x' } },
    ...(extra as object),
  })
  return { seen, bodies }
}

describe('Lab overview', () => {
  it('shows the pipeline, KPIs and products; the period switch changes the query', async () => {
    const { seen } = base()
    signedInAs(ADMIN)
    renderAt(<AppRoutes />, '/lab')
    expect(await screen.findByText('€142.00')).toBeInTheDocument()
    expect(screen.getByText('11 orders')).toBeInTheDocument()
    expect(screen.getByText('1 payout request')).toBeInTheDocument()
    const pipe = screen.getByRole('region', { name: /PIPELINE/ })
    expect(within(pipe).getByRole('link', { name: /5\s*Waiting for QC/ })).toHaveAttribute('href', '/lab/qc')
    expect(screen.getByRole('rowheader', { name: 'Jeans-leg tote' })).toBeInTheDocument()

    await userEvent.setup().click(screen.getByRole('button', { name: 'All time' }))
    await waitFor(() => expect(seen).toEqual(['?period=week', '?period=all']))
    expect(screen.getByRole('button', { name: 'All time' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('Route C drop-off: one click receives and publishes the posted challenge', async () => {
    const { bodies } = base()
    signedInAs(ADMIN)
    renderAt(<AppRoutes />, '/lab')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Receive 7RM2' }))
    await user.click(screen.getByRole('button', { name: 'Receive and publish CH-032' }))
    await waitFor(() => expect(bodies['7RM2']).toEqual({ decision: 'challenge' }))
    expect(toasts()).toContain('7RM2 received. CH-032 is on the board.')
  })

  it('Route B drop-off: make it in the Lab, or post it with title, level and tools', async () => {
    const { bodies } = base()
    signedInAs(ADMIN)
    renderAt(<AppRoutes />, '/lab')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Receive 4K7Q' }))
    await user.click(screen.getByRole('button', { name: 'Post as a challenge' }))
    const form = screen.getByRole('form', { name: 'Post 4K7Q as a challenge' })
    const title = within(form).getByLabelText('Title')
    await user.clear(title)
    await user.type(title, 'Flannel shirt into a cushion')
    await user.click(within(form).getByRole('button', { name: 'Easy' }))
    await user.click(within(form).getByRole('button', { name: 'Needle and thread' }))
    await user.click(within(form).getByRole('button', { name: 'Receive and publish' }))
    await waitFor(() =>
      expect(bodies['4K7Q']).toEqual({
        decision: 'challenge',
        title: 'Flannel shirt into a cushion',
        level: 'Easy',
        tools: ['Sewing machine', 'Needle and thread'],
      }),
    )
  })

  it('received drop-offs show as Received, and payouts can be marked paid', async () => {
    base()
    signedInAs(ADMIN)
    renderAt(<AppRoutes />, '/lab')
    expect(await screen.findByText('Received')).toBeInTheDocument()
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Mark €15.00 to Aino L. as paid' }))
    await waitFor(() => expect(toasts()).toContain('€15.00 paid to Aino L. (simulated)'))
  })

  it('reset asks first, then signs everyone out', async () => {
    let resets = 0
    base({
      'POST /api/lab/reset': () => {
        resets++
        return { body: { counts: {}, session_cleared: true } }
      },
      'GET /api/health': { body: { status: 'ok' } },
    })
    signedInAs(ADMIN)
    renderAt(<AppRoutes />, '/lab')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Reset demo data' }))
    expect(screen.getByText('This clears uploads, claims, checks and sales made since the last reset.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Keep data' }))
    expect(resets).toBe(0)
    await user.click(screen.getByRole('button', { name: 'Reset demo data' }))
    await user.click(screen.getByRole('button', { name: 'Yes, reset' }))
    await waitFor(() => expect(useSession.getState()).toMatchObject({ status: 'signed_out', reason: 'reset' }))
    expect(resets).toBe(1)
    expect(await screen.findByText(/The demo was reset, so everyone was signed out\./)).toBeInTheDocument()
  })
})
