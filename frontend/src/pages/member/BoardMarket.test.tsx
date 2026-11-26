import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { AppRoutes } from '../../routes/AppRoutes'
import { useCart } from '../../state/cart'
import { useToasts } from '../../state/toasts'
import { challenge, LISTINGS } from '../../test/fixtures'
import { mockFetch, NOORA, renderAt, signedInAs } from '../../test/helpers'

describe('Challenge board', () => {
  it('filters go to the server and cards show the mockup lines', async () => {
    const seen: string[] = []
    mockFetch({
      'GET /api/challenges': (_init, url) => {
        seen.push(url.search)
        return { body: [challenge()] }
      },
      'GET /api/me/claims': { body: [] },
    })
    signedInAs(NOORA)
    renderAt(<AppRoutes />, '/challenges')
    expect(await screen.findByText('CH-031 · 12 days left')).toBeInTheDocument()
    expect(screen.getByText('€7.00')).toBeInTheDocument()
    expect(screen.getByText('No claims yet. Pick a challenge and press Claim.')).toBeInTheDocument()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Easy' }))
    await user.click(screen.getByRole('button', { name: 'No machine needed' }))
    await waitFor(() => expect(seen).toEqual(['', '?level=Easy', '?no_machine=true']))
  })

  it('claiming shows the toast and the claim', async () => {
    let claimed = false
    mockFetch({
      'GET /api/challenges': () => ({ body: [challenge(claimed ? { status: 'claimed', claimed_by_me: true, days_left: 14 } : {})] }),
      'GET /api/me/claims': () => ({ body: claimed ? [challenge({ status: 'claimed', claimed_by_me: true, days_left: 14 })] : [] }),
      'POST /api/challenges/CH-031/claim': () => {
        claimed = true
        return { body: challenge({ status: 'claimed', claimed_by_me: true, days_left: 14 }) }
      },
    })
    signedInAs(NOORA)
    renderAt(<AppRoutes />, '/challenges')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /Claim CH-031/ }))
    await waitFor(() =>
      expect(useToasts.getState().toasts.map((t) => t.message)).toContain(
        'CH-031 claimed. Collect the material from the station within 3 days.',
      ),
    )
    expect(await screen.findByText('Claimed by you')).toBeInTheDocument()
    const panel = screen.getByRole('complementary', { name: 'Your claims' })
    expect(within(panel).getByText('14 days')).toBeInTheDocument()
    expect(within(panel).getByText('Ready to collect')).toBeInTheDocument()
  })

  it('Submit for check calls the API', async () => {
    let submitted = false
    mockFetch({
      'GET /api/challenges': { body: [] },
      'GET /api/me/claims': () => ({
        body: [challenge({ status: submitted ? 'submitted' : 'claimed', claimed_by_me: true, days_left: 9 })],
      }),
      'POST /api/challenges/CH-031/submit': () => {
        submitted = true
        return { body: {} }
      },
    })
    signedInAs(NOORA)
    renderAt(<AppRoutes />, '/challenges')
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Submit for check' }))
    expect(await screen.findByText('In quality check')).toBeInTheDocument()
    expect(submitted).toBe(true)
  })
})

describe('Marketplace', () => {
  it('filters, then add to cart updates the count and the button', async () => {
    const seen: string[] = []
    mockFetch({
      'GET /api/listings': (_init, url) => {
        seen.push(url.search)
        return { body: LISTINGS }
      },
    })
    signedInAs(NOORA)
    renderAt(<AppRoutes />, '/market')
    expect(await screen.findByText('Made by Elias R.')).toBeInTheDocument()
    expect(screen.getByText(/2 pieces, each one of a kind\./)).toBeInTheDocument()
    expect(screen.getByText('Just listed')).toBeInTheDocument()
    expect(screen.getByText('From a flannel shirt · checked by the Lab')).toBeInTheDocument()

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Made by the Lab' }))
    await user.selectOptions(screen.getByLabelText('Category'), 'Bags')
    await waitFor(() => expect(seen).toContain('?made_by=lab&category=Bags'))

    await user.click(screen.getAllByRole('button', { name: /Add .* to cart/ })[0]!)
    expect(useCart.getState().ids).toHaveLength(1)
    expect(screen.getAllByRole('link', { name: 'In cart' })).toHaveLength(1)
    const toastMsg = useToasts.getState().toasts.at(-1)
    expect(toastMsg?.link).toEqual({ label: 'Go to checkout', to: '/checkout' })
  })
})
