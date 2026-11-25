import { create } from 'zustand'

// The cart lives in the browser until Pay now writes the order (tech design).
const KEY = 'refashion.cart'

function load(): number[] {
  try {
    const raw = sessionStorage.getItem(KEY)
    const ids = raw ? (JSON.parse(raw) as unknown) : []
    return Array.isArray(ids) ? ids.filter((x): x is number => Number.isInteger(x)) : []
  } catch {
    return []
  }
}

function save(ids: number[]): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(ids))
  } catch {
    /* memory only */
  }
}

type CartState = {
  ids: number[]
  add: (id: number) => void
  remove: (id: number) => void
  clear: () => void
}

export const useCart = create<CartState>((set, get) => ({
  ids: load(),
  add: (id) => {
    if (get().ids.includes(id)) return
    const ids = [...get().ids, id]
    save(ids)
    set({ ids })
  },
  remove: (id) => {
    const ids = get().ids.filter((x) => x !== id)
    save(ids)
    set({ ids })
  },
  clear: () => {
    save([])
    set({ ids: [] })
  },
}))
