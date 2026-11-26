# ReFashion Lab rulebook v1

The knowledge behind Route A ("Make it yourself"). The guidance module reads these files; the AI only writes words within them.

## Core principle: transformation
Every guide ends in something new, designed and sellable in our marketplace. A plain repair is never an outcome; if something is fixed, the fix becomes the design.

| Approach | Priority | When |
| --- | --- | --- |
| Repurpose | 1 (main) | Enough good fabric: make a new product from it |
| Re-style | 2 | The member wants to wear it again: the garment itself becomes a designed piece (visible mending, appliqué, reconstruction) |
| Reuse scraps | 3 (last resort) | Only small clean pieces are left: small products or materials |

## Files
| File | Contents |
| --- | --- |
| `approaches.json` | The principle, the 3 approaches, profile field values, derived values (usable area, skill level), the approach rules (first match wins), shortlist filters and scoring, the no-match message |
| `fabrics.json` | 9 fabrics: weight, frays, stretch, handling tips, good uses |
| `tags.json` | 18 step tags with variants, tools, safety line and the picture description for each SVG |
| `projects.json` | 17 template projects: fit, level, time, tools, price range, category, steps, conditional notes |
| `sample_cases.json` | 9 worked examples used in the prompt |
| `prompt.md` | The system prompt, the user message template, the output schema and the validation rules |

## Editing
- Keep keys in lower_snake_case and never rename a key that guides already use; add a new one instead.
- Every project step must use a tag (and variant) from `tags.json`.
- Bump `version` in every file when the content changes, so saved guides show which version made them.
- The station's basic kit (pins, chalk, tape measure, thimble, seam ripper) is always assumed; member tools are only the six in `approaches.json`.

## Projects at a glance
| Key | Approach | Category | Level | Min | Price € |
| --- | --- | --- | --- | --- | --- |
| jeans_leg_tote_sewn | repurpose | Bags | 1 | 120 | 12–16 |
| jeans_leg_tote_knotted | repurpose | Bags | 1 | 45 | 10–13 |
| back_pocket_organiser | repurpose | Home | 1 | 90 | 8–12 |
| envelope_cushion_cover | repurpose | Home | 1 | 90 | 10–14 |
| denim_work_apron | repurpose | Home | 2 | 180 | 16–22 |
| sleeve_mittens | repurpose | Accessories | 1 | 75 | 10–14 |
| produce_bag | repurpose | Bags | 1 | 45 | 4–6 |
| tshirt_tote_nosew | repurpose | Bags | 1 | 30 | 6–9 |
| pencil_roll | repurpose | Accessories | 1 | 75 | 6–8 |
| denim_pencil_case | repurpose | Accessories | 2 | 90 | 7–10 |
| sashiko_mended_jeans | re_style | Clothing | 1 | 180 | 18–25 |
| applique_cover_up | re_style | Clothing | 1 | 75 | 8–14 |
| cropped_reworked_shirt | re_style | Clothing | 2 | 150 | 14–18 |
| scrunchie_set | reuse_scraps | Accessories | 1 | 40 | 4–6 |
| tshirt_yarn_bath_mat | reuse_scraps | Home | 1 | 480 | 15–20 |
| patchwork_laptop_sleeve | reuse_scraps | Bags | 2 | 180 | 14–18 |
| patchwork_tote | reuse_scraps | Bags | 2 | 180 | 12–16 |

The price range is the QC price suggestion for the Lab (midpoint as default); the Lab sets the final price.
