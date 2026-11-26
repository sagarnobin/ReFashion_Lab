import { create } from 'zustand'

/** Home's shared intake (tech design "Intake"), stored as the labels the member tapped. */
export type GarmentIntake = {
  type: string
  fabric: string
  size: string
  condition: string
  issues: string[]
  where: string[]
  damageSize: string
  note: string
}

/** Home step 1, carried to "Post a challenge" so the garment is only uploaded when the post is sent. */
export type GarmentDraft = GarmentIntake & {
  photo: File
  previewUrl: string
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

/** Hole, tear or stain asks "where, and how big?" (tech design intake). */
export function asksWhere(issues: string[]): boolean {
  return issues.includes('Hole or tear') || issues.includes('Stain')
}

/** multipart body for POST /api/garments (no price fields: only the Lab sets prices). */
export function garmentForm(d: Pick<GarmentDraft, 'photo'> & Partial<GarmentIntake>): FormData {
  const form = new FormData()
  form.append('photo', d.photo)
  form.append('type', d.type ?? 'Other')
  if (d.fabric) form.append('fabric', d.fabric)
  if (d.size) form.append('size', d.size)
  if (d.condition) form.append('condition', d.condition)
  for (const issue of d.issues ?? []) form.append('issues', issue)
  if (asksWhere(d.issues ?? [])) {
    for (const w of d.where ?? []) form.append('where', w)
    if (d.damageSize) form.append('damage_size', d.damageSize)
  }
  if (d.note?.trim()) form.append('note', d.note.trim())
  return form
}
