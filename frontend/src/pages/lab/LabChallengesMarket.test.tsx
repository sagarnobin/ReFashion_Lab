import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { AppRoutes } from '../../routes/AppRoutes'
import { useToasts } from '../../state/toasts'
import { CHALLENGES, LAB_LISTINGS } from '../../test/labFixtures'
import { ADMIN, mockFetch, renderAt, signedInAs } from '../../test/helpers'

const toasts = () => useToasts.getState().toasts.map((t) => t.message)
const NINE_PX1 = { garment_id: 'RF-0154', code: '9PX1', garment_type: 'Jeans', donor_name: 'Ville H.', kind: 'lab_bench', item_title: 'Denim patchwork tote', label: '9PX1 · Jeans (Ville H.)' }

describe('Lab challenges', () => {
  it('pill counts, filtering and the right action per status', async () => {
    const calls: string[] = []
    const record = (path: string) => () => {
      calls.push(path)
      return { body: CHALLENGES[0] }
    }
    mockFetch({
      'GET /api/lab/challenges': { body: CHALLENGES },
      'POST /api/lab/challenges/CH-031/take': record('take CH-031'),
      'POST /api/lab/challenges/CH-030/withdraw': record('withdraw CH-030'),
      'POST /api/lab/challenges/CH-022/extend': record('extend CH-022'),
      'POST /api/lab/challenges/CH-018/reopen': record('reopen CH-018'),
    })
    signedInAs(ADMIN)
    renderAt(<AppRoutes />, '/lab/challenges')
    const user = userEvent.setup()
    expect(await screen.findByRole('button', { name: 'All 5' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Open 2' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Withdrawn/ })).toBeNull()
    expect(screen.getByText('CH-031 · donor batch')).toBeInTheDocument()
    expect(screen.getByText('9 of 14 days')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open in QC' })).toHaveAttribute('href', '/lab/qc?item=11')

    await user.click(screen.getByRole('button', { name: 'Lab takes CH-031' }))
    await user.click(screen.getByRole('button', { name: 'Withdraw CH-030' }))
    await user.click(screen.getByRole('button', { name: 'Extend CH-022 by 7 days' }))
    await user.click(screen.getByRole('button', { name: 'Put CH-018 back on the board' }))
    await waitFor(() => expect(calls).toEqual(['take CH-031', 'withdraw CH-030', 'extend CH-022', 'reopen CH-018']))
    // At most 3 toasts are kept: the latest ones.
    expect(toasts()).toEqual([
      'CH-030 withdrawn from the public board.',
      'CH-022 extended by 7 days.',
      'CH-018 is back on the public board.',
    ])

    await user.click(screen.getByRole('button', { name: 'Claimed 1' }))
    const rows = within(screen.getByRole('region', { name: 'Challenges' })).getAllByRole('row')
    expect(rows).toHaveLength(2) // header + CH-022
  })

  it('new challenge uses only garments the Lab can use', async () => {
    let body: unknown = null
    mockFetch({
      'GET /api/lab/challenges': { body: CHALLENGES },
      'GET /api/lab/garments/available': (_i, url) => ({ body: url.search === '?for=challenge' ? [NINE_PX1] : [] }),
      'POST /api/lab/challenges': (init) => {
        body = JSON.parse(String(init.body))
        return { status: 201, body: { ...CHALLENGES[0], id: 'CH-033' } }
      },
    })
    signedInAs(ADMIN)
    renderAt(<AppRoutes />, '/lab/challenges')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'New challenge' }))
    const form = await screen.findByRole('form', { name: 'New challenge' })
    expect(within(form).getByLabelText('From a received garment')).toHaveDisplayValue('9PX1 · Jeans (Ville H.)')
    await user.type(within(form).getByLabelText('Title'), 'Jeans into a patchwork tote')
    await user.click(within(form).getByRole('button', { name: 'Publish to the board' }))
    await waitFor(() =>
      expect(body).toEqual({ garment_id: 'RF-0154', title: 'Jeans into a patchwork tote', level: 'Medium', tools: ['Sewing machine'] }),
    )
    expect(toasts()).toContain('CH-033 published. Members can claim it now.')
  })

  it('without free garments the form explains what to do', async () => {
    mockFetch({ 'GET /api/lab/challenges': { body: CHALLENGES }, 'GET /api/lab/garments/available': { body: [] } })
    signedInAs(ADMIN)
    renderAt(<AppRoutes />, '/lab/challenges')
    await userEvent.setup().click(await screen.findByRole('button', { name: 'New challenge' }))
    expect(await screen.findByText(/No received garments are free right now\./)).toBeInTheDocument()
  })
})

describe('Lab marketplace', () => {
  function setup() {
    const patches: unknown[] = []
    let removed = 0
    let created: unknown = null
    mockFetch({
      'GET /api/lab/listings': { body: LAB_LISTINGS },
      'PATCH /api/lab/listings/1': (init) => {
        const b = JSON.parse(String(init.body))
        patches.push(b)
        return { body: { ...LAB_LISTINGS[0], ...b } }
      },
      'DELETE /api/lab/listings/1': () => {
        removed++
        return { body: { ...LAB_LISTINGS[0], status: 'removed' } }
      },
      'GET /api/lab/garments/available': { body: [NINE_PX1] },
      'POST /api/lab/listings': (init) => {
        created = JSON.parse(String(init.body))
        return { status: 201, body: { ...LAB_LISTINGS[0], garment_id: 'RF-0154' } }
      },
    })
    return { patches, removed: () => removed, created: () => created }
  }

  it('counters, hide/show and the sold row', async () => {
    const { patches } = setup()
    signedInAs(ADMIN)
    renderAt(<AppRoutes />, '/lab/market')
    const user = userEvent.setup()
    expect(await screen.findByText('Sold, payout split recorded')).toBeInTheDocument()
    const counter = screen.getAllByText('Live').find((el) => el.previousSibling)!
    expect(counter.previousSibling).toHaveTextContent('1')
    await user.click(screen.getByRole('button', { name: 'Hide Flannel cushion cover' }))
    await waitFor(() => expect(patches).toEqual([{ status: 'hidden' }]))
    expect(toasts()).toContain('RF-0138 hidden from buyers.')
    expect(screen.getByRole('button', { name: 'Show Corduroy pencil roll' })).toBeInTheDocument()
  })

  it('remove takes two clicks', async () => {
    const { removed } = setup()
    signedInAs(ADMIN)
    renderAt(<AppRoutes />, '/lab/market')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Remove Flannel cushion cover' }))
    expect(removed()).toBe(0)
    await user.click(screen.getByRole('button', { name: 'Confirm removing Flannel cushion cover' }))
    await waitFor(() => expect(removed()).toBe(1))
    expect(toasts()).toContain('RF-0138 removed. The maker is told and the item returns to them.')
  })

  it('the Lab edits a price inline', async () => {
    const { patches } = setup()
    signedInAs(ADMIN)
    renderAt(<AppRoutes />, '/lab/market')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Edit price of Flannel cushion cover' }))
    const input = screen.getByLabelText('Price in euros')
    await user.clear(input)
    await user.type(input, '12')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(patches).toEqual([{ price_cents: 1200 }]))
    expect(toasts()).toContain('RF-0138 is now €12.')
  })

  it('adds a Lab-made product from an available garment', async () => {
    const { created } = setup()
    signedInAs(ADMIN)
    renderAt(<AppRoutes />, '/lab/market')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Add Lab-made product' }))
    const form = await screen.findByRole('form', { name: 'Add a Lab-made product' })
    await user.type(within(form).getByLabelText('Product name'), 'Denim patchwork tote')
    await user.click(within(form).getByRole('button', { name: 'Publish to the marketplace' }))
    await waitFor(() =>
      expect(created()).toEqual({ garment_id: 'RF-0154', title: 'Denim patchwork tote', category: 'Bags', price_cents: 1500 }),
    )
    expect(toasts()).toContain('RF-0154 published. Buyers see it with a "Just listed" tag.')
    expect(screen.queryByRole('button', { name: /Add photo/ })).toBeNull()
  })
})
