"""Synthetic seed, reconciled from design/mockups-v2 into one consistent story.

Times are offsets from "now" (days ago / days from now), so "today" and "this week" stay true after
every reset. All ids are fixed so a reset always gives the same rows.
"""

from typing import Any

from app.enums import ChallengeStatus, Delivery, DropOffRoute, DropOffStatus, ItemRoute, ItemStatus, ListingStatus

ADMIN_ID, NOORA, ELIAS, AINO, VILLE, MARI = 1, 2, 3, 4, 5, 6

# (id, name, email) — the admin row comes from ADMIN_EMAIL / ADMIN_PASSWORD.
MEMBERS: list[tuple[int, str, str]] = [
    (NOORA, "Noora P.", "noora@example.com"),
    (ELIAS, "Elias R.", "elias@example.com"),
    (AINO, "Aino L.", "aino@example.com"),
    (VILLE, "Ville H.", "ville@example.com"),
    (MARI, "Mari S.", "mari@example.com"),
]
ADMIN_NAME = "Lab desk"

# Garments: id -> (owner, type, fabric, size, issues, description, days_ago).
# Batches collected by the Lab are owned by the admin account and have no donor.
GARMENTS: dict[str, tuple[int, str, str | None, str | None, list[str], str, float]] = {
    # sold history
    "RF-0102": (AINO, "Jeans", "Denim", "Adult S–M", ["Hole or tear"], "Jeans, torn at both knees.", 20),
    "RF-0103": (AINO, "Jacket", "Denim", "Adult S–M", ["Out of style"], "Denim jacket with a boxy cut.", 20),
    "RF-0104": (VILLE, "Sweater / knit", "Wool / knit", "Adult L–XL", ["Hole or tear"], "Wool sweater, moth holes at the hem.", 19),
    "RF-0105": (VILLE, "Jeans", "Denim", "Adult S–M", ["Hole or tear"], "Jeans, tear at the left knee.", 19),
    "RF-0106": (ELIAS, "Shirt", "Woven cotton", "Adult S–M", ["Stain"], "Striped shirt, stain on the front.", 18),
    "RF-0107": (MARI, "Sweater / knit", "Wool / knit", "Adult S–M", ["Pilled or stretched"], "Pilled wool sweater.", 18),
    "RF-0108": (ELIAS, "Jeans", "Denim", "Adult L–XL", ["Doesn't fit"], "Jeans that no longer fit.", 16),
    "RF-0109": (AINO, "Jacket", "Denim", "Adult L–XL", ["Broken zip or button"], "Denim jacket, buttons missing.", 15),
    "RF-0110": (ELIAS, "Jeans", "Denim", "Adult S–M", ["Faded"], "Faded jeans.", 14),
    "RF-0119": (NOORA, "Trousers", "Corduroy", "Adult L–XL", ["Hole or tear"], "Corduroy trousers, worn at the seat.", 14),
    "RF-0133": (NOORA, "T-shirt", "Cotton jersey", "Adult L–XL", ["Nothing, just unused"], "9 cotton T-shirts.", 13),
    "RF-0141": (MARI, "T-shirt", "Cotton jersey", "Adult S–M", ["Out of style"], "Striped cotton tops.", 12),
    # live / hidden listings
    "RF-0112": (ELIAS, "Sweater / knit", "Wool / knit", "Adult S–M", ["Hole or tear"], "Wool sweater, holes at the elbows.", 17),
    "RF-0117": (AINO, "Jacket", "Denim", "Adult L–XL", ["Out of style"], "Heavy denim jacket.", 17),
    "RF-0121": (VILLE, "Trousers", "Corduroy", "Adult L–XL", ["Hole or tear"], "Corduroy trousers, worn at the seat.", 12),
    "RF-0126": (VILLE, "Other", "Woven cotton", "Large flat piece", ["Nothing, just unused"], "Four fabric offcuts.", 11),
    "RF-0129": (MARI, "T-shirt", "Cotton jersey", "Adult S–M", ["Out of style"], "A striped top.", 10),
    "RF-0138": (ELIAS, "Flannel shirt", "Flannel", "Adult L–XL", ["Stain"], "Flannel shirt, stain on one sleeve.", 8),
    # open challenges
    "RF-0145": (ADMIN_ID, "Flannel shirt", "Flannel", "Adult L–XL", ["Nothing, just unused"], "Batch of 6 flannel shirts, washed. Enough for 4 covers.", 3),
    "RF-0146": (MARI, "T-shirt", "Cotton jersey", "Adult L–XL", ["Nothing, just unused"], "9 cotton T-shirts, already cut into strips at the Lab.", 5),
    "RF-0147": (AINO, "Jacket", "Denim", "Adult L–XL", ["Out of style"], "One heavy denim jacket, size L, with brass buttons.", 6),
    "RF-0148": (ADMIN_ID, "Towel, bedding or curtain", "Linen", "Large flat piece", ["Faded"], "Two linen curtains, faded on one side. Good for 8 bags.", 8),
    "RF-0149": (VILLE, "Trousers", "Corduroy", "Adult L–XL", ["Pilled or stretched"], "Two pairs of corduroy trousers, worn at the seat.", 10),
    # Noora's returned piece
    "RF-0150": (NOORA, "Jeans", "Denim", "Adult L–XL", ["Hole or tear"], "Jeans, torn at the hem.", 9),
    # QC queue
    "RF-0153": (AINO, "Jacket", "Denim", "Adult S–M", ["Out of style"], "Denim jacket.", 6),
    "RF-0155": (VILLE, "Sweater / knit", "Wool / knit", "Adult S–M", ["Hole or tear"], "Wool sweater, hole at the elbow.", 5),
    "RF-0158": (ELIAS, "Flannel shirt", "Flannel", "Adult S–M", ["Faded"], "A flannel shirt.", 4),
    "RF-0160": (MARI, "T-shirt", "Cotton jersey", "Adult S–M", ["Out of style"], "3 striped cotton tops. Elastic is supplied.", 9),
    "RF-0161": (NOORA, "Jeans", "Denim", "Adult S–M", ["Hole or tear"], "Jeans, tear above the right knee.", 3),
    # in progress / drop-offs
    "RF-0154": (VILLE, "Jeans", "Denim", "Adult L–XL", ["Doesn't fit"], "Two pairs of jeans.", 2),
    "RF-0156": (MARI, "Flannel shirt", "Flannel", "Adult L–XL", ["Stain"], "Soft brushed cotton, size L. Small stain on the left cuff.", 1),
    "RF-0157": (NOORA, "Jeans", "Denim", "Adult L–XL", ["Hole or tear"], "Size 32, hole at the left knee.", 4),
    "RF-0159": (NOORA, "Flannel shirt", "Flannel", "Adult S–M", ["Doesn't fit"], "Flannel shirt that no longer fits.", 0.2),
}

