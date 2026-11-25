import type { components } from './schema'

type S = components['schemas']

export type User = S['UserOut']
export type Role = User['role']
export type TokenOut = S['TokenOut']
export type ProfileEntry = S['ProfileEntry']
export type GarmentOut = S['GarmentOut']
export type DropOffOut = S['DropOffOut']
export type ChallengeOut = S['ChallengeOut']
export type ListingOut = S['ListingOut']
export type LabListingOut = S['LabListingOut']
export type OrderOut = S['OrderOut']
export type EarningsOut = S['EarningsOut']
export type QCItemOut = S['QCItemOut']
export type OverviewOut = S['OverviewOut']
export type ResetOut = S['ResetOut']
