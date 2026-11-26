import { create } from 'zustand'

/** Home step 1, carried to "Post a challenge" so the garment is only uploaded when the post is sent. */
export type GarmentDraft = {
  photo: File
  previewUrl: string
  type: string
  issues: string[]
  note: string
}

type DraftState = {
  draft: GarmentDraft | null
  set: (d: GarmentDraft) => void
  clear: () => void
}

export const useGarmentDraft = create<DraftState>((set, get) => ({
  draft: null,
  set: (d) => set({ draft: d }),
  clear: () => {
    const old = get().draft
    if (old) URL.revokeObjectURL(old.previewUrl)
    set({ draft: null })
  },
}))

/** multipart body for POST /api/garments (no price fields: only the Lab sets prices). */
export function garmentForm(d: Pick<GarmentDraft, 'photo' | 'type' | 'issues' | 'note'>): FormData {
  const form = new FormData()
  form.append('photo', d.photo)
  form.append('type', d.type)
  for (const issue of d.issues) form.append('issues', issue)
  if (d.note.trim()) form.append('note', d.note.trim())
  return form
}
