import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { eur } from '../lib/money'
import { toast } from '../state/toasts'
import { api } from './client'
import type {
  AvailableGarmentOut,
  ChallengeOut,
  DropOffOut,
  LabListingOut,
  LabPayoutOut,
  OverviewOut,
  QCItemOut,
  QCOut,
  QCStatsOut,
  ReceiveOut,
  ResetOut,
} from './types'

export type Period = 'today' | 'week' | 'all'

// Every Lab query lives under ['lab', …], so any Lab change refreshes the pipeline, counters and lists.
export const labKeys = {
  all: ['lab'] as const,
  overview: (p: Period) => ['lab', 'overview', p] as const,
  dropOffs: ['lab', 'drop-offs'] as const,
  payouts: ['lab', 'payouts'] as const,
  qc: ['lab', 'qc'] as const,
  qcStats: ['lab', 'qc-stats'] as const,
  challenges: ['lab', 'challenges'] as const,
  listings: ['lab', 'listings'] as const,
  available: (f: 'challenge' | 'listing') => ['lab', 'available', f] as const,
}

function useLabMutation<TVars, TData>(fn: (v: TVars) => Promise<TData>, onDone: (data: TData, vars: TVars) => void) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: (data, vars) => {
      // Lab changes show up on member screens too (board, marketplace).
      void qc.invalidateQueries({ queryKey: labKeys.all })
      void qc.invalidateQueries({ queryKey: ['board'] })
      void qc.invalidateQueries({ queryKey: ['listings'] })
      onDone(data, vars)
    },
  })
}

// ---------------------------------------------------------------- queries

export const useOverview = (period: Period) =>
  useQuery({ queryKey: labKeys.overview(period), queryFn: () => api.get<OverviewOut>(`/api/lab/overview?period=${period}`) })

export const useLabDropOffs = () =>
  useQuery({ queryKey: labKeys.dropOffs, queryFn: () => api.get<DropOffOut[]>('/api/lab/drop-offs') })

export const usePayoutRequests = () =>
  useQuery({ queryKey: labKeys.payouts, queryFn: () => api.get<LabPayoutOut[]>('/api/lab/payouts?status=requested') })

export const useQCQueue = () => useQuery({ queryKey: labKeys.qc, queryFn: () => api.get<QCItemOut[]>('/api/lab/qc') })

export const useQCStats = () =>
  useQuery({ queryKey: labKeys.qcStats, queryFn: () => api.get<QCStatsOut>('/api/lab/qc/stats') })

export const useLabChallenges = () =>
  useQuery({ queryKey: labKeys.challenges, queryFn: () => api.get<ChallengeOut[]>('/api/lab/challenges') })

export const useLabListings = () =>
  useQuery({ queryKey: labKeys.listings, queryFn: () => api.get<LabListingOut[]>('/api/lab/listings') })

export const useAvailableGarments = (purpose: 'challenge' | 'listing', enabled = true) =>
  useQuery({
    queryKey: labKeys.available(purpose),
    queryFn: () => api.get<AvailableGarmentOut[]>(`/api/lab/garments/available?for=${purpose}`),
    enabled,
  })

// ---------------------------------------------------------------- overview

export type ReceiveBody = {
  decision: 'make' | 'challenge'
  title?: string
  level?: 'Easy' | 'Medium' | 'Advanced'
  tools?: string[]
}

export const useReceive = () =>
  useLabMutation(
    ({ code, body }: { code: string; body: ReceiveBody }) => api.post<ReceiveOut>(`/api/lab/drop-offs/${code}/receive`, body),
    (res, { code }) =>
      toast.success(
        res.challenge ? `${code} received. ${res.challenge.id} is on the board.` : `${code} received. The Lab is making it.`,
      ),
  )

export const usePayPayout = () =>
  useLabMutation(
    (p: LabPayoutOut) => api.post<LabPayoutOut>(`/api/lab/payouts/${p.id}/pay`),
    (p) => toast.success(`${eur(p.amount_cents)} paid to ${p.user_name} (simulated)`),
  )

/** The response carries session_cleared: the API client signs everyone out, including this tab. */
export const useResetDemo = () => useMutation({ mutationFn: () => api.post<ResetOut>('/api/lab/reset') })