# The scan profile seen on the Scan screen for Noora's jeans.
PROFILES: dict[str, dict[str, Any]] = {
    "RF-0157": {
        "where": ["Knees / lower legs"],
        "condition": "Damaged",
        "damage_size": "Large or torn apart",
        "photos": {},
        "route_a": {"goal": "bag_accessory", "tools": ["needle_thread", "scissors"], "skill": "some", "time": "afternoon"},
    },
}

# Items: id -> (garment, title, route, maker, donor, status, project_id, days_ago).
# maker None = the Lab makes it. For DIY the member is both maker and donor of their own garment.
D, L, C = ItemRoute.diy, ItemRoute.lab, ItemRoute.challenge
S = ItemStatus
ITEMS: dict[int, tuple[str, str, ItemRoute, int | None, int | None, ItemStatus, str | None, float]] = {
    # live / hidden listings
    1: ("RF-0138", "Flannel cushion cover", D, ELIAS, ELIAS, S.listed, "envelope_cushion_cover", 3),
    2: ("RF-0129", "Scrunchie set of three", L, None, MARI, S.listed, "scrunchie_set", 6),
    3: ("RF-0126", "Patchwork laptop sleeve", D, VILLE, VILLE, S.listed, "patchwork_laptop_sleeve", 7),
    4: ("RF-0117", "Denim work apron", D, AINO, AINO, S.listed, "denim_work_apron", 14),
    5: ("RF-0112", "Sweater-sleeve mittens", L, None, ELIAS, S.listed, "sleeve_mittens", 14),
    6: ("RF-0121", "Corduroy pencil roll", L, None, VILLE, S.listed, "pencil_roll", 7),
    # sold history (Noora's three sales first)
    7: ("RF-0133", "T-shirt yarn bath mat", D, NOORA, NOORA, S.sold, "tshirt_yarn_bath_mat", 8),
    8: ("RF-0141", "Scrunchie set", C, NOORA, MARI, S.sold, "scrunchie_set", 6),
    9: ("RF-0119", "Corduroy pencil roll", L, None, NOORA, S.sold, "pencil_roll", 5),
    23: ("RF-0102", "Jeans-leg tote", L, None, AINO, S.sold, "jeans_leg_tote_sewn", 13),
    24: ("RF-0103", "Denim work apron", D, AINO, AINO, S.sold, "denim_work_apron", 13),
    25: ("RF-0105", "Jeans-leg tote", D, VILLE, VILLE, S.sold, "jeans_leg_tote_sewn", 12),
    26: ("RF-0104", "Sweater-sleeve mittens", L, None, VILLE, S.sold, "sleeve_mittens", 10),
    27: ("RF-0107", "Sweater-sleeve mittens", L, None, MARI, S.sold, "sleeve_mittens", 4),
    28: ("RF-0106", "Scrunchie set of three", L, None, ELIAS, S.sold, "scrunchie_set", 4),
    29: ("RF-0108", "Jeans-leg tote", L, None, ELIAS, S.sold, "jeans_leg_tote_sewn", 2),
    30: ("RF-0109", "Denim work apron", D, AINO, AINO, S.sold, "denim_work_apron", 0.15),
    31: ("RF-0110", "Jeans-leg tote", D, ELIAS, ELIAS, S.sold, "jeans_leg_tote_sewn", 0.05),
    # QC queue (5)
    10: ("RF-0161", "Jeans-leg tote", D, NOORA, NOORA, S.qc_waiting, "jeans_leg_tote_sewn", 2 / 24),
    11: ("RF-0160", "Scrunchie sets", C, NOORA, MARI, S.qc_waiting, "scrunchie_set", 5 / 24),
    12: ("RF-0158", "Flannel cushion cover", D, ELIAS, ELIAS, S.qc_waiting, "envelope_cushion_cover", 1),
    13: ("RF-0155", "Sweater-sleeve mittens", L, None, VILLE, S.qc_waiting, "sleeve_mittens", 0.25),
    14: ("RF-0153", "Denim work apron", D, AINO, AINO, S.qc_waiting, "denim_work_apron", 2),
    # Noora: making (step 3 of 7) and returned with feedback
    15: ("RF-0157", "Jeans-leg tote", D, NOORA, NOORA, S.making, "jeans_leg_tote_sewn", 1),
    16: ("RF-0150", "Denim pencil case", D, NOORA, NOORA, S.returned, "denim_pencil_case", 2),
    # open challenges: nobody makes them yet
    17: ("RF-0145", "Flannel shirts into cushion covers", C, None, None, S.making, "envelope_cushion_cover", 2),
    18: ("RF-0146", "T-shirts into a yarn bath mat", C, None, MARI, S.making, "tshirt_yarn_bath_mat", 4),
    19: ("RF-0147", "Denim jacket into a work apron", C, None, AINO, S.making, "denim_work_apron", 5),
    20: ("RF-0148", "Linen curtains into produce bags", C, None, None, S.making, "produce_bag", 7),
    21: ("RF-0149", "Corduroy trousers into pencil rolls", C, None, VILLE, S.making, "pencil_roll", 9),
    # 9PX1 received: the Lab is making it
    22: ("RF-0154", "Denim patchwork tote", L, None, VILLE, S.making, "patchwork_tote", 1),
}

