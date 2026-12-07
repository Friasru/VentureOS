# Shop report: feeder-season (working name), design (a)

Date: 2026-12-04. Brief: `work/briefs/2026-12-04-linework-winter-to-galentine-line-art.md`.
Saved by the orchestrator from shop-designer's text report. Credits spent: 0 (no Higgsfield call). No listing, store
or product created.

## Owner must know first
1. Do not use "Feeder Season" publicly: sparkbirdclub.com sells a "Winter Is Just Feeder Season Tee" ($39.95).
   https://sparkbirdclub.com/products/winter-feeder-season
2. "Little bird" removed: many USPTO LITTLE BIRD records; EUIPO 019430406 covers classes 21 and 25.
3. Print PNGs: the agent's first export had a white background. The orchestrator fixed `scripts/shop/render_svg.py`
   (transparent by default, `--opaque` for mockups) and re-rendered `art_4500x5400.png` and
   `art_light_4500x5400.png` with transparent backgrounds (corner alpha 0, checked).

## Trend re-check (2026-12-04)
- https://bestlifeonline.com/tractor-supply-bird-gifts-dec-4-2026/ (2026-12-04)
- https://www.theoutdoorwire.com/releases/2026/12/december-is-the-start-of-bird-feeding-season/ (2026-12-02)
Shows live winter-feeder interest and gifting; does not measure line-art merch demand.

## Design
- A1 "Looking up" (picked): round puffed bird facing left, head tilted to three snow dots, bare twig, one unbroken
  slightly wobbly line, no text, no crest/leaves. A2 "Tucked" rejected (beak/eye lost at chest size).
- Inks: charcoal #2B2A28 (art.svg) for light blanks; bone #F1EADB, slightly heavier (art_light.svg) for dark blanks.
- Line weight at 3.75 in chest print: ~0.066 in dark, ~0.074 in light (above 0.05 in). Supplier minimum not confirmed.
- Generator `build_art.py` asserts one path, 3 dots, no raster, no text, one colour.

## Files (`work/shop/feeder-season/`)
art.svg, art_light.svg, art_4500x5400.png (transparent), art_light_4500x5400.png (transparent), mockup_mug.svg +
mockup_mug_1200.png, mockup_tee.svg + mockup_tee_1200.png (labelled "illustrative mockup"), build_art.py.

## Listing draft (descriptive titles only)
- Mug title: Winter Bird Mug, One Line Drawing Bird on a Twig, Minimalist Bird Lover Gift, Bird Watcher Coffee Mug, Backyard Bird Line Art
- Mug tags: bird lover gift, bird watcher gift, winter bird mug, one line drawing, line art mug, minimalist bird, bird on branch mug, backyard birds, birdwatching mug, nature lover gift, gift for grandma, cozy winter mug, bird coffee mug
- Tee title: Minimalist Bird Shirt, Left Chest One Line Drawing Bird Tee, Bird Watcher Gift, Winter Bird Lover T-Shirt, Simple Line Art Nature Tee
- Tee tags: bird lover gift, bird watcher gift, winter bird shirt, one line drawing, line art tee, minimalist bird, left chest bird, backyard birds, birding shirt, nature lover gift, gift for grandpa, cozy winter tee, bird shirt
- Description: "A small round bird, puffed up against the cold, sits on a bare twig while three flakes of snow drift past. It is drawn in one unbroken, slightly wobbly line, with no words and no fuss. Made for the person who keeps the feeder full all winter and knows every visitor by sight. It is a quiet gift for a bird watcher, a nature lover, or a parent or grandparent who starts the day at the kitchen window. The design is original and drawn in-house."
- Mug: 11 oz white ceramic, one bird each side of the handle (~3 in tall). Tee: left chest ~3.5-4 in, DTG/DTF.
- Price assumptions: mug $20, tee $26. Unit cost and supplier UNKNOWN until quoted. Etsy 20-char tag limit assumed.

## Observed price bands (third-party, Exa excerpts, 2026-12-04, unverified)
- Tees ~$12-40, mostly $23-32 full price (e.g. https://www.etsy.com/listing/4575361108/winter-chickadee-shirt-bird-lover-t $28.99; https://www.etsy.com/listing/4417465674/magpie-bird-line-art-shirt-vintage $31.99).
- Mugs ~$8-17 (e.g. https://www.etsy.com/listing/1838141205/winter-cardinals-mug-beautiful-red-birds $17.24). At $20 the mug is above most comps.

## Trademark pre-check (input for the human, not clearance; Exa only, no direct USPTO/EUIPO search)
| Term / motif | Result |
|---|---|
| "Feeder Season" | Marketplace use (sparkbirdclub tee). Don't use. |
| "Little Bird" | 24 USPTO records incl. Next Retail 50159170; EUIPO 019430406 classes 21/25. Removed. |
| "Songbird(s)" | SONGBIRDS 97789908, tees/hats, shown registered 2023-02-10. Not used. |
| "one line drawing" / "continuous line" / "line art" | No class 21/25 word marks found via Exa. |
| Bird-on-branch motif | Charles Tyrwhitt reg 5870638 (lapwing on branch with leaves, class 25, live). Ours differs (no crest, no leaves, round body) but sits in the left-chest logo spot: human look needed. Others: SONGBIRD & TWIG 4383640 (cancelled 2020), BIRDIFUL DAY (status not checked), Twitter bird (flying silhouette, unlike ours). |
| Simple bird shapes (copyright) | US Copyright Office refused Allbirds' minimal stylized bird as too simple (background). |

## Human-only steps
1. IP review (incl. the Charles Tyrwhitt left-chest question; direct USPTO/EUIPO search).
2. Supplier quote (unit cost, blanks, mug print area, minimum line weight, DTG vs DTF), then final print-area export.
3. Store connection.
4. Listing approval (final title and tags).

## CEO review round 1 (2026-12-05)
Verdict BLOCKED (work/reviews/feeder-season/ceo_review.json). Fix applied by shop-designer: both print PNGs
re-rendered with 300 DPI metadata (scripts/shop/render_svg.py now writes dpi=(300,300); --check passes).
New sha256: art_4500x5400.png 95dd92f5c73f283cfbf1442e503fd93d389ce0849e10ccd8b6aaadfd21228e18,
art_light_4500x5400.png 20c98934945906d83fedb414cfc20e2e4c74f194a8d0c0aa4edabf519ad6d0ec.
Still blocked on the owner: print-on-demand account + store (SHOP_PLATFORM_API_KEY), then the shop adapter build,
provider mockups and draft-product link; a real photo needs a sample order (spending).
