import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { eur } from '../lib/money'
import { useCart } from '../state/cart'
import { garmentForm, type GarmentDraft, type GarmentIntake } from '../state/garmentDraft'
import { toast } from '../state/toasts'
import { api } from './client'
import { ApiError } from './errors'
import type {
  ChallengeOut,
  DropOffOut,
  EarningsOut,
  GarmentOut,
  ListingOut,
  OrderOut,
  ProfileEntry,
} from './types'

// Routes B and C always answer with a drop-off (Route A uses its own hook in guideHooks.ts).
type ItemCreateOut = { drop_off: DropOffOut }
type Upload = Pick<GarmentDraft, 'photo'> & Partial<GarmentIntake>
type PayoutOut = { id: number; amount_cents: number; status: string }

export const keys = {
  myItems: ['me', 'items'] as const,
  earnings: ['me', 'earnings'] as const,
  claims: ['me', 'claims'] as const,
  board: (level: string, noMachine: boolean) => ['board', level, noMachine] as const,
  listings: (madeBy: string, category: string) => ['listings', madeBy, category] as const,
  dropOff: (code: string) => ['drop-off', code] as const,
}

function qs(params: Record<string, string | boolean | undefined>): string {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '' && v !== false) p.set(k, String(v))
  const s = p.toString()
  return s ? `?${s}` : ''
}

// ---------------------------------------------------------------- queries

export const useMyItems = () => useQuery({ queryKey: keys.myItems, queryFn: () => api.get<ProfileEntry[]>('/api/me/items') })

export const useEarnings = () => useQuery({ queryKey: keys.earnings, queryFn: () => api.get<EarningsOut>('/api/me/earnings') })

export const useMyClaims = () => useQuery({ queryKey: keys.claims, queryFn: () => api.get<ChallengeOut[]>('/api/me/claims') })

export const useBoard = (level = '', noMachine = false) =>
  useQuery({
    queryKey: keys.board(level, noMachine),
    queryFn: () => api.get<ChallengeOut[]>(`/api/challenges${qs({ level, no_machine: noMachine })}`),
  })

export const useListings = (madeBy = '', category = '') =>
  useQuery({
    queryKey: keys.listings(madeBy, category),
    queryFn: () => api.get<ListingOut[]>(`/api/listings${qs({ made_by: madeBy, category })}`),
  })

export const useDropOff = (code: string) =>
  useQuery({
    queryKey: keys.dropOff(code),
    queryFn: () => api.get<DropOffOut>(`/api/me/drop-offs/${encodeURIComponent(code)}`),
    // Moves on by itself when the Lab desk scans the code.
    refetchInterval: (q) => (q.state.data?.status === 'waiting' ? 15_000 : false),
    meta: { silentError: true }, // a 404 is shown as "not found" on the page
  })

// ---------------------------------------------------------------- mutations

export async function uploadGarment(d: Upload): Promise<GarmentOut> {
  return api.post<GarmentOut>('/api/garments', garmentForm(d))
}

/** Route B for a garment already uploaded (from the Route A options page). */
export function useHandToLab() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (garmentId: string) => api.post<ItemCreateOut>('/api/items', { garment_id: garmentId, route: 'lab' }),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: keys.myItems })
      toast.success(`Drop-off code ${res.drop_off.code} is ready`)
    },
  })
}

/** Route B: upload, then ask for a drop-off code. */
export function useGiveToLab() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (d: Upload) => {
      const g = await uploadGarment(d)
      return api.post<ItemCreateOut>('/api/items', { garment_id: g.id, route: 'lab' })
    },
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: keys.myItems })
      toast.success(`Drop-off code ${res.drop_off.code} is ready`)
    },
  })
}

export type ChallengePost = {
  title: string
  project: string
  level: 'Easy' | 'Medium' | 'Advanced'
  tools: string[]
  notes: string
}

/** Route C: upload, then post the challenge (it goes live when the Lab receives the garment). */
export function usePostChallenge() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ draft, garmentId, post }: { draft?: GarmentDraft; garmentId?: string; post: ChallengePost }) => {
      const id = garmentId ?? (await uploadGarment(draft!)).id
      return api.post<ItemCreateOut>('/api/items', { garment_id: id, route: 'challenge', ...post })
    },
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: keys.myItems })
      toast.success(`${res.drop_off.challenge_id} created. Bring the garment to the station.`)
    },
  })
}

export function useClaim() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api.post<ChallengeOut>(`/api/challenges/${id}/claim`),
    onSuccess: (ch) => {
      void qc.invalidateQueries({ queryKey: ['board'] })
      void qc.invalidateQueries({ queryKey: keys.claims })
      void qc.invalidateQueries({ queryKey: keys.myItems })
      toast.success(`${ch.id} claimed. Collect the material from the station within 3 days.`)
    },
  })
}

export function useSubmitChallenge() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api.post<ProfileEntry>(`/api/challenges/${id}/submit`),
    onSuccess: (_e, id) => {
      void qc.invalidateQueries({ queryKey: keys.claims })
      void qc.invalidateQueries({ queryKey: ['board'] })
      void qc.invalidateQueries({ queryKey: keys.myItems })
      toast.success(`${id} sent to the Lab for checking`)
    },
  })
}

export function useSubmitItem() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (itemId: number) => api.post<ProfileEntry>(`/api/items/${itemId}/submit`),
    onSuccess: (entry) => {
      void qc.invalidateQueries({ queryKey: keys.myItems })
      void qc.invalidateQueries({ queryKey: keys.earnings })
      toast.success(`${entry.title} sent back to the Lab for checking`)
    },
  })
}

export function useCheckout() {
  const qc = useQueryClient()
  return useMutation({
    meta: { silentError: true }, // handled below: unavailable pieces leave the cart
    mutationFn: (body: { listing_ids: number[]; delivery: 'pickup' | 'post' }) => api.post<OrderOut>('/api/orders', body),
    onSuccess: () => {
      useCart.getState().clear()
      void qc.invalidateQueries({ queryKey: ['listings'] })
    },
    onError: (err) => {
      if (err instanceof ApiError && err.status === 409) {
        const gone = (err.detail as { listing_ids?: number[] } | null)?.listing_ids ?? []
        gone.forEach((id) => useCart.getState().remove(id))
        void qc.invalidateQueries({ queryKey: ['listings'] })
        toast.error(`${err.message}. ${gone.length === 1 ? 'It was' : 'They were'} removed from your cart.`)
        return
      }
      if (err instanceof ApiError && err.status === 401) return
      toast.error(err.message || 'Payment failed. Nothing was charged.')
    },
  })
}

export function useRequestPayout() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => api.post<PayoutOut>('/api/me/payouts'),
    onSuccess: (p) => {
      void qc.invalidateQueries({ queryKey: keys.earnings })
      toast.success(`Payout of ${eur(p.amount_cents)} requested`)
    },
  })
}
