/** Station details shown on the drop-off page. Change these before the demo. */
export const STATION = {
  name: 'ReFashion Lab Station 01',
  where: 'At the ITEE SPOT booth',
  open: 'During the event',
  bring: 'The garment, washed if you can',
} as const

/** Home delivery fee shown before paying. The backend charges the same; the order total is authoritative. */
export const POST_DELIVERY_CENTS = 490

/** Shown on the route cards (tech design split rule, after the €1.00 material fee). */
export const SHARE = { maker: 70, donor: 10 } as const
