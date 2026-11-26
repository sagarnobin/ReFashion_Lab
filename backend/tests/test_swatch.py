from fastapi.testclient import TestClient

from app.models import Garment
from app.services.swatch import swatch_for
from tests.conftest import auth


def g(type_: str, fabric: str | None = None, description: str = "") -> Garment:
    return Garment(id="RF-9999", owner_id=1, type=type_, fabric=fabric, description=description)


def test_mapping() -> None:
    assert swatch_for(g("Jeans", "Denim")) == "denim"
    assert swatch_for(g("Flannel shirt", "Flannel")) == "plaid"
    assert swatch_for(g("Sweater", "Wool / knit")) == "knit"
    assert swatch_for(g("T-shirt", "Cotton jersey", "A striped top.")) == "stripe"
    assert swatch_for(g("Trousers", "Corduroy")) == "cord"
    assert swatch_for(g("Bedding, curtain or fabric piece", "Linen")) == "linen"
    assert swatch_for(g("Other", "Woven cotton", "Four fabric offcuts.")) == "patch"
    assert swatch_for(g("Jeans")) == "denim"  # type alone is enough
    assert swatch_for(g("Dress or skirt")) == "patch"
    assert swatch_for(None) == "patch"


def test_seed_swatches(client: TestClient, noora_token: str) -> None:
    listings = {r["garment_id"]: r["swatch"] for r in client.get("/api/listings").json()}
    assert listings["RF-0138"] == "plaid"
    assert listings["RF-0129"] == "stripe"
    assert listings["RF-0117"] == "denim"
    assert listings["RF-0112"] == "knit"
    assert listings["RF-0126"] == "patch"
    board = {c["id"]: c["swatch"] for c in client.get("/api/challenges", headers=auth(noora_token)).json()}
    assert board["CH-027"] == "linen" and board["CH-025"] == "cord" and board["CH-031"] == "plaid"
    mine = {e["garment_id"]: e["swatch"] for e in client.get("/api/me/items", headers=auth(noora_token)).json()}
    assert mine["RF-0157"] == "denim" and mine["RF-0160"] == "stripe" and mine["RF-0159"] == "plaid"
