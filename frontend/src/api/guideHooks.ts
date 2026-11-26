import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { type GarmentDraft } from '../state/garmentDraft'
import { toast } from '../state/toasts'
import { api } from './client'
import { keys, uploadGarment } from './hooks'
import type { GarmentOut, GuideOptionsOut, GuideStateOut, ProfileEntry, RouteAAnswersOut } from './types'

export type RouteAAnswers = RouteAAnswersOut

export const guideKeys = {
  answers: ['me', 'route-a-answers'] as const,
  garment: (id: string) => ['garment', id] as const,
  guide: (itemId: number) => ['guide', itemId] as const,
}

export const useGarment = (id: string, enabled = true) =>
  useQuery({
    queryKey: guideKeys.garment(id),
    queryFn: () => api.get<GarmentOut>(`/api/garments/${encodeURIComponent(id)}`),
    enabled: enabled && Boolean(id),
  })

/** The member's last Route A answers (remembered per member), or null the first time. */
export const useRouteAAnswers = () =>
  useQuery({ queryKey: guideKeys.answers, queryFn: () => api.get<RouteAAnswers | null>('/api/me/route-a-answers') })

/** Route A from Home: upload the garment, then the options page asks the four questions. */
export function useStartRouteA() {
  return useMutation({
    mutationFn: (d: Omit<GarmentDraft, 'previewUrl'>) => uploadGarment(d),
  })
}

export function useGuideOptions(garmentId: string) {
  const qc = useQueryClient()
  return useMutation({
    meta: { silentError: true }, // shown in the readout panel with a Try again button
    mutationFn: (answers: RouteAAnswers) => api.post<GuideOptionsOut>(`/api/garments/${garmentId}/guide-options`, answers),
    onSuccess: () => void qc.invalidateQueries({ queryKey: guideKeys.answers }),
  })
}

export function useStartGuide() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (b: { garment_id: string; scan_id: number; option_index: number }) =>
      api.post<{ item_id: number }>('/api/items', { ...b, route: 'diy' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.myItems })
      toast.success('Your guide is saved. You can stop and come back any time.')
    },
  })
}

export const useGuide = (itemId: number) =>
  useQuery({ queryKey: guideKeys.guide(itemId), queryFn: () => api.get<GuideStateOut>(`/api/items/${itemId}/guide`) })

export function useStepDone(itemId: number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ step, done }: { step: number; done: boolean }) =>
      done
        ? api.post<GuideStateOut>(`/api/items/${itemId}/steps/${step}/done`)
        : api.del<GuideStateOut>(`/api/items/${itemId}/steps/${step}/done`),
    onSuccess: (state, { step, done }) => {
      qc.setQueryData(guideKeys.guide(itemId), state)
      void qc.invalidateQueries({ queryKey: keys.myItems })
      toast.success(done ? `Step ${step} done` : `Step ${step} marked not done`)
    },
  })
}

export function useResultPhoto(itemId: number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (photo: File) => {
      const form = new FormData()
      form.append('photo', photo)
      return api.post<GuideStateOut>(`/api/items/${itemId}/result-photo`, form)
    },
    onSuccess: (state) => {
      qc.setQueryData(guideKeys.guide(itemId), state)
      toast.success('Photo added. The Lab sees it in the quality check.')
    },
  })
}

export function useFinish(itemId: number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (choice: 'sell' | 'keep') => api.post<ProfileEntry>(`/api/items/${itemId}/finish`, { choice }),
    onSuccess: (entry, choice) => {
      void qc.invalidateQueries({ queryKey: guideKeys.guide(itemId) })
      void qc.invalidateQueries({ queryKey: keys.myItems })
      void qc.invalidateQueries({ queryKey: keys.earnings })
      toast.success(
        choice === 'sell'
          ? `${entry.title} sent to the Lab. You earn 70% when it sells.`
          : `${entry.title} is yours to keep. Nice work.`,
      )
    },
  })
}