# Listings: id -> (item, title, category, price_cents, source_text, status, days_ago)
LS = ListingStatus
LISTINGS: dict[int, tuple[int, str, str, int, str, ListingStatus, float]] = {
    1: (1, "Flannel cushion cover", "Home", 1100, "a flannel shirt", LS.live, 3),
    2: (2, "Scrunchie set of three", "Accessories", 500, "a striped top", LS.live, 6),
    3: (3, "Patchwork laptop sleeve", "Bags", 1600, "four fabric offcuts", LS.live, 7),
    4: (4, "Denim work apron", "Home", 1900, "a denim jacket", LS.live, 14),
    5: (5, "Sweater-sleeve mittens", "Accessories", 1200, "a wool sweater", LS.live, 14),
    6: (6, "Corduroy pencil roll", "Accessories", 700, "corduroy trousers", LS.hidden, 7),
    7: (7, "T-shirt yarn bath mat", "Home", 1800, "9 cotton T-shirts", LS.sold, 8),
    8: (8, "Scrunchie set", "Accessories", 500, "striped cotton tops", LS.sold, 6),
    9: (9, "Corduroy pencil roll", "Accessories", 700, "corduroy trousers", LS.sold, 5),
    10: (23, "Jeans-leg tote", "Bags", 1400, "a pair of jeans", LS.sold, 13),
    11: (24, "Denim work apron", "Home", 1900, "a denim jacket", LS.sold, 13),
    12: (25, "Jeans-leg tote", "Bags", 1400, "a pair of jeans", LS.sold, 12),
    13: (26, "Sweater-sleeve mittens", "Accessories", 1200, "a wool sweater", LS.sold, 10),
    14: (27, "Sweater-sleeve mittens", "Accessories", 1200, "a wool sweater", LS.sold, 4),
    15: (28, "Scrunchie set of three", "Accessories", 500, "a striped shirt", LS.sold, 4),
    16: (29, "Jeans-leg tote", "Bags", 1400, "a pair of jeans", LS.sold, 2),
    17: (30, "Denim work apron", "Home", 1900, "a denim jacket", LS.sold, 0.15),
    18: (31, "Jeans-leg tote", "Bags", 1400, "a pair of jeans", LS.sold, 0.05),
}

