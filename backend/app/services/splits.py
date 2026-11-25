"""Money split for one sold piece. Pure function, integer cents (EUR)."""

from app.enums import ItemRoute, LedgerShare

MATERIAL_FEE_CENTS = 100

# Percent of (price - fee) per share; the Lab gets whatever rounding leaves over.
_RATES: dict[tuple[ItemRoute, bool], dict[LedgerShare, int]] = {
    (ItemRoute.diy, False): {LedgerShare.maker: 70},
    (ItemRoute.diy, True): {LedgerShare.maker: 70},  # DIY: the maker gave their own garment
    (ItemRoute.lab, True): {LedgerShare.donor: 10},
    (ItemRoute.lab, False): {},
    (ItemRoute.challenge, True): {LedgerShare.maker: 70, LedgerShare.donor: 10},
    (ItemRoute.challenge, False): {LedgerShare.maker: 70},
}


def split_sale(price_cents: int, route: ItemRoute | str, has_donor: bool = True) -> dict[LedgerShare, int]:
    """€1.00 material fee first, then: DIY maker 70 / Lab 30; Lab-made donor 10 / Lab 90;
    challenge maker 70 / Lab 20 / donor 10. Each share rounds down; the remainder goes to the Lab,
    so the shares always add up to the price. Zero shares are left out."""
    if not isinstance(price_cents, int) or isinstance(price_cents, bool):
        raise TypeError("price_cents must be an int")
    if price_cents < MATERIAL_FEE_CENTS:
        raise ValueError("price must be at least the €1.00 material fee")
    route = ItemRoute(route)
    net = price_cents - MATERIAL_FEE_CENTS
    shares: dict[LedgerShare, int] = {LedgerShare.fee: MATERIAL_FEE_CENTS}
    for share, pct in _RATES[(route, has_donor)].items():
        shares[share] = net * pct // 100
    shares[LedgerShare.lab] = price_cents - sum(shares.values())
    return {s: c for s, c in shares.items() if c > 0 or s in (LedgerShare.fee, LedgerShare.lab)}
