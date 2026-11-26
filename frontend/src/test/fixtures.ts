import type { ChallengeOut, DropOffOut, EarningsOut, ListingOut, ProfileEntry } from '../api/types'

const NOW = '2026-11-26T10:00:00Z'

export function trail(at: number, returned = false): ProfileEntry['trail'] {
  const keys = ['started', 'made', 'check', 'listed', 'sold'] as const
  const labels = ['Started', 'Made', returned ? 'Returned with feedback' : 'In quality check', 'Listed in the marketplace', 'Sold']
  return keys.map((key, i) => ({ key, label: labels[i]!, at: i <= at ? `2026-11-${18 + i}T09:00:00Z` : null }))
}

export function entry(over: Partial<ProfileEntry> = {}): ProfileEntry {
  return {
    kind: 'item',
    id: 15,
    garment_id: 'RF-0157',
    code: null,
    title: 'Jeans-leg tote',
    role: 'maker',
    route: 'diy',
    route_text: 'Made by you',
    status: 'making',
    maker_id: 2,
    donor_id: 2,
    trail: trail(0),
    feedback: null,
    guide_step: 3,
    guide_steps: 7,
    listing_id: null,
    price_cents: null,
    photo_url: null,
    swatch: 'denim',
    kept: false,
    updated_at: NOW,
    ...over,
  }
}

export function dropOff(over: Partial<DropOffOut> = {}): DropOffOut {
  return {
    code: '4K7Q',
    garment_id: 'RF-0159',
    garment_type: 'Flannel shirt',
    route: 'lab',
    status: 'waiting',
    challenge_id: null,
    challenge_draft: null,
    donor_name: 'Noora P.',
    expires_at: new Date(Date.now() + 6.5 * 86_400_000).toISOString(),
    received_at: null,
    created_at: NOW,
    swatch: 'plaid',
    ...over,
  }
}

export function challenge(over: Partial<ChallengeOut> = {}): ChallengeOut {
  return {
    id: 'CH-031',
    item_id: 17,
    garment_id: 'RF-0145',
    title: 'Flannel shirts into cushion covers',
    material: 'Batch of 6 flannel shirts, washed. Enough for 4 covers.',
    level: 'Medium',
    tools: ['Sewing machine'],
    needs_machine: true,
    est_earning_cents: 700,
    status: 'open',
    days_left: 12,
    claimed_by: null,
    claimed_by_name: null,
    claimed_by_me: false,
    donor_name: null,
    item_status: 'making',
    photo_url: null,
    swatch: 'plaid',
    created_at: NOW,
    ...over,
  }
}

export function listing(over: Partial<ListingOut> = {}): ListingOut {
  return {
    id: 1,
    item_id: 1,
    garment_id: 'RF-0138',
    title: 'Flannel cushion cover',
    category: 'Home',
    price_cents: 1100,
    made_by: 'maker',
    made_by_label: 'Made by Elias R.',
    source_text: 'a flannel shirt',
    status: 'live',
    just_listed: false,
    photo_url: null,
    swatch: 'plaid',
    listed_at: NOW,
    ...over,
  }
}

export const LISTINGS: ListingOut[] = [
  listing(),
  listing({
    id: 2,
    item_id: 2,
    garment_id: 'RF-0129',
    title: 'Scrunchie set of three',
    category: 'Accessories',
    price_cents: 500,
    made_by: 'lab',
    made_by_label: 'Made by the Lab',
    source_text: 'a striped top',
    swatch: 'stripe',
    just_listed: true,
  }),
]

export const EARNINGS: EarningsOut = {
  ready_cents: 730,
  paid_out_cents: 800,
  requested_cents: 0,
  earned_cents: 1530,
  waiting_items: 2,
  donor_garments: 1,
  sales: [
    { listing_id: 7, piece: 'T-shirt yarn bath mat', role: 'maker', route: 'diy', sold_for_cents: 1800, fee_cents: 100, you_cents: 1190, lab_cents: 510, other_cents: 0, sold_at: NOW },
    { listing_id: 8, piece: 'Scrunchie set', role: 'maker', route: 'challenge', sold_for_cents: 500, fee_cents: 100, you_cents: 280, lab_cents: 80, other_cents: 40, sold_at: NOW },
    { listing_id: 9, piece: 'Corduroy pencil roll', role: 'donor', route: 'lab', sold_for_cents: 700, fee_cents: 100, you_cents: 60, lab_cents: 540, other_cents: 0, sold_at: NOW },
  ],
}
