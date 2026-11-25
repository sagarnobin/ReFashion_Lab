"""Photo storage. Supabase Storage (private bucket) when SUPABASE_URL is set, else a local folder.

The browser never gets a key: responses carry short-lived signed URLs, since <img> can't send our
Bearer token. Local URLs are signed with an HMAC of JWT_SECRET and served by GET /api/files/...
"""

import hashlib
import hmac
import logging
import time
from functools import lru_cache
from pathlib import Path
from typing import Protocol
from urllib.parse import quote

import httpx

from app.config import get_settings

log = logging.getLogger("refashion.storage")


class StorageError(RuntimeError):
    pass


class PhotoStore(Protocol):
    def put(self, path: str, data: bytes, content_type: str) -> None: ...
    def signed_url(self, path: str) -> str: ...
    def ensure_ready(self) -> None: ...
    def clear(self, prefix: str) -> int: ...


class SupabaseStore:
    def __init__(self, base_url: str, key: str, bucket: str, ttl_s: int) -> None:
        self.base = base_url.rstrip("/") + "/storage/v1"
        self.bucket = bucket
        self.ttl_s = ttl_s
        # New sb_secret_ keys go in `apikey`; legacy service_role JWTs also need the Bearer header.
        headers = {"apikey": key}
        if key.count(".") == 2:
            headers["Authorization"] = f"Bearer {key}"
        self.http = httpx.Client(headers=headers, timeout=15)

    def ensure_ready(self) -> None:
        r = self.http.get(f"{self.base}/bucket/{self.bucket}")
        if r.status_code == 200:
            if r.json().get("public"):
                log.warning("Storage bucket %s is PUBLIC; photos should be private", self.bucket)
            return
        r = self.http.post(
            f"{self.base}/bucket",
            json={
                "id": self.bucket,
                "name": self.bucket,
                "public": False,
                "file_size_limit": 5 * 1024 * 1024,
                "allowed_mime_types": ["image/jpeg", "image/png", "image/webp"],
            },
        )
        if r.status_code not in (200, 201):
            raise StorageError(f"could not create bucket {self.bucket}: HTTP {r.status_code}")
        log.info("Created private storage bucket %s", self.bucket)

    def put(self, path: str, data: bytes, content_type: str) -> None:
        r = self.http.post(
            f"{self.base}/object/{self.bucket}/{quote(path)}",
            content=data,
            headers={"Content-Type": content_type, "x-upsert": "true", "cache-control": "3600"},
        )
        if r.status_code not in (200, 201):
            raise StorageError(f"upload failed: HTTP {r.status_code}")

    def signed_url(self, path: str) -> str:
        r = self.http.post(f"{self.base}/object/sign/{self.bucket}/{quote(path)}", json={"expiresIn": self.ttl_s})
        if r.status_code != 200:
            raise StorageError(f"signing failed: HTTP {r.status_code}")
        signed = r.json().get("signedURL") or r.json().get("signedUrl")
        return f"{self.base}{signed}" if signed.startswith("/") else signed

    def _list(self, prefix: str) -> list[dict]:
        r = self.http.post(f"{self.base}/object/list/{self.bucket}", json={"prefix": prefix, "limit": 1000})
        if r.status_code != 200:
            raise StorageError(f"list failed: HTTP {r.status_code}")
        return r.json()

    def clear(self, prefix: str) -> int:
        """Delete every object under prefix/ (one folder level deep: garments/RF-0162/main.jpg)."""
        paths: list[str] = []
        for entry in self._list(prefix):
            if entry.get("id"):  # a file
                paths.append(f"{prefix}/{entry['name']}")
            else:  # a folder
                paths += [f"{prefix}/{entry['name']}/{f['name']}" for f in self._list(f"{prefix}/{entry['name']}") if f.get("id")]
        for i in range(0, len(paths), 100):
            r = self.http.request("DELETE", f"{self.base}/object/{self.bucket}", json={"prefixes": paths[i : i + 100]})
            if r.status_code != 200:
                raise StorageError(f"delete failed: HTTP {r.status_code}")
        return len(paths)


class LocalStore:
    def __init__(self, root: str, secret: str, ttl_s: int) -> None:
        self.root = Path(root)
        self.secret = secret.encode()
        self.ttl_s = ttl_s

    def ensure_ready(self) -> None:
        self.root.mkdir(parents=True, exist_ok=True)

    def file_path(self, path: str) -> Path:
        full = (self.root / path).resolve()
        if self.root.resolve() not in full.parents:
            raise StorageError("bad path")
        return full

    def put(self, path: str, data: bytes, content_type: str) -> None:
        full = self.file_path(path)
        full.parent.mkdir(parents=True, exist_ok=True)
        full.write_bytes(data)

    def clear(self, prefix: str) -> int:
        folder = self.file_path(prefix)
        files = [p for p in folder.rglob("*") if p.is_file()] if folder.is_dir() else []
        for p in files:
            p.unlink()
        return len(files)

    def sign(self, path: str, exp: int) -> str:
        return hmac.new(self.secret, f"{path}:{exp}".encode(), hashlib.sha256).hexdigest()

    def verify(self, path: str, exp: int, sig: str) -> bool:
        return exp >= int(time.time()) and hmac.compare_digest(self.sign(path, exp), sig)

    def signed_url(self, path: str) -> str:
        exp = int(time.time()) + self.ttl_s
        return f"/api/files/{quote(path)}?exp={exp}&sig={self.sign(path, exp)}"


@lru_cache
def get_store() -> PhotoStore:
    s = get_settings()
    if s.use_supabase_storage:
        return SupabaseStore(s.storage_url, s.supabase_service_key, s.photo_bucket, s.photo_url_ttl_s)
    return LocalStore(s.photo_dir, s.jwt_secret, s.photo_url_ttl_s)


def clear_uploads() -> None:
    """Reset: the seed has no photos, so every stored garment photo was uploaded since the last reset."""
    try:
        n = get_store().clear("garments")
        log.info("Reset removed %d uploaded photo file(s)", n)
    except (StorageError, httpx.HTTPError) as exc:
        log.warning("Reset could not clear uploaded photos: %s", exc)


def photo_url(path: str | None) -> str | None:
    """Short-lived URL for a stored photo, or None. Never raises: a broken store hides the photo."""
    if not path:
        return None
    try:
        return get_store().signed_url(path)
    except (StorageError, httpx.HTTPError) as exc:
        log.warning("Could not sign photo URL: %s", exc)
        return None
