import type { LabListingOut, OverviewOut, QCItemOut } from '../api/types'
import { challenge, dropOff, listing } from './fixtures'

export const OVERVIEW: OverviewOut = {
  period: 'week',
  sales_cents: 14200,
  orders: 11,
  lab_share_cents: 6140,
  fee_cents: 1100,
  owed_to_members_cents: 2460,
  payout_requests: 1,
  garments_received: 9,
  pipeline: { drop_offs_waiting: 2, being_made: 2, open_challenges: 5, waiting_qc: 5, listed: 5, sold: 12 },
  products: [{ title: 'Jeans-leg tote', made_by: 'Lab and makers', sold: 4, revenue_cents: 5600, lab_cents: 2240 }],
}

export const DROPS = [
  dropOff(),
  dropOff({ code: '7RM2', garment_id: 'RF-0156', route: 'challenge', challenge_id: 'CH-032', donor_name: 'Mari S.' }),
  dropOff({ code: '9PX1', garment_id: 'RF-0154', garment_type: 'Jeans', status: 'received', received_at: '2026-11-24T10:00:00Z', donor_name: 'Ville H.' }),
]

export function qcItem(over: Partial<QCItemOut> = {}): QCItemOut {
  return {
    item_id: 10,
    garment_id: 'RF-0161',
    title: 'Jeans-leg tote',
    maker_name: 'Noora P.',
    route: 'diy',
    route_text: 'Made it yourself',
    status: 'qc_waiting',
    project_id: 'jeans_leg_tote_hand',
    suggested_price_cents: 1400,
    suggested_category: 'Bags',
    challenge_id: null,
    photo_url: null,
    swatch: 'denim',
    last_feedback: null,
    submitted_at: new Date(Date.now() - 2 * 3_600_000).toISOString(),
    ...over,
  }
}

export const CHALLENGES = [
  challenge(),
  challenge({ id: 'CH-030', title: 'T-shirts into a yarn bath mat', donor_name: 'Mari S.', swatch: 'knit' }),
  challenge({ id: 'CH-022', status: 'claimed', claimed_by_name: 'Noora P.', days_left: 9, donor_name: 'Mari S.' }),
  challenge({ id: 'CH-020', status: 'submitted', claimed_by_name: 'Aino L.', item_id: 11 }),
  challenge({ id: 'CH-018', status: 'lab' }),
]

export function labListing(over: Partial<LabListingOut> = {}): LabListingOut {
  return { ...listing(), maker_name: 'Elias R.', donor_name: 'Elias R.', ...over }
}

export const LAB_LISTINGS: LabListingOut[] = [
  labListing(),
  labListing({ id: 6, garment_id: 'RF-0121', title: 'Corduroy pencil roll', status: 'hidden', made_by: 'lab', made_by_label: 'Made by the Lab', maker_name: null }),
  labListing({ id: 7, garment_id: 'RF-0133', title: 'T-shirt yarn bath mat', status: 'sold' }),
]
