import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { AppRoutes } from '../../routes/AppRoutes'
import { useGarmentDraft } from '../../state/garmentDraft'
import { challenge, dropOff, entry, LISTINGS } from '../../test/fixtures'
import { mockFetch, NOORA, renderAt, signedInAs } from '../../test/helpers'

const where = () => screen.getByTestId('location').textContent
const photo = () => new File(['\xff\xd8\xff fake'], 'jeans.jpg', { type: 'image/jpeg' })

function routes(extra: Record<string, unknown> = {}) {
  const calls: string[] = []
  const spy = mockFetch({
    'GET /api/me/items': { body: [entry(), entry({ kind: 'drop_off', id: null, code: '4K7Q', title: 'Flannel shirt', status: 'drop_off', route: 'lab', role: 'donor', garment_id: 'RF-0159' })] },
    'GET /api/challenges': { body: [challenge(), challenge({ id: 'CH-030' })] },
    'GET /api/listings': { body: LISTINGS },
    'POST /api/garments': (init) => {
      calls.push('garments')
      const form = init.body as FormData
      return { status: 201, body: { id: 'RF-0162', type: form.get('type'), issues: form.getAll('issues') } }
    },
    'POST /api/items': (init) => {
      calls.push('items:' + String(init.body))
      return { status: 201, body: { drop_off: dropOff({ code: 'QKPP', garment_id: 'RF-0162' }) } }
    },
    ...(extra as object),
  })
  return { calls, spy }
}

describe('Home', () => {
  it('renders the routes and live counts', async () => {
    routes()
    signedInAs(NOORA)
    renderAt(<AppRoutes />, '/')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent("Got clothes you don't wear any more?")
    expect(await screen.findByText('2 open challenges on the board')).toBeInTheDocument()
    expect(screen.getByText(/Totes, cushions, aprons and more, from €5\./)).toBeInTheDocument()
    expect(await screen.findByText('Making it yourself, step 3 of 7')).toBeInTheDocument()
    expect(screen.getByText('Handed to the Lab, code DROP 4K7Q')).toBeInTheDocument()
  })

  it('asks the design intake; "where, and how big?" only after a hole, tear or stain', async () => {
    routes()
    signedInAs(NOORA)
    renderAt(<AppRoutes />, '/')
    const user = userEvent.setup()
    for (const group of ['Garment type', 'Main fabric', 'Size', 'Condition', 'Issues', 'Where', 'How big'])
      expect(screen.getByRole('group', { name: group })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Towel, bedding or curtain' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Not sure' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Hole or tear' })) // off again
    expect(screen.queryByRole('group', { name: 'Where' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Stain' }))
    expect(screen.getByRole('group', { name: 'How big' })).toBeInTheDocument()
  })

  it('Route A uploads the garment with the full intake and opens its options page', async () => {
    let form: FormData | null = null
    const { calls } = routes({
      'POST /api/garments': (init: RequestInit) => {
        form = init.body as FormData
        calls.push('garments')
        return { status: 201, body: { id: 'RF-0162' } }
      },
    })
    signedInAs(NOORA)
    renderAt(<AppRoutes />, '/')
    const user = userEvent.setup()
    const a = screen.getByRole('article', { name: 'Route A: Make it yourself' })
    await user.click(within(a).getByRole('button', { name: 'Scan and get steps' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Add a photo first')
    await user.upload(screen.getByLabelText('Garment photo'), photo())
    await user.click(screen.getByRole('button', { name: 'Medium (palm)' }))
    await user.click(within(a).getByRole('button', { name: 'Scan and get steps' }))
    await waitFor(() => expect(where()).toBe('/scan/RF-0162'))
    expect(calls).toEqual(['garments'])
    const f = form as unknown as FormData
    expect(f.get('type')).toBe('Jeans')
    expect(f.get('fabric')).toBe('Denim')
    expect(f.get('size')).toBe('Adult L–XL')
    expect(f.get('condition')).toBe('Damaged')
    expect(f.getAll('where')).toEqual(['Knees / lower legs'])
    expect(f.get('damage_size')).toBe('Medium (palm)')
    expect(f.get('price_cents')).toBeNull()
  })

  it('Route B and C need a photo first', async () => {
    const { calls } = routes()
    signedInAs(NOORA)
    renderAt(<AppRoutes />, '/')
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Get a drop-off code' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Add a photo first')
    await user.click(screen.getByRole('button', { name: 'Post a challenge' }))
    expect(calls).toEqual([])
    expect(where()).toBe('/')
  })

  it('Route B uploads the garment, gets a code and opens the drop-off page', async () => {
    const { calls } = routes({ 'GET /api/me/drop-offs/QKPP': { body: dropOff({ code: 'QKPP', garment_id: 'RF-0162' }) } })
    signedInAs(NOORA)
    renderAt(<AppRoutes />, '/')
    const user = userEvent.setup()
    await user.upload(screen.getByLabelText('Garment photo'), photo())
    await user.click(screen.getByRole('button', { name: 'Shirt' }))
    await user.click(screen.getByRole('button', { name: 'Stain' }))
    await user.click(screen.getByRole('button', { name: 'Get a drop-off code' }))
    await waitFor(() => expect(where()).toBe('/drop-off/QKPP'))
    expect(calls[0]).toBe('garments')
    expect(JSON.parse(calls[1]!.slice('items:'.length))).toEqual({ garment_id: 'RF-0162', route: 'lab' })
    expect(await screen.findByText('QKPP')).toBeInTheDocument()
  })

  it('Route C keeps the garment as a draft and opens the challenge form (no upload yet)', async () => {
    const { calls } = routes()
    signedInAs(NOORA)
    renderAt(<AppRoutes />, '/')
    const user = userEvent.setup()
    await user.upload(screen.getByLabelText('Garment photo'), photo())
    await user.type(screen.getByPlaceholderText('e.g. Size 32, hole at the left knee'), 'Size L')
    await user.click(screen.getByRole('button', { name: 'Post a challenge' }))
    await waitFor(() => expect(where()).toBe('/challenge/new'))
    expect(calls).toEqual([])
    expect(useGarmentDraft.getState().draft).toMatchObject({ type: 'Jeans', fabric: 'Denim', size: 'Adult L–XL', issues: ['Hole or tear'], note: 'Size L' })
  })
})
