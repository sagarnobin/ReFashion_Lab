import pytest

from app.enums import ItemRoute, LedgerShare
from app.services.splits import split_sale

FEE, MAKER, LAB, DONOR = LedgerShare.fee, LedgerShare.maker, LedgerShare.lab, LedgerShare.donor


def test_challenge_5_euro_example() -> None:
    # Design doc / Profile: €5 challenge → maker 2.80, Lab 0.80, donor 0.40 after the €1.00 fee.
    assert split_sale(500, ItemRoute.challenge) == {FEE: 100, MAKER: 280, LAB: 80, DONOR: 40}


def test_diy_bath_mat() -> None:
    assert split_sale(1800, ItemRoute.diy) == {FEE: 100, MAKER: 1190, LAB: 510}


def test_lab_made_with_donor_pencil_roll() -> None:
    assert split_sale(700, ItemRoute.lab, has_donor=True) == {FEE: 100, DONOR: 60, LAB: 540}


def test_lab_made_without_donor_goes_to_lab() -> None:
    assert split_sale(1200, ItemRoute.lab, has_donor=False) == {FEE: 100, LAB: 1100}


def test_challenge_without_donor() -> None:
    assert split_sale(1100, ItemRoute.challenge, has_donor=False) == {FEE: 100, MAKER: 700, LAB: 300}


def test_rounding_remainder_goes_to_lab() -> None:
    # net 405: maker 283.5 → 283, donor 40.5 → 40, Lab gets 82 instead of 81.
    assert split_sale(505, ItemRoute.challenge) == {FEE: 100, MAKER: 283, DONOR: 40, LAB: 82}


@pytest.mark.parametrize("route", list(ItemRoute))
@pytest.mark.parametrize("has_donor", [True, False])
def test_shares_always_add_up_to_price(route: ItemRoute, has_donor: bool) -> None:
    for price in range(100, 5001, 7):
        shares = split_sale(price, route, has_donor)
        assert sum(shares.values()) == price
        assert all(v >= 0 for v in shares.values())
        assert shares[FEE] == 100


def test_price_of_exactly_the_fee() -> None:
    assert split_sale(100, ItemRoute.challenge) == {FEE: 100, LAB: 0}


def test_price_below_fee_is_rejected() -> None:
    with pytest.raises(ValueError):
        split_sale(99, ItemRoute.diy)


def test_money_must_be_integer_cents() -> None:
    with pytest.raises(TypeError):
        split_sale(5.0, ItemRoute.diy)  # type: ignore[arg-type]
