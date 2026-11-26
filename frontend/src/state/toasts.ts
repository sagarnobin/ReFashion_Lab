import { create } from 'zustand'

export type ToastKind = 'success' | 'error'

export type Toast = {
  id: number
  kind: ToastKind
  message: string
  retry?: () => void
  /** In-app link, e.g. "Go to checkout" after adding to the cart. */
  link?: { label: string; to: string }
}

type ToastState = {
  toasts: Toast[]
  push: (t: Omit<Toast, 'id'>) => number
  dismiss: (id: number) => void
  clear: () => void
}

export const AUTO_DISMISS_MS = 5000
const MAX_TOASTS = 3
let nextId = 1

export const useToasts = create<ToastState>((set, get) => ({
  toasts: [],
  push: (t) => {
    const id = nextId++
    set((s) => ({ toasts: [...s.toasts, { ...t, id }].slice(-MAX_TOASTS) }))
    // Errors with a Retry stay until the user acts; everything else goes away on its own.
    if (!(t.kind === 'error' && t.retry)) {
      setTimeout(() => get().dismiss(id), AUTO_DISMISS_MS)
    }
    return id
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  clear: () => set({ toasts: [] }),
}))

export const toast = {
  success: (message: string, opts: { link?: Toast['link'] } = {}) =>
    useToasts.getState().push({ kind: 'success', message, link: opts.link }),
  error: (message: string, opts: { retry?: () => void } = {}) =>
    useToasts.getState().push({ kind: 'error', message, retry: opts.retry }),
}
