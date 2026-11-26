"""Fabric swatch for cards that have no photo (the mockups' CSS swatches). Derived, never stored."""

from typing import Literal

from app.models import Garment

Swatch = Literal["denim", "plaid", "knit", "stripe", "cord", "linen", "patch"]


def swatch_for(garment: Garment | None) -> Swatch:
    if garment is None:
        return "patch"
    fabric = (garment.fabric or "").lower()
    gtype = garment.type.lower()
    text = garment.description.lower()
    if "stripe" in text or "breton" in text:
        return "stripe"
    if "denim" in fabric or "jeans" in gtype or "denim" in text:
        return "denim"
    if "flannel" in fabric or "flannel" in gtype:
        return "plaid"
    if "cord" in fabric:
        return "cord"
    if "linen" in fabric:
        return "linen"
    if "offcut" in text or gtype == "other":
        return "patch"
    if any(k in fabric for k in ("wool", "knit", "jersey")) or "sweater" in gtype or "t-shirt" in gtype:
        return "knit"
    return "patch"
