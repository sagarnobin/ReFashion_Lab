from fastapi import HTTPException, UploadFile, status

MAX_PHOTO_BYTES = 5 * 1024 * 1024

# Checked from the first bytes, never from the filename or the browser's content type.
_SIGNATURES: list[tuple[bytes, int, str, str]] = [
    (b"\xff\xd8\xff", 0, "image/jpeg", "jpg"),
    (b"\x89PNG\r\n\x1a\n", 0, "image/png", "png"),
    (b"WEBP", 8, "image/webp", "webp"),
]


def sniff(data: bytes) -> tuple[str, str] | None:
    for magic, offset, ctype, ext in _SIGNATURES:
        if data[offset : offset + len(magic)] == magic:
            if ctype == "image/webp" and data[:4] != b"RIFF":
                continue
            return ctype, ext
    return None


async def read_photo(upload: UploadFile, label: str) -> tuple[bytes, str, str]:
    """Returns (bytes, content_type, extension) or raises 422 with a message the UI can show."""
    data = await upload.read(MAX_PHOTO_BYTES + 1)
    if not data:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"The {label} is empty")
    if len(data) > MAX_PHOTO_BYTES:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"The {label} is larger than 5 MB")
    kind = sniff(data)
    if kind is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"The {label} must be a JPEG, PNG or WebP image")
    return data, kind[0], kind[1]
