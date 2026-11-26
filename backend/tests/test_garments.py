from fastapi.testclient import TestClient

from tests.conftest import JPEG, PNG, auth, upload


def test_upload_stores_photo_and_signed_url_works(client: TestClient, noora_token: str) -> None:
    res = upload(client, noora_token)
    assert res.status_code == 201, res.text
    g = res.json()
    assert g["id"] == "RF-0162"  # next after the seed's RF-0161
    assert g["type"] == "Jeans" and g["issues"] == ["Hole or tear"] and g["where"] == ["Knees / lower legs"]
    photo = client.get(g["photo_url"])
    assert photo.status_code == 200
    assert photo.headers["content-type"] == "image/jpeg"
    assert photo.content == JPEG


def test_photo_url_needs_valid_signature(client: TestClient, noora_token: str) -> None:
    url = upload(client, noora_token).json()["photo_url"]
    assert client.get(url.replace("sig=", "sig=0")).status_code == 404
    path = url.split("?")[0]
    assert client.get(f"{path}?exp=9999999999&sig=abc").status_code == 404
    assert client.get(url.replace("exp=", "exp=1")).status_code == 404  # tampered expiry


def test_closeup_is_optional_and_stored(client: TestClient, noora_token: str) -> None:
    res = client.post(
        "/api/garments",
        headers=auth(noora_token),
        data={"type": "Jeans"},
        files={"photo": ("a.png", PNG, "image/png"), "closeup": ("b.jpg", JPEG, "image/jpeg")},
    )
    assert res.status_code == 201, res.text
    assert client.get(res.json()["closeup_url"]).content == JPEG


def test_rejects_non_images_and_big_files(client: TestClient, noora_token: str) -> None:
    bad = upload(client, noora_token, photo=b"%PDF-1.7 not an image")
    assert bad.status_code == 422 and "JPEG, PNG or WebP" in bad.json()["detail"]
    big = upload(client, noora_token, photo=b"\xff\xd8\xff" + b"0" * (5 * 1024 * 1024))
    assert big.status_code == 422 and "5 MB" in big.json()["detail"]
    assert upload(client, noora_token, note="x" * 201).status_code == 422


def test_garment_is_private(client: TestClient, noora_token: str, elias_token: str, lab_token: str) -> None:
    gid = upload(client, noora_token).json()["id"]
    assert client.get(f"/api/garments/{gid}", headers=auth(noora_token)).status_code == 200
    assert client.get(f"/api/garments/{gid}", headers=auth(elias_token)).status_code == 404
    assert client.get(f"/api/garments/{gid}", headers=auth(lab_token)).status_code == 200


def test_lab_cannot_use_member_upload(client: TestClient, lab_token: str) -> None:
    assert upload(client, lab_token).status_code == 403


def test_route_b_gives_drop_off_code(client: TestClient, noora_token: str) -> None:
    gid = upload(client, noora_token).json()["id"]
    res = client.post("/api/items", headers=auth(noora_token), json={"garment_id": gid, "route": "lab"})
    assert res.status_code == 201, res.text
    drop = res.json()["drop_off"]
    assert len(drop["code"]) == 4 and not set(drop["code"]) & set("01OI")
    assert drop["route"] == "lab" and drop["status"] == "waiting" and drop["donor_name"] == "Noora P."
    again = client.get(f"/api/me/drop-offs/{drop['code']}", headers=auth(noora_token))
    assert again.status_code == 200 and again.json()["garment_id"] == gid
    entries = client.get("/api/me/items", headers=auth(noora_token)).json()
    assert any(e["kind"] == "drop_off" and e["code"] == drop["code"] for e in entries)


def test_route_c_reserves_next_challenge_id(client: TestClient, noora_token: str) -> None:
    gid = upload(client, noora_token, type="Flannel shirt").json()["id"]
    body = {
        "garment_id": gid,
        "route": "challenge",
        "title": "Flannel shirt into cushion covers",
        "project": "Envelope cushion cover",
        "level": "Medium",
        "tools": ["Sewing machine"],
        "notes": "Soft, size L",
    }
    res = client.post("/api/items", headers=auth(noora_token), json=body)
    assert res.status_code == 201, res.text
    drop = res.json()["drop_off"]
    assert drop["route"] == "challenge"
    assert drop["challenge_id"] == "CH-033"  # CH-032 is the seeded 7RM2 draft
    assert drop["challenge_draft"]["project_id"] == "envelope_cushion_cover"


def test_route_c_needs_title_and_level(client: TestClient, noora_token: str) -> None:
    gid = upload(client, noora_token).json()["id"]
    res = client.post("/api/items", headers=auth(noora_token), json={"garment_id": gid, "route": "challenge"})
    assert res.status_code == 422


def test_route_a_needs_a_chosen_guide_option(client: TestClient, noora_token: str) -> None:
    gid = upload(client, noora_token).json()["id"]
    res = client.post("/api/items", headers=auth(noora_token), json={"garment_id": gid, "route": "diy"})
    assert res.status_code == 422 and "guide options" in res.json()["detail"]


def test_one_route_per_garment_and_owner_only(client: TestClient, noora_token: str, elias_token: str) -> None:
    gid = upload(client, noora_token).json()["id"]
    assert client.post("/api/items", headers=auth(elias_token), json={"garment_id": gid, "route": "lab"}).status_code == 404
    assert client.post("/api/items", headers=auth(noora_token), json={"garment_id": gid, "route": "lab"}).status_code == 201
    assert client.post("/api/items", headers=auth(noora_token), json={"garment_id": gid, "route": "lab"}).status_code == 409


def test_reset_clears_uploaded_photos(client: TestClient, noora_token: str, lab_token: str) -> None:
    url = upload(client, noora_token).json()["photo_url"]
    assert client.get(url).status_code == 200
    assert client.post("/api/lab/reset", headers=auth(lab_token)).status_code == 200
    assert client.get(url).status_code == 404


def test_other_members_drop_off_is_hidden(client: TestClient, elias_token: str) -> None:
    assert client.get("/api/me/drop-offs/4K7Q", headers=auth(elias_token)).status_code == 404
