"""Project defaults used before the rulebook arrives (M2): title, suggested price, category.

QC approve, Lab-made listings and challenge earnings start from these; the Lab can override price
and category when it approves.
"""

from dataclasses import dataclass

from app.enums import ItemRoute, LedgerShare
from app.services.splits import split_sale


@dataclass(frozen=True)
class Project:
    key: str
    title: str
    price_cents: int
    category: str  # Bags / Home / Accessories


PROJECTS: dict[str, Project] = {
    p.key: p
    for p in [
        Project("jeans_leg_tote_hand", "Jeans-leg tote", 1400, "Bags"),
        Project("patchwork_tote", "Denim patchwork tote", 1500, "Bags"),
        Project("patchwork_sleeve", "Patchwork laptop sleeve", 1600, "Bags"),
        Project("produce_bag", "Linen produce bag", 800, "Bags"),
        Project("envelope_cushion", "Envelope cushion cover", 1100, "Home"),
        Project("jacket_apron", "Denim work apron", 1900, "Home"),
        Project("yarn_bath_mat", "T-shirt yarn bath mat", 1800, "Home"),
        Project("fabric_scrunchie", "Scrunchie set of three", 500, "Accessories"),
        Project("sleeve_mittens", "Sweater-sleeve mittens", 1200, "Accessories"),
        Project("pencil_roll", "Corduroy pencil roll", 700, "Accessories"),
        Project("denim_pencil_case", "Denim pencil case", 900, "Accessories"),
    ]
}

# Shown on the Post-a-challenge form ("Maker decides" has no project key).
CHALLENGE_PROJECT_CHOICES: dict[str, str | None] = {
    "Envelope cushion cover": "envelope_cushion",
    "Patchwork tote": "patchwork_tote",
    "Maker decides": None,
}

DEFAULT_PRICE_CENTS = 1000
DEFAULT_CATEGORY = "Home"
CATEGORIES = ("Bags", "Home", "Accessories")


def suggested(project_id: str | None) -> tuple[int, str]:
    p = PROJECTS.get(project_id or "")
    return (p.price_cents, p.category) if p else (DEFAULT_PRICE_CENTS, DEFAULT_CATEGORY)


def challenge_earning_cents(project_id: str | None, has_donor: bool = True) -> int:
    price, _ = suggested(project_id)
    return split_sale(price, ItemRoute.challenge, has_donor).get(LedgerShare.maker, 0)
