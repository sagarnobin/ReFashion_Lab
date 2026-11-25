import { MutationCache, QueryClient } from '@tanstack/react-query'
import { toast } from '../state/toasts'
import { ApiError } from './errors'

declare module '@tanstack/react-query' {
  interface Register {
    mutationMeta: { silentError?: boolean }
  }
}

export function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        refetchOnWindowFocus: true,
        // A 4xx won't fix itself; a network blip or 5xx gets one more try.
        retry: (count, err) => count < 1 && !(err instanceof ApiError && err.status >= 400 && err.status < 500),
      },
      mutations: { retry: false },
    },
    mutationCache: new MutationCache({
      onError: (err, _vars, _ctx, mutation) => {
        if (mutation.meta?.silentError) return
        // 401 already signed the user out; the sign-in page explains why.
        if (err instanceof ApiError && err.status === 401) return
        toast.error(err.message || 'Something went wrong')
      },
    }),
  })
}

export const queryClient = makeQueryClient()
