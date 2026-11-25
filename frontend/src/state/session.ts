import { create } from 'zustand'
import { queryClient } from '../api/queryClient'
import type { Role, User } from '../api/types'
import { useCart } from './cart'
import { useToasts } from './toasts'

/** Why the user was signed out; the sign-in page shows a matching note. */
export type SignOutReason = 'user' | 'expired' | 'reset'

type SessionState = {
  token: string | null
  user: User | null
  /** unknown = a stored token is being checked with /api/auth/me */
  status: 'unknown' | 'signed_in' | 'signed_out'
  reason: SignOutReason | null
  signIn: (token: string, user: User) => void
  restored: (user: User) => void
  signOut: (reason?: SignOutReason) => void
}

// sessionStorage, not localStorage: the session ends when the tab closes (tech design).
const KEY = 'refashion.session'

function load(): string | null {
  try {
    return sessionStorage.getItem(KEY)
  } catch {
    return null
  }
}

function save(token: string | null): void {
  try {
    if (token) sessionStorage.setItem(KEY, token)
    else sessionStorage.removeItem(KEY)
  } catch {
    /* private mode: memory only */
  }
}

const initialToken = load()

export const useSession = create<SessionState>((set, get) => ({
  token: initialToken,
  user: null,
  status: initialToken ? 'unknown' : 'signed_out',
  reason: null,
  signIn: (token, user) => {
    save(token)
    set({ token, user, status: 'signed_in', reason: null })
  },
  restored: (user) => set({ user, status: 'signed_in' }),
  signOut: (reason = 'user') => {
    if (get().status === 'signed_out' && !get().token) return
    save(null)
    queryClient.clear()
    useCart.getState().clear()
    useToasts.getState().clear()
    set({ token: null, user: null, status: 'signed_out', reason })
  },
}))

export function homeFor(role: Role): string {
  return role === 'lab' ? '/lab' : '/'
}

/** Test helper: reload the store from sessionStorage as a fresh page load would. */
export function reloadSessionFromStorage(): void {
  const token = load()
  useSession.setState({ token, user: null, status: token ? 'unknown' : 'signed_out', reason: null })
}
