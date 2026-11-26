import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { AppRoutes } from '../routes/AppRoutes'
import { useSession } from '../state/session'
import { useToasts } from '../state/toasts'
import { ADMIN, mockFetch, NOORA, renderAt } from '../test/helpers'

const where = () => screen.getByTestId('location').textContent

async function fill(email: string, password: string) {
  const user = userEvent.setup()
  await user.type(screen.getByLabelText('Email'), email)
  await user.type(screen.getByLabelText('Password'), password)
  return user
}

function loginReturns(reply: { status?: number; body: unknown }) {
  const bodies: unknown[] = []
  mockFetch({
    'GET /api/health': { body: { status: 'ok' } },
    // what Home loads after signing in
    'GET /api/me/items': { body: [] },
    'GET /api/challenges': { body: [] },
    'GET /api/listings': { body: [] },
    'POST /api/auth/login': (init) => {
      bodies.push(JSON.parse(String(init.body)))
      return reply
    },
  })
  return bodies
}

describe('sign in', () => {
  it('a member signs in and lands on Home', async () => {
    const bodies = loginReturns({ body: { access_token: 't', token_type: 'bearer', expires_in: 43200, user: NOORA } })
    renderAt(<AppRoutes />, '/signin')
    const user = await fill('noora@example.com', 'secret-pass')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    await waitFor(() => expect(where()).toBe('/'))
    expect(bodies[0]).toEqual({ email: 'noora@example.com', password: 'secret-pass', as_role: 'member' })
    expect(useSession.getState().user).toEqual(NOORA)
    expect(useToasts.getState().toasts.map((t) => t.message)).toContain('Signed in as Noora P.')
  })

  it('routes by the account role, not the tab: Lab account on the Member tab lands in the console', async () => {
    loginReturns({ body: { access_token: 't', token_type: 'bearer', expires_in: 43200, user: ADMIN } })
    renderAt(<AppRoutes />, '/signin')
    const user = await fill('lab@refashionlab.example', 'admin-pass')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    await waitFor(() => expect(where()).toBe('/lab'))
    expect(screen.getByText('LAB CONSOLE')).toBeInTheDocument()
  })

  it('follows ?next= after sign-in', async () => {
    loginReturns({ body: { access_token: 't', token_type: 'bearer', expires_in: 43200, user: NOORA } })
    renderAt(<AppRoutes />, '/signin?next=%2Fprofile')
    const user = await fill('noora@example.com', 'secret-pass')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    await waitFor(() => expect(where()).toBe('/profile'))
  })

  it('the Lab staff tab changes the heading and button, and sends as_role lab', async () => {
    const bodies = loginReturns({ status: 403, body: { detail: "This account isn't a Lab staff account" } })
    renderAt(<AppRoutes />, '/signin')
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Lab staff' }))
    expect(screen.getByRole('button', { name: 'Lab staff' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('heading', { name: 'Lab staff sign in' })).toBeInTheDocument()
    expect(screen.getByText(/there is no staff sign-up/)).toBeInTheDocument()
    expect(screen.queryByText('Create an account')).not.toBeInTheDocument()
    await fill('noora@example.com', 'secret-pass')
    await user.click(screen.getByRole('button', { name: 'Sign in to the Lab console' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "This account isn't a Lab staff account. Use the Member tab to sign in.",
    )
    expect(bodies[0]).toMatchObject({ as_role: 'lab' })
    expect(useSession.getState().status).toBe('signed_out')
  })

  it('a wrong password shows the server message inline', async () => {
    loginReturns({ status: 401, body: { detail: 'Email or password is wrong' } })
    renderAt(<AppRoutes />, '/signin')
    const user = await fill('noora@example.com', 'wrong-pass')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is wrong')
    expect(where()).toBe('/signin')
    expect(useToasts.getState().toasts).toEqual([]) // inline, not a toast
  })

  it('checks the email before sending', async () => {
    const bodies = loginReturns({ body: {} })
    renderAt(<AppRoutes />, '/signin')
    const user = await fill('not-an-email', 'x')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(screen.getByText(/Enter an email address/)).toBeInTheDocument()
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true')
    expect(bodies).toEqual([])
  })
})

describe('sign up', () => {
  function registerReturns(reply: { status?: number; body: unknown }) {
    mockFetch({ 'GET /api/health': { body: { status: 'ok' } }, 'POST /api/auth/register': reply })
  }

  it('creates a member account and lands on Home', async () => {
    registerReturns({ status: 201, body: { access_token: 't', token_type: 'bearer', expires_in: 43200, user: { id: 7, name: 'Test', role: 'member' } } })
    renderAt(<AppRoutes />, '/signup')
    expect(screen.queryByRole('button', { name: 'Lab staff' })).not.toBeInTheDocument()
    const user = userEvent.setup()
    await user.type(screen.getByLabelText('Name'), 'Test')
    await fill('test@example.com', 'long-enough')
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    await waitFor(() => expect(where()).toBe('/'))
  })

  it('a taken email shows inline', async () => {
    registerReturns({ status: 409, body: { detail: 'An account with this email already exists' } })
    renderAt(<AppRoutes />, '/signup')
    const user = userEvent.setup()
    await user.type(screen.getByLabelText('Name'), 'Noora')
    await fill('noora@example.com', 'long-enough')
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('An account with this email already exists')
  })

  it('needs 8+ characters before sending', async () => {
    registerReturns({ status: 201, body: {} })
    renderAt(<AppRoutes />, '/signup')
    const user = userEvent.setup()
    await user.type(screen.getByLabelText('Name'), 'N')
    await fill('n@example.com', 'short')
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(screen.getByText('Use at least 8 characters')).toBeInTheDocument()
  })

  it('switches between sign-in and sign-up', async () => {
    mockFetch({ 'GET /api/health': { body: { status: 'ok' } } })
    renderAt(<AppRoutes />, '/signin')
    const user = userEvent.setup()
    await user.click(screen.getByRole('link', { name: 'Create an account' }))
    expect(screen.getByRole('heading', { name: 'Create your account' })).toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: 'Sign in' }))
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
  })
})

describe('station panel', () => {
  it('shows online or offline from /api/health', async () => {
    mockFetch({ 'GET /api/health': { body: { status: 'ok' } } })
    renderAt(<AppRoutes />, '/signin')
    expect(await screen.findByText('STATION 01 ONLINE')).toBeInTheDocument()
  })
})
