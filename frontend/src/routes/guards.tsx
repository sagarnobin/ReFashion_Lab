import type { ReactNode } from 'react'
import { Navigate, useLocation, useSearchParams } from 'react-router-dom'
import type { Role } from '../api/types'
import { homeFor, useSession } from '../state/session'

/** Convenience only: the server enforces every rule again. */
export function RequireRole({ role, children }: { role: Role; children: ReactNode }) {
  const { status, user, reason } = useSession()
  const location = useLocation()

  if (status !== 'signed_in' || !user) {
    const params = new URLSearchParams()
    const next = location.pathname + location.search
    if (next !== '/' && next !== '/lab') params.set('next', next)
    if (reason && reason !== 'user') params.set('reason', reason)
    const qs = params.toString()
    return <Navigate to={`/signin${qs ? `?${qs}` : ''}`} replace />
  }
  if (user.role !== role) {
    return <Navigate to={homeFor(user.role)} replace />
  }
  return <>{children}</>
}

export function PublicOnly({ children }: { children: ReactNode }) {
  const { status, user } = useSession()
  const [params] = useSearchParams()
  // Same target as the sign-in page uses, so the two never race each other.
  if (status === 'signed_in' && user) return <Navigate to={safeNext(params.get('next'), user.role)} replace />
  return <>{children}</>
}

/** Only follow ?next= when it is an in-app path that belongs to the signed-in role. */
export function safeNext(next: string | null, role: Role): string {
  if (!next || !next.startsWith('/') || next.startsWith('//')) return homeFor(role)
  const isLabPath = next === '/lab' || next.startsWith('/lab/')
  if (isLabPath !== (role === 'lab')) return homeFor(role)
  return next
}
