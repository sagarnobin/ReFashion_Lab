import type { GuideOptionOut, ProfileEntry } from '../api/types'

/** Route A question options: rulebook keys → the words on screen (tech design, Intake). */
export const GOALS = {
  home: 'Something for home',
  bag_accessory: 'A bag or accessory',
  wear_again: 'Wear it again (re-styled)',
  surprise: 'Surprise me',
} as const
export const MEMBER_TOOLS = {
  scissors: 'Scissors',
  needle_thread: 'Needle and thread',
  sewing_machine: 'Sewing machine',
  iron: 'Iron',
  fabric_glue: 'Fabric glue',
  safety_pins: 'Safety pins',
} as const
export const SKILLS = { first_time: 'First time', some: 'Some sewing', confident: 'Confident' } as const
export const TIMES = { under_1h: 'Under 1 h', afternoon: 'An afternoon', weekend: 'A weekend' } as const

export type Goal = keyof typeof GOALS
export type MemberTool = keyof typeof MEMBER_TOOLS
export type Skill = keyof typeof SKILLS
export type Time = keyof typeof TIMES

/** The station kit the Lab lends (rulebook loader STATION_KIT). */
const KIT: Record<string, string> = {
  pins: 'Pins',
  chalk: 'Chalk',
  tape_measure: 'Tape measure',
  thimble: 'Thimble',
  seam_ripper: 'Seam ripper',
  seam_ripper_or_small_scissors: 'Seam ripper or small scissors',
}

export function toolName(key: string): string {
  return (MEMBER_TOOLS as Record<string, string>)[key] ?? KIT[key] ?? humanize(key)
}

/** "v1" or "1" → "rulebook v1". */
export function rulebookText(version: string): string {
  return `rulebook v${version.replace(/^v/i, '')}`
}

const PROFILE_WORDS: Record<string, string> = {
  hole_tear: 'hole or tear',
  broken_fastener: 'broken zip or button',
  pilled_stretched: 'pilled or stretched',
  doesnt_fit: "doesn't fit",
  knees_lower_legs: 'knees / lower legs',
  sleeves_elbows: 'sleeves / elbows',
  tshirt: 't-shirt',
  dress_skirt: 'dress / skirt',
  flat_piece: 'flat piece',
}

/** A rulebook profile value in the readout's words ("hole_tear" → "hole or tear"). */
export function profileWord(key: string): string {
  return PROFILE_WORDS[key] ?? key.replace(/_/g, ' ')
}

export function humanize(key: string): string {
  const s = key.replace(/_/g, ' ')
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export function aboutTime(minutes: number): string {
  if (minutes < 60) return `About ${minutes} min`
  const h = Math.round((minutes / 60) * 2) / 2
  return `About ${h} h`
}

export const LEVEL = { beginner: 'Beginner', intermediate: 'Some sewing', confident: 'Confident' } as const

/** The short tool chip on an option card: "No machine" reads better than a list. */
export function toolChip(o: GuideOptionOut): string {
  if (o.tools.includes('sewing_machine')) return 'Sewing machine'
  if (o.tools.includes('needle_thread')) return 'Hand sewing'
  return 'No sewing'
}

/** A Route A item still being made (or returned to fix): its row continues the guided steps. */
export function isGuided(e: ProfileEntry): boolean {
  return (
    e.kind === 'item' && e.route === 'diy' && !e.kept && (e.status === 'making' || e.status === 'returned') && Boolean(e.guide_steps)
  )
}
