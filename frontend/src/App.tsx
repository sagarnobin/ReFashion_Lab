import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { api } from './api/client'
import type { User } from './api/types'
import { Toaster } from './components/Toaster'
import { WakingScreen } from './components/WakingScreen'
import { AppRoutes } from './routes/AppRoutes'
import { useSession } from './state/session'

/**
 * First load only: restore a stored session with /api/auth/me, or check /api/health when signed out,
 * showing "Waking the station…" until the API answers (the free server can be asleep).
 */
export default function App() {
  const status = useSession((s) => s.status)
  const restored = useSession((s) => s.restored)
  const [booted, setBooted] = useState(false)
  const [hadToken] = useState(() => status === 'unknown')

  const boot = useQuery({
    queryKey: ['boot'],
    queryFn: (): Promise<User | { status: string }> =>
      hadToken ? api.get<User>('/api/auth/me') : api.get<{ status: string }>('/api/health'),
    enabled: !booted,
    staleTime: Infinity,
    gcTime: 0,
    meta: { silentError: true }, // the waking screen shows this failure itself
  })

  useEffect(() => {
    if (booted) return
    if (boot.isSuccess) {
      if (hadToken && useSession.getState().status === 'unknown') restored(boot.data as User)
      setBooted(true)
    } else if (boot.isError && useSession.getState().status === 'signed_out') {
      // /me answered 401: the stored token was stale; the client already signed out.
      setBooted(true)
    }
  }, [booted, boot.isSuccess, boot.isError, boot.data, hadToken, restored])

  if (!booted) {
    return (
      <>
        <WakingScreen failed={boot.isError} onRetry={() => boot.refetch()} retrying={boot.isFetching} />
        <Toaster />
      </>
    )
  }

  return (
    <>
      <AppRoutes />
      <Toaster />
    </>
  )
}
