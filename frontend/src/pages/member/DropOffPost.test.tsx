import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { AppRoutes } from '../../routes/AppRoutes'
import { useGarmentDraft } from '../../state/garmentDraft'
import { dropOff } from '../../test/fixtures'
import { mockFetch, NOORA, renderAt, signedInAs } from '../../test/helpers'

const where = () => screen.getByTestId('location').textContent

describe('Drop-off page', () => {
  it('shows the code, validity and the first stage done', async () => {
    mockFetch({ 'GET /api/me/drop-offs/4K7Q': { body: dropOff() } })
    signedInAs(NOORA)
    renderAt(<AppRoutes />, '/drop-off/4K7Q')
    expect(await screen.findByRole('heading', { name: 'Bring your flannel shirt to the station' })).toBeInTheDocument()
    expect(screen.getByText('4K7Q')).toBeInTheDocument()
    expect(screen.getByText('item RF-0159 · flannel shirt · valid 7 days')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'QR code for drop-off 4K7Q' })).toBeInTheDocument()
    const stages = screen.getAllByRole('listitem').map((li) => li.textContent)
    expect(stages[0]).toMatch(/^DONE/)
    expect(stages[1]).toMatch(/^NEXT/)
    expect(stages[2]).toMatch(/^LATER/)
    expect(screen.queryByText(/Mark as dropped off/)).toBeNull()
  })

  it('moves on once the Lab has received it', async () => {
    mockFetch({ 'GET /api/me/drop-offs/4K7Q': { body: dropOff({ status: 'received' }) } })
    signedInAs(NOORA)
    renderAt(<AppRoutes />, '/drop-off/4K7Q')
    expect(await screen.findByRole('heading', { name: 'Your flannel shirt is at the station' })).toBeInTheDocument()
    const stages = screen.getAllByRole('listitem').map((li) => li.textContent)
    expect(stages[1]).toMatch(/^DONE/)
    expect(stages[2]).toMatch(/^NEXT/)
  })

  it('an unknown code says so', async () => {
    mockFetch({ 'GET /api/me/drop-offs/ZZZZ': { status: 404, body: { detail: 'Drop-off not found' } } })
    signedInAs(NOORA)
    renderAt(<AppRoutes />, '/drop-off/zzzz')
    expect(await screen.findByRole('heading', { name: 'We could not find that drop-off code' })).toBeInTheDocument()
  })
})

describe('Post a challenge', () => {
  function withDraft() {
    useGarmentDraft.getState().set({
      photo: new File(['x'], 'shirt.jpg', { type: 'image/jpeg' }),
      previewUrl: 'blob:test/preview',
      type: 'Shirt',
      fabric: 'Flannel',
      size: 'Adult L–XL',
      condition: 'Worn',
      issues: ['Stain'],
      where: ['Sleeves / elbows'],
      damageSize: 'Small (coin)',
      note: 'Size L, small stain on the cuff',
    })
  }

  it('without a garment it goes back to Home and asks for a photo', async () => {
    mockFetch({})
    signedInAs(NOORA)
    renderAt(<AppRoutes />, '/challenge/new')
    await waitFor(() => expect(where()).toBe('/'))
    expect(screen.getByRole('alert')).toHaveTextContent('Add a photo first')
  })

  it('the preview follows the form', async () => {
    mockFetch({})
    signedInAs(NOORA)
    withDraft()
    renderAt(<AppRoutes />, '/challenge/new')
    const title = screen.getByLabelText('Title')
    expect(title).toHaveValue('Shirt into cushion covers')
    expect(screen.getByLabelText('Notes for the maker')).toHaveValue('Size L, small stain on the cuff')
    const user = userEvent.setup()
    await user.clear(title)
    await user.type(title, 'Shirt into a tote')
    expect(screen.getByText('Shirt into a tote', { selector: 'strong' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Sewing machine' }))
    expect(screen.getByText('Any tools')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Easy' }))
    expect(screen.getByRole('button', { name: 'Easy' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('posting uploads, creates the challenge and shows the code', async () => {
    const bodies: unknown[] = []
    mockFetch({
      'POST /api/garments': { status: 201, body: { id: 'RF-0162' } },
      'POST /api/items': (init) => {
        bodies.push(JSON.parse(String(init.body)))
        return {
          status: 201,
          body: { drop_off: dropOff({ code: '7RM2', route: 'challenge', challenge_id: 'CH-033', garment_type: 'Shirt' }) },
        }
      },
    })
    signedInAs(NOORA)
    withDraft()
    renderAt(<AppRoutes />, '/challenge/new')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Post challenge' }))
    expect(await screen.findByText('CH-033 CREATED · WAITING FOR DROP-OFF')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Almost live. Bring the shirt to the station.' })).toBeInTheDocument()
    expect(screen.getByText('7RM2')).toBeInTheDocument()
    expect(bodies[0]).toEqual({
      garment_id: 'RF-0162',
      route: 'challenge',
      title: 'Shirt into cushion covers',
      project: 'Envelope cushion cover',
      level: 'Medium',
      tools: ['Sewing machine'],
      notes: 'Size L, small stain on the cuff',
    })
    expect(Object.keys(bodies[0] as object).some((k) => k.includes('price'))).toBe(false)
    expect(useGarmentDraft.getState().draft).toBeNull()
    // Regression: clearing the draft must not bounce the user back to Home.
    await new Promise((r) => setTimeout(r, 50))
    expect(where()).toBe('/challenge/new')
    expect(screen.getByText('CH-033 CREATED · WAITING FOR DROP-OFF')).toBeInTheDocument()
  })

  it('an empty title is caught before sending', async () => {
    const spy = mockFetch({})
    signedInAs(NOORA)
    withDraft()
    renderAt(<AppRoutes />, '/challenge/new')
    const user = userEvent.setup()
    await user.clear(screen.getByLabelText('Title'))
    await user.click(screen.getByRole('button', { name: 'Post challenge' }))
    expect(screen.getByText('Give the challenge a title')).toBeInTheDocument()
    expect(spy).not.toHaveBeenCalled()
  })
})