// ---------------------------------------------------------------- quality check

export type QCBody = {
  checklist: { seams: boolean; threads: boolean; matches_guide: boolean; clean_safe: boolean }
  decision: 'approve' | 'return' | 'refine'
  feedback: string
  price_cents?: number
  category?: 'Bags' | 'Home' | 'Accessories' | 'Clothing'
}

/** QC decision; the toast names the maker ("Noora P. sees …"), or the Lab for its own pieces. */
export function useQCDecision() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ item, body }: { item: QCItemOut; body: QCBody }) => api.post<QCOut>(`/api/lab/qc/${item.item_id}`, body),
    onSuccess: (_res, { item, body }) => {
      void qc.invalidateQueries({ queryKey: labKeys.all })
      void qc.invalidateQueries({ queryKey: ['listings'] })
      const id = item.garment_id
      const lab = item.maker_name === 'the Lab'
      if (body.decision === 'approve')
        toast.success(
          lab
            ? `${id} approved. It is now in the marketplace.`
            : `${id} approved. It is now in the marketplace and ${item.maker_name} sees "Listed".`,
        )
      else if (body.decision === 'return')
        toast.success(lab ? `${id} returned to the Lab bench.` : `${id} returned. ${item.maker_name} sees your feedback in My profile.`)
      else toast.success(`${id} moved to the Lab bench for refining.`)
    },
  })
}

// ---------------------------------------------------------------- challenges

export type NewChallengeBody = {
  garment_id: string
  title: string
  level: 'Easy' | 'Medium' | 'Advanced'
  tools: string[]
}

export const useNewChallenge = () =>
  useLabMutation(
    (body: NewChallengeBody) => api.post<ChallengeOut>('/api/lab/challenges', body),
    (ch) => toast.success(`${ch.id} published. Members can claim it now.`),
  )

type ChallengeAction = 'take' | 'withdraw' | 'reopen' | 'extend'

const ACTION_TOAST: Record<ChallengeAction, (id: string) => string> = {
  take: (id) => `${id} moved to the Lab bench. Members no longer see it on the board.`,
  withdraw: (id) => `${id} withdrawn from the public board.`,
  reopen: (id) => `${id} is back on the public board.`,
  extend: (id) => `${id} extended by 7 days.`,
}

export const useChallengeAction = () =>
  useLabMutation(
    ({ id, action }: { id: string; action: ChallengeAction }) => api.post<ChallengeOut>(`/api/lab/challenges/${id}/${action}`),
    (_ch, { id, action }) => toast.success(ACTION_TOAST[action](id)),
  )

// ---------------------------------------------------------------- marketplace

export const useListingPatch = () =>
  useLabMutation(
    ({ listing, body }: { listing: LabListingOut; body: { status?: 'live' | 'hidden'; price_cents?: number } }) =>
      api.patch<LabListingOut>(`/api/lab/listings/${listing.id}`, body),
    (res, { listing, body }) => {
      if (body.price_cents !== undefined) toast.success(`${listing.garment_id} is now ${eur(res.price_cents).replace('.00', '')}.`)
      else if (body.status === 'hidden') toast.success(`${listing.garment_id} hidden from buyers.`)
      else toast.success(`${listing.garment_id} is live again.`)
    },
  )

export const useListingRemove = () =>
  useLabMutation(
    (listing: LabListingOut) => api.del<LabListingOut>(`/api/lab/listings/${listing.id}`),
    (_res, listing) =>
      toast.success(
        listing.made_by === 'lab'
          ? `${listing.garment_id} removed from the marketplace.`
          : `${listing.garment_id} removed. The maker is told and the item returns to them.`,
      ),
  )

export type LabListingBody = {
  garment_id: string
  title: string
  category: 'Bags' | 'Home' | 'Accessories' | 'Clothing'
  price_cents: number
}

export const useLabListingCreate = () =>
  useLabMutation(
    (body: LabListingBody) => api.post<LabListingOut>('/api/lab/listings', body),
    (l) => toast.success(`${l.garment_id} published. Buyers see it with a "Just listed" tag.`),
  )
