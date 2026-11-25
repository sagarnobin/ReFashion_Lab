import { describe, expect, it, vi } from 'vitest'
import { useSession } from '../state/session'
import { mockFetch, NOORA, signedInAs } from '../test/helpers'
import { api, ApiError } from './client'
import { fieldErrors, messageFromDetail } from './errors'

describe('api client', () => {
  it('sends the Bearer token and JSON', async () => {
    signedInAs(NOORA, 'tok')
    const spy = mockFetch({ 'POST /api/orders': { status: 201, body: { id: 'OR-2041' } } })
    const res = await api.post<{ id: string }>('/api/orders', { listing_ids: [1] })
    expect(res.id).toBe('OR-2041')
    const init = spy.mock.calls[0]![1] as RequestInit
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok')
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json')
    expect(init.body).toBe('{"listing_ids":[1]}')
  })

  it('lets the browser set the multipart header for FormData', async () => {
    const spy = mockFetch({ 'POST /api/garments': { status: 201, body: {} } })
    await api.post('/api/garments', new FormData())
    const headers = (spy.mock.calls[0]![1] as RequestInit).headers as Record<string, string>
    expect(headers['Content-Type']).toBeUndefined()
  })

  it('turns FastAPI detail into a readable message', async () => {
    mockFetch({ 'POST /api/orders': { status: 409, body: { detail: { message: 'Some pieces are no longer available', listing_ids: [6] } } } })
    const err = await api.post('/api/orders', {}).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err).toMatchObject({ status: 409, message: 'Some pieces are no longer available' })
    expect((err as ApiError).detail).toEqual({ message: 'Some pieces are no longer available', listing_ids: [6] })
  })

  it('maps validation errors to fields', () => {
    const detail = [{ loc: ['body', 'password'], msg: 'String should have at least 8 characters' }]
    expect(messageFromDetail(detail, 'x')).toBe('password: String should have at least 8 characters')
    expect(fieldErrors(new ApiError(422, 'x', detail))).toEqual({ password: 'String should have at least 8 characters' })
    expect(messageFromDetail('Plain', 'x')).toBe('Plain')
    expect(messageFromDetail(null, 'fallback')).toBe('fallback')
  })

  it('a 401 on a signed-in call signs out with reason expired', async () => {
    signedInAs(NOORA)
    mockFetch({ 'GET /api/me/items': { status: 401, body: { detail: 'Your session has ended. Sign in again' } } })
    await expect(api.get('/api/me/items')).rejects.toMatchObject({ status: 401 })
    expect(useSession.getState()).toMatchObject({ status: 'signed_out', reason: 'expired', token: null })
  })

  it('a 401 on sign-in (no token) does not touch the session', async () => {
    const signOut = vi.spyOn(useSession.getState(), 'signOut')
    mockFetch({ 'POST /api/auth/login': { status: 401, body: { detail: 'Email or password is wrong' } } })
    await expect(api.post('/api/auth/login', {})).rejects.toMatchObject({ message: 'Email or password is wrong' })
    expect(signOut).not.toHaveBeenCalled()
  })

  it('session_cleared in a response signs out with reason reset', async () => {
    signedInAs({ id: 1, name: 'Lab desk', role: 'lab' })
    mockFetch({ 'POST /api/lab/reset': { body: { counts: {}, session_cleared: true } } })
    await api.post('/api/lab/reset')
    expect(useSession.getState()).toMatchObject({ status: 'signed_out', reason: 'reset' })
  })

  it('a network failure is status 0 with a friendly message', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))))
    await expect(api.get('/api/health')).rejects.toMatchObject({ status: 0, message: expect.stringContaining("isn't answering") })
  })
})