# Orders: id -> (buyer, delivery, listing ids, days_ago). OR-2041 is the demo's next order.
P, POST = Delivery.pickup, Delivery.post
POST_CENTS = 490
ORDERS: dict[str, tuple[int, Delivery, list[int], float]] = {
    "OR-2031": (ELIAS, P, [10, 11], 13),
    "OR-2032": (MARI, POST, [12], 12),
    "OR-2033": (AINO, P, [13], 10),
    "OR-2034": (VILLE, P, [7], 8),
    "OR-2035": (ELIAS, P, [8], 6),
    "OR-2036": (AINO, POST, [9], 5),
    "OR-2037": (NOORA, P, [14, 15], 4),
    "OR-2038": (MARI, P, [16], 2),
    "OR-2039": (VILLE, POST, [17], 0.1),
    "OR-2040": (NOORA, P, [18], 0.04),
}

# Payouts: (id, user, amount_cents, status, days_ago). Noora: €15.30 earned − €8.00 paid = €7.30 ready.
PAYOUTS: list[tuple[int, int, int, str, float]] = [
    (1, NOORA, 800, "paid", 7),
    (2, AINO, 1500, "requested", 1),
]

# Challenges: id -> (item, title, material, level, tools, est_earning_cents, status, claimed_by,
#                    days_since_created, days_left)
CS = ChallengeStatus
CHALLENGES: dict[str, tuple[int, str, str, str, list[str], int, ChallengeStatus, int | None, float, float]] = {
    "CH-031": (17, "Flannel shirts into cushion covers", "Batch of 6 flannel shirts, washed. Enough for 4 covers.", "Medium", ["Sewing machine"], 700, CS.open, None, 2, 12),
    "CH-030": (18, "T-shirts into a yarn bath mat", "9 cotton T-shirts, already cut into strips at the Lab.", "Easy", ["Crochet hook"], 1190, CS.open, None, 4, 10),
    "CH-028": (19, "Denim jacket into a work apron", "One heavy denim jacket, size L, with brass buttons.", "Medium", ["Sewing machine"], 1260, CS.open, None, 5, 9),
    "CH-027": (20, "Linen curtains into produce bags", "Two linen curtains, faded on one side. Good for 8 bags.", "Easy", ["Sewing machine"], 490, CS.open, None, 7, 7),
    "CH-025": (21, "Corduroy trousers into pencil rolls", "Two pairs of corduroy trousers, worn at the seat.", "Easy", ["Needle and thread"], 420, CS.open, None, 9, 5),
    "CH-022": (11, "Breton tops into scrunchie sets", "3 striped cotton tops. Elastic is supplied.", "Easy", ["Needle and thread"], 280, CS.submitted, NOORA, 9, 9),
}
CHALLENGE_CLAIMED_DAYS_AGO = {"CH-022": 5}

# Drop-offs: code -> (garment, route, status, received_by, days_ago, challenge_draft)
DROP_OFFS: dict[str, tuple[str, DropOffRoute, DropOffStatus, int | None, float, dict[str, Any] | None]] = {
    "4K7Q": ("RF-0159", DropOffRoute.lab, DropOffStatus.waiting, None, 0.2, None),
    "7RM2": (
        "RF-0156",
        DropOffRoute.challenge,
        DropOffStatus.waiting,
        None,
        1,
        {
            "challenge_id": "CH-032",
            "title": "Flannel shirt into cushion covers",
            "project": "Envelope cushion cover",
            "level": "Medium",
            "tools": ["Sewing machine"],
            "notes": "Soft brushed cotton, size L. Small stain on the left cuff.",
        },
    ),
    "9PX1": ("RF-0154", DropOffRoute.lab, DropOffStatus.received, ADMIN_ID, 2, None),
}

# QC reviews: (id, item, decision, checklist, feedback, days_ago)
QC_REVIEWS: list[tuple[int, int, str, dict[str, bool], str, float]] = [
    (
        1,
        16,
        "return",
        {"seams": False, "threads": True, "matches_guide": True, "clean_safe": True},
        "The bottom seam is coming loose at one corner. Re-stitch it with smaller back-stitches, then resubmit.",
        2,
    ),
]

# Guide for Noora's jeans (item 15): the rulebook template of this project, Lab-verified, steps 1-2 done.
GUIDE_ITEM = 15
GUIDE_PROJECT = "jeans_leg_tote_sewn"
GUIDE_STEPS_DONE = [1, 2]
