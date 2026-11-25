# ReFashion Lab — App Mockups v2 (final, 25 Nov 2026)

These `.dc.html` files are design-canvas components: they need the canvas runtime and do not open as plain web pages.
Use them as the reference for layout, copy, colours, states and seed data. Live canvas (view only): https://claude.ai/artifact/H6e8FF445UAYLf35x9Wb8p

## Screen → file → app route
| Screen | File | Route |
| --- | --- | --- |
| Sign in / create account (Member / Lab staff toggle) | Main.dc.html | /signin, /signup |
| Shared app bar (member and lab variants) | AppBar.dc.html | component |
| Home: give a garment + 3 routes | Home.dc.html | / |
| Route A: scan + project options | Scan.dc.html | /scan/:garmentId |
| Route A: guided steps | Guide.dc.html | /guide/:itemId |
| Route B: hand it to the Lab | HandToLab.dc.html | /drop-off/:itemId |
| Route C: post as a challenge | PostChallenge.dc.html | /challenge/new |
| Challenge board | Challenges.dc.html | /challenges |
| Marketplace | Market.dc.html | /market |
| Cart and checkout (simulated payment) | Checkout.dc.html | /checkout |
| My profile: items, status, earnings | Profile.dc.html | /profile |
| Lab: overview | LabOverview.dc.html | /lab |
| Lab: quality check | LabQC.dc.html | /lab/qc |
| Lab: challenges | LabChallenges.dc.html | /lab/challenges |
| Lab: marketplace | LabMarket.dc.html | /lab/market |

## Key behaviours
1. Sign-in toggle is a hint only; the server decides the role. Lab staff tab rejects member accounts. No demo-account buttons.
2. Member nav: Give a garment → Challenges → Marketplace → Cart → My profile.
3. Guided steps: one still illustration per technique with step text over it; garment note in an orange tag; Mark done locked until "Done when…" is ticked.
4. My profile shows each item's status trail (Making, In check, Returned with feedback, Listed, Sold) and earnings/payouts.
5. Lab console never opens member screens: Overview (pipeline, sales, drop-offs, reset), QC (approve / return / refine; approve locked until 4 checks), Challenges (take into Lab, withdraw, extend, new), Marketplace (hide/show, remove, add Lab-made product).
6. Checkout: Pay now → "payment simulated, no gateway" dialog → order confirmed.

## Demo script
Sign in as Noora (seeded member) → give a garment → Route A scan and guide → marketplace → checkout. Sign out, switch to Lab staff, sign in as admin → approve her piece in QC → it appears in the marketplace. Reset restores the seed.
