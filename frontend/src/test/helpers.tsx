import { QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { vi } from 'vitest'
import { queryClient } from '../api/queryClient'
import type { User } from '../api/types'
import { useSession } from '../state/session'

export const NOORA: User = { id: 2, name: 'Noora P.', role: 'member' }
export const ADMIN: User = { id: 1, name: 'Lab desk', role: 'lab' }

export function signedInAs(user: User, token = 'tok-' + user.id): void {
  useSession.getState().signIn(token, user)
}

type Reply = { status?: number; body?: unknown }
type Handler = Reply | ((init: RequestInit, url: URL) => Reply)

/** Mock fetch by "METHOD /path" (query string ignored). Unknown routes answer 404. */
export function mockFetch(routes: Record<string, Handler>) {
  const spy = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input), 'http://test')
    const key = `${init.method ?? 'GET'} ${url.pathname}`
    const handler = routes[key]
    const reply =
      typeof handler === 'function' ? handler(init, url) : (handler ?? { status: 404, body: { detail: 'Not found' } })
    return new Response(reply.body === undefined ? '' : JSON.stringify(reply.body), {
      status: reply.status ?? 200,
      headers: { 'Content-Type': 'application/json' },
    })
  })
  vi.stubGlobal('fetch', spy)
  return spy
}

export function LocationProbe() {
  const loc = useLocation()
  return <div data-testid="location">{loc.pathname + loc.search}</div>
}

export function renderAt(ui: ReactElement, path: string) {
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        {ui}
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}
