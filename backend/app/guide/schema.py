"""The output format from rulebook/prompt.md, as Pydantic models and as a JSON schema for the model."""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

Level = Literal["beginner", "intermediate", "confident"]
LEVEL_BY_NUMBER: dict[int, Level] = {1: "beginner", 2: "intermediate", 3: "confident"}


def _text(max_len: int):  # type: ignore[no-untyped-def]
    return Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=max_len)]


class StepOut(BaseModel):
    model_config = ConfigDict(extra="ignore")
    tag: str
    variant: str | None = None
    title: _text(40)  # type: ignore[valid-type]
    text: _text(220)  # type: ignore[valid-type]
    done_when: _text(80)  # type: ignore[valid-type]


class OptionOut(BaseModel):
    model_config = ConfigDict(extra="ignore")
    project_id: str
    title: _text(60)  # type: ignore[valid-type]
    why: _text(140)  # type: ignore[valid-type]
    level: Level
    minutes: int = Field(ge=5, le=2000)
    tools: list[str]
    steps: list[StepOut] = Field(min_length=3, max_length=10)


class GuideOut(BaseModel):
    """Top level only; options are checked one by one so a bad option is dropped, not the answer."""

    model_config = ConfigDict(extra="ignore")
    approach: str
    summary: _text(240)  # type: ignore[valid-type]
    options: list[dict]  # type: ignore[type-arg]


# JSON schema sent to models that support structured output (Gemini Flash Lite).
RESPONSE_SCHEMA = {
    "type": "object",
    "properties": {
        "approach": {"type": "string", "enum": ["repurpose", "re_style", "reuse_scraps"]},
        "summary": {"type": "string"},
        "options": {
            "type": "array",
            "maxItems": 3,
            "items": {
                "type": "object",
                "properties": {
                    "project_id": {"type": "string"},
                    "title": {"type": "string"},
                    "why": {"type": "string"},
                    "level": {"type": "string", "enum": ["beginner", "intermediate", "confident"]},
                    "minutes": {"type": "integer"},
                    "tools": {"type": "array", "items": {"type": "string"}},
                    "steps": {
                        "type": "array",
                        "minItems": 3,
                        "maxItems": 10,
                        "items": {
                            "type": "object",
                            "properties": {
                                "tag": {"type": "string"},
                                "variant": {"type": ["string", "null"]},
                                "title": {"type": "string"},
                                "text": {"type": "string"},
                                "done_when": {"type": "string"},
                            },
                            "required": ["tag", "title", "text", "done_when"],
                        },
                    },
                },
                "required": ["project_id", "title", "why", "level", "minutes", "tools", "steps"],
            },
        },
    },
    "required": ["approach", "summary", "options"],
}
