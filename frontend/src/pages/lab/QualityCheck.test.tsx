import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { AppRoutes } from '../../routes/AppRoutes'
import { useToasts } from '../../state/toasts'
import { qcItem } from '../../test/labFixtures'
import { ADMIN, mockFetch, renderAt, signedInAs } from '../../test/helpers'

const toasts = () => useToasts.getState().toasts.map((t) => t.message)
const CHECKS = [
  'Seams are secure and even',
  'No loose threads or raw edges',
  'Matches the guide and the listing photo',
  'Clean, pressed and safe to use',
]

function setup() {
  let queue = [qcItem(), qcItem({ item_id: 14, garment_id: 'RF-0153', title: 'Denim work apron', maker_name: 'Aino L.', suggested_price_cents: 1900, suggested_category: 'Home' })]
  const bodies: Record<number, Record<string, unknown>> = {}
  mockFetch({
    'GET /api/lab/qc': () => ({ body: queue }),
    'GET /api/lab/qc/stats': { body: { pending: 5, approved_today: 0, returned_today: 0 } },
    'POST /api/lab/qc/10': (init) => {
      bodies[10] = JSON.parse(String(init.body))
      queue = queue.filter((q) => q.item_id !== 10)
      return { body: { item_id: 10, status: 'listed', listing: null } }
    },
    'POST /api/lab/qc/14': (init) => {
      bodies[14] = JSON.parse(String(init.body))
      return { body: { item_id: 14, status: 'returned', listing: null } }
    },
  })
  return bodies
}

async function tickAll(user: ReturnType<typeof userEvent.setup>) {
  for (const c of CHECKS) await user.click(screen.getByLabelText(c))
}

describe('Quality check', () => {
  it('shows counters, the queue and the selected piece with its suggested price', async () => {
    setup()
    signedInAs(ADMIN)
    renderAt(<AppRoutes />, '/lab/qc')
    expect(await screen.findByRole('heading', { name: 'Jeans-leg tote', level: 2 })).toBeInTheDocument()
    expect(screen.getByText('RF-0161 · Pending')).toBeInTheDocument()
    expect(screen.getByText('Noora P., 2 h ago')).toBeInTheDocument()
    expect(screen.getByLabelText('Price (€)')).toHaveValue('14')
    expect(screen.getByLabelText('Category')).toHaveValue('Bags')
    expect(await screen.findByText('Approved today')).toBeInTheDocument()
  })

  it('Approve stays locked until all 4 checks; the hint counts down', async () => {
    setup()
    signedInAs(ADMIN)
    renderAt(<AppRoutes />, '/lab/qc')
    const user = userEvent.setup()
    const approve = await screen.findByRole('button', { name: 'Approve and list' })
    expect(approve).toBeDisabled()
    expect(screen.getByText('4 checks left before you can approve.')).toBeInTheDocument()
    await user.click(screen.getByLabelText(CHECKS[0]!))
    await user.click(screen.getByLabelText(CHECKS[1]!))
    await user.click(screen.getByLabelText(CHECKS[2]!))
    expect(screen.getByText('1 check left before you can approve.')).toBeInTheDocument()
    expect(approve).toBeDisabled()
    await user.click(screen.getByLabelText(CHECKS[3]!))
    expect(screen.getByText('All checks done.')).toBeInTheDocument()
    expect(approve).toBeEnabled()
  })

  it('approve sends the Lab price and category, then moves to the next piece', async () => {
    const bodies = setup()
    signedInAs(ADMIN)
    renderAt(<AppRoutes />, '/lab/qc')
    const user = userEvent.setup()
    await screen.findByRole('heading', { name: 'Jeans-leg tote', level: 2 })
    await tickAll(user)
    const price = screen.getByLabelText('Price (€)')
    await user.clear(price)
    await user.type(price, '15,50')
    await user.selectOptions(screen.getByLabelText('Category'), 'Accessories')
    await user.click(screen.getByRole('button', { name: 'Approve and list' }))
    await waitFor(() =>
      expect(bodies[10]).toEqual({
        checklist: { seams: true, threads: true, matches_guide: true, clean_safe: true },
        decision: 'approve',
        feedback: '',
        price_cents: 1550,
        category: 'Accessories',
      }),
    )
    expect(toasts()).toContain('RF-0161 approved. It is now in the marketplace and Noora P. sees "Listed".')
    expect(await screen.findByRole('heading', { name: 'Denim work apron', level: 2 })).toBeInTheDocument()
  })

  it('a missing or too-low price blocks approve', async () => {
    const bodies = setup()
    signedInAs(ADMIN)
    renderAt(<AppRoutes />, '/lab/qc')
    const user = userEvent.setup()
    await screen.findByRole('heading', { name: 'Jeans-leg tote', level: 2 })
    await tickAll(user)
    const price = screen.getByLabelText('Price (€)')
    for (const bad of ['', '0.50', 'abc']) {
      await user.clear(price)
      if (bad) await user.type(price, bad)
      await user.click(screen.getByRole('button', { name: 'Approve and list' }))
      expect(screen.getByText('Set a price of at least €1.00 (the material fee).')).toBeInTheDocument()
    }
    expect(bodies[10]).toBeUndefined()
  })

  it('return needs feedback, then tells the maker', async () => {
    const bodies = setup()
    signedInAs(ADMIN)
    renderAt(<AppRoutes />, '/lab/qc?item=14')
    const user = userEvent.setup()
    const detail = await screen.findByRole('region', { name: 'Denim work apron' })
    await user.click(within(detail).getByRole('button', { name: 'Return with feedback' }))
    expect(screen.getByText('Tell the maker what to fix (at least 10 characters).')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Feedback for the maker'), 'Re-stitch the pocket corners.')
    await user.click(within(detail).getByRole('button', { name: 'Return with feedback' }))
    await waitFor(() => expect(bodies[14]).toMatchObject({ decision: 'return', feedback: 'Re-stitch the pocket corners.' }))
    expect(bodies[14]).not.toHaveProperty('price_cents')
    expect(toasts()).toContain('RF-0153 returned. Aino L. sees your feedback in My profile.')
  })

  it('an empty queue says so', async () => {
    mockFetch({ 'GET /api/lab/qc': { body: [] }, 'GET /api/lab/qc/stats': { body: { pending: 0, approved_today: 2, returned_today: 0 } } })
    signedInAs(ADMIN)
    renderAt(<AppRoutes />, '/lab/qc')
    expect(await screen.findByText(/Nothing waiting for a check\./)).toBeInTheDocument()
  })
})
