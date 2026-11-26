import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query'
import { toast } from '../state/toasts'
import { ApiError } from './errors'

declare module '@tanstack/react-query' {
  interface Register {
    mutationMeta: { silentError?: boolean }
    queryMeta: { silentError?: boolean }
  }
}

function skip(err: unknown): boolean {
  // 401 already signed the user out; the sign-in page explains why.
  return err instanceof ApiError && err.status === 401
}

export function makeQueryClient(): QueryClient {
  const client: QueryClient = new QueryClient({
    defaultOptions: {
      queries: {
        refetchOnWindowFocus: true,
        // A 4xx won't fix itself; a network blip or 5xx gets one more try.
        retry: (count, err) => count < 1 && !(err instanceof ApiError && err.status >= 400 && err.status < 500),
      },
      mutations: { retry: false },
    },
    // Loading failed → toast with Retry (CLAUDE.md: "error = toast with retry").
    queryCache: new QueryCache({
      onError: (err, query) => {
        if (query.meta?.silentError || skip(err)) return
        toast.error(err.message || "Couldn't load this", {
          retry: () => void client.refetchQueries({ queryKey: query.queryKey, exact: true }),
        })
      },
    }),
    mutationCache: new MutationCache({
      onError: (err, _vars, _ctx, mutation) => {
        if (mutation.meta?.silentError || skip(err)) return
        toast.error(err.message || 'Something went wrong')
      },
    }),
  })
  return client
}

export const queryClient = makeQueryClient()
