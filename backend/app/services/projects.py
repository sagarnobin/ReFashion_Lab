"""Project facts for the rest of the app, read from the rulebook (backend/app/rulebook/projects.json).

The QC price suggestion is the midpoint of the project's price range; the Lab sets the final price.
"""

from app.enums import ItemRoute, LedgerShare
from app.rulebook import get_rulebook
from app.rulebook.loader import Project
from app.services.splits import split_sale

# Shown on the Post-a-challenge form ("Maker decides" has no project key).
CHALLENGE_PROJECT_CHOICES: dict[str, str | None] = {
    "Envelope cushion cover": "envelope_cushion_cover",
    "Patchwork tote": "patchwork_tote",
    "Maker decides": None,
}

DEFAULT_PRICE_CENTS = 1000
DEFAULT_CATEGORY = "Home"
# Marketplace categories: the mockups' three plus Clothing, which the rulebook's re-style projects use.
CATEGORIES = ("Bags", "Home", "Accessories", "Clothing")


def project(project_id: str | None) -> Project | None:
    return get_rulebook().projects.get(project_id or "")


def suggested(project_id: str | None) -> tuple[int, str]:
    p = project(project_id)
    return (p.suggested_price_cents, p.category) if p else (DEFAULT_PRICE_CENTS, DEFAULT_CATEGORY)


def challenge_earning_cents(project_id: str | None, has_donor: bool = True) -> int:
    price, _ = suggested(project_id)
    return split_sale(price, ItemRoute.challenge, has_donor).get(LedgerShare.maker, 0)
