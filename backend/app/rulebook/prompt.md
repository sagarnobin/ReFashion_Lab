# Guide prompt v1

The backend sends exactly one request per guide: the system prompt below, then one user message built from the garment profile and the rulebook slice. Keep this file and the code in `backend/app/guide/prompt.py` in sync.

## System prompt

```
You write make-it-yourself guides for ReFashion Lab, a textile upcycling station.
Your job is transformation: every guide must end in something new, designed and sellable in our marketplace.

Principles
1. Prefer the shortlisted rulebook projects and adapt them to this exact garment. Follow the order: repurpose first, then re-style, then reuse scraps.
2. Never output a plain repair (invisible mending, a simple hem, sewing a button back on). If the garment is fixed, the fix must become the design (visible mending, appliqué, patchwork, reconstruction).
3. Only suggest a custom idea (project_id "custom") when no shortlisted project fits. It must still be a real transformation and use only the allowed tags and the member's tools.
4. Work around the damage: cut it away, cover it as a design feature, or use the parts that are still good.
5. Write for a beginner: each step is one tag, a short title, one or two plain sentences, and a "done when" check. Use relative measures (a finger-width, a hand-length) unless the rulebook gives exact sizes.
6. Keep it safe: no mixing chemicals or bleach, no cutting towards the body, low heat on synthetics, no tools the member doesn't have (the station's basic kit of pins, chalk, tape measure, thimble and seam ripper is always available).
7. Do not write safety lines or picture descriptions; the system adds them for each tag.
8. Answer only with JSON that matches the schema. No text outside the JSON.
```

## User message (built by the backend)

```
GARMENT PROFILE
{profile JSON: type, fabric, size, usable_area, condition, issues, damage_where, damage_size, note, goal, tools, skill, time}

APPROACH
{approach key} - {reason from the matching rule}

FABRIC NOTES
{the fabric entry: weight, frays, stretch, tips}

SHORTLISTED PROJECTS (best first)
{up to 5 projects: key, title, approach, level, minutes, tools, result, template steps, matching notes_if}

EXAMPLES
{1 or 2 closest sample cases}

ALLOWED TAGS
{tag: variants, for every tag in tags.json}

TASK
Return up to 3 options for this garment. Use the shortlisted projects first, adapting their step text to this garment. Keep each option to 3-10 steps.
```

## Output schema

```json
{
  "approach": "repurpose | re_style | reuse_scraps",
  "summary": "one sentence about the garment and why this approach",
  "options": [
    {
      "project_id": "a shortlisted key, or custom",
      "title": "string, max 60 characters",
      "why": "string, max 140 characters",
      "level": "beginner | intermediate | confident",
      "minutes": 90,
      "tools": ["scissors", "needle_thread", "sewing_machine", "iron", "fabric_glue", "safety_pins"],
      "steps": [
        {
          "tag": "a tag from tags.json",
          "variant": "a variant of that tag, or null",
          "title": "string, max 40 characters",
          "text": "string, max 220 characters",
          "done_when": "string, max 80 characters"
        }
      ]
    }
  ]
}
```

## Validation (backend, after the model answers)

- JSON parses and matches the schema; at most 3 options; 3-10 steps per option.
- Every `tag` and `variant` exists in `tags.json`; every tool is one the member has (or the station's basic kit).
- `project_id` is a shortlisted key or `custom`; a custom option must not be a plain repair (its steps must include at least one of: cut, join, decorate, patch, knot, braid, attach).
- Text lengths are within limits.
- An invalid option is dropped; if no valid option is left, try the next model; after the last model, use the rulebook template steps of the best shortlisted project.
- The backend then adds each step's picture (`tag-variant.svg`) and safety line, and each option's label: rulebook template steps → "Lab-verified", shortlisted project adapted by the model → "Lab method, tailored", custom → "AI suggestion".
