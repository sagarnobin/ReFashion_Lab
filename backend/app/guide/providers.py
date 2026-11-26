"""Text-only model calls over REST (no SDKs). Each returns the model's raw text or raises ProviderError."""

from typing import Any

import httpx

from app.config import get_settings

GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"


class ProviderError(RuntimeError):
    pass


def _post(url: str, headers: dict[str, str], body: dict[str, Any], timeout: float) -> dict[str, Any]:
    try:
        r = httpx.post(url, headers=headers, json=body, timeout=timeout)
    except httpx.TimeoutException:
        raise ProviderError("timed out") from None
    except httpx.HTTPError as exc:
        raise ProviderError(f"network: {type(exc).__name__}") from None
    if r.status_code != 200:
        # 429 = free quota used up; 5xx = provider trouble. Either way: next model.
        raise ProviderError(f"HTTP {r.status_code}")
    try:
        return r.json()
    except ValueError:
        raise ProviderError("response is not JSON") from None


def call_gemini(model: str, system: str, user: str, schema: dict[str, Any]) -> str:
    s = get_settings()
    if not s.gemini_api_key:
        raise ProviderError("no GEMINI_API_KEY")
    gemma = model.startswith("gemma")
    config: dict[str, Any] = {"temperature": 0.4, "maxOutputTokens": 4096}
    if gemma:
        # Gemma: JSON by prompt plus our validator (tech design); the system prompt goes first in the message.
        body: dict[str, Any] = {"contents": [{"role": "user", "parts": [{"text": f"{system}\n\n{user}"}]}]}
    else:
        config |= {"responseMimeType": "application/json", "responseJsonSchema": schema}
        body = {
            "systemInstruction": {"parts": [{"text": system}]},
            "contents": [{"role": "user", "parts": [{"text": user}]}],
        }
    body["generationConfig"] = config
    data = _post(
        GEMINI_URL.format(model=model),
        {"x-goog-api-key": s.gemini_api_key, "Content-Type": "application/json"},
        body,
        s.guide_timeout_s,
    )
    try:
        parts = data["candidates"][0]["content"]["parts"]
        return "".join(p.get("text", "") for p in parts)
    except (KeyError, IndexError, TypeError):
        raise ProviderError("no text in the answer") from None


def call_groq(model: str, system: str, user: str, schema: dict[str, Any]) -> str:
    s = get_settings()
    if not s.groq_api_key:
        raise ProviderError("no GROQ_API_KEY")
    data = _post(
        GROQ_URL,
        {"Authorization": f"Bearer {s.groq_api_key}", "Content-Type": "application/json"},
        {
            "model": model,
            "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
            "response_format": {"type": "json_object"},
            "temperature": 0.4,
            "max_completion_tokens": 4096,
        },
        s.guide_timeout_s,
    )
    try:
        return data["choices"][0]["message"]["content"] or ""
    except (KeyError, IndexError, TypeError):
        raise ProviderError("no text in the answer") from None


CALLERS = {"gemini": call_gemini, "groq": call_groq}


def call_model(provider: str, model: str, system: str, user: str, schema: dict[str, Any]) -> str:
    return CALLERS[provider](model, system, user, schema)
