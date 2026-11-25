import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'
import { queryClient } from '../api/queryClient'
import { useCart } from '../state/cart'
import { useSession } from '../state/session'
import { useToasts } from '../state/toasts'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.useRealTimers()
  sessionStorage.clear()
  queryClient.clear()
  useSession.setState({ token: null, user: null, status: 'signed_out', reason: null })
  useCart.setState({ ids: [] })
  useToasts.setState({ toasts: [] })
})
