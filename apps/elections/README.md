# India Votes, part 1: The Delimitation Calculator

**Who would gain seats if India redrew its electoral map?** Lok Sabha seats are still shared
among states on the 1971 census. This page shows how many people each state's MP represents
(1971, 2011, projected 2026) and how seats would move under each redrawing scenario: keep 543,
the 2026 bill's design (815 state seats + UTs), an illustrative total shared by population, or
the same rise everywhere. A tile map, the "vote value gap" and shareable scenario links sit on
top of that.

Live: https://manishkkk18.github.io/data/india/elections/

Plan: the "India Votes — Electoral Data Project Plan" doc. Next parts: fortresses/swing seats/
bellwethers, and votes vs seats (from TCPD Lok Dhaba).

A static site (HTML + CSS + a small D3 bundle, no build step at deploy), like `apps/monsoon` and
`apps/manufacturing-insights`. `scripts/build-site.sh` copies it (without `scripts/`) to
`_site/india/elections/` and adds the shared support card.

```
apps/elections/
  index.html  favicon.svg
  css/votes.css      all styling ("ballot paper"; light + dark colour tokens, 8px spacing scale)
  js/alloc.js        the seat arithmetic (pure functions)
  js/tiles.js        tile-map layout: one square per state/UT on a 10 x 7 grid
  js/main.js         hero, people-per-MP chart, calculator (tile map, bars, table), regions
  js/ui/             reusable UI pieces (also for part 2): motion.js (tweens, count-up,
                     reduced motion), seg.js (sliding segmented control), combobox.js,
                     sheet.js (bottom sheet on <dialog>), progress.js (nav progress)
  tests/             node tests for js/alloc.js
  vendor/d3-lite.min.js  only the d3 7.9.0 modules the page uses (19 KB gzipped vs 93 KB)
  data/states.json   34 units: seats, population 1971 / 2011 / 2026 (written by scripts/build.py)
  scripts/           the data pipeline (Python); scripts/d3-lite/ rebuilds the d3 bundle
```

The share image (`/india/og/elections.jpg`) and the home-page card images live with the home
page (`apps/home/public/`), made by `ONLY=elections npm run capture` in `apps/home`.

## Refreshing the data

The sources are fixed (they change only when Census 2027 is published). From
`apps/elections/scripts/`:

```bash
python -m venv .venv
.venv/Scripts/pip install -r requirements.txt   # macOS/Linux: .venv/bin/pip
.venv/Scripts/python fetch.py   # Census A-02 table + MoHFW projection report -> raw/
.venv/Scripts/python build.py   # -> ../data/states.json (checks totals against the all-India rows)
```

- **1971, 2011**: Census of India 2011, Table A-02 "Decadal variation in population 1901–2011"
  (2011 boundaries), https://censusindia.gov.in/nada/index.php/catalog/43333
- **2026**: Report of the Technical Group on Population Projections 2011–2036 (National
  Commission on Population, MoHFW), Table 21, 1 March 2026.
- **Seats**: `scripts/seats.csv` (Delimitation Order 2008; AP/Telangana 2014; J&K/Ladakh 2019).

States split after 1971 are kept together (AP + Telangana, J&K + Ladakh, DNH + Daman & Diu) so
the three years compare like with like.

## The arithmetic (js/alloc.js)

Largest-remainder apportionment, at least one seat each. The scenarios:

| Scenario | Hash | What it does |
|---|---|---|
| Keep 543 seats | `#calc=same-2011-keep` | 543 shared among all units by population |
| Bill's design | `#calc=bill-2011-keep` | 815 shared among the 28 states only; UTs hold today's 19 (the bill set only a cap of 35, so this is an assumption, stated on the page): 834 in all |
| Illustrative total | `#calc=expand-815-2011-keep-noloss` | any total (543–1000) shared among all units; optional "no state below today" |
| Same rise everywhere | `#calc=uniform-50-2011` | every unit × (1 + rise), rounded half up; no population rule, so the small-state toggle is disabled |

The hash is `mode[-total or rise]-base[-keep or all][-noloss]`; opening such a link restores the
scenario and scrolls to the calculator, and "Copy link to this scenario" writes it.

- **Small states and UTs keep their seats**: Article 81(1)(b)'s proviso (states of 60 lakh or
  fewer) and UT seats other than Delhi and J&K/Ladakh, which Parliament sets.
- **Uniform +50% totals 822, not 815**: 543 × 1.5 = 814.5, and each of the 15 units with an odd
  number of seats rounds up by half a seat (1-seat UTs become 2).
- **Women's seats**: one-third of the House nationally (181 of 543, 272 of 815); per state the
  table shows about one-third, rounded (Article 330A), which need not add up to the national figure.
- **Vote value gap**: most ÷ fewest people per MP among states of over 60 lakh (1.8× on 2026
  projections with today's seats: Rajasthan vs Kerala).

## Tests

```bash
node apps/elections/tests/alloc.test.mjs
```

Checks that totals always equal the seats requested; that 543 seats on 1971 population give back
today's seats within ±1 for every state (except Delhi and J&K/Ladakh, whose seats Parliament and
J&K's special status set, not the formula); that uniform +50% totals 822; that the bill's design
gives exactly 815 state seats; and that 543 and 815 on the 2011 census stay within ±1 seat of
PRS's published table for every state (PRS's columns add up to 548 and 813 after rounding).

## Data notes

The projection report's 2026 figure for Dadra & Nagar Haveli and Daman & Diu (15.4 lakh, 2.6×
its 2011 count) is as published in Table 21 (836k + 705k); the same table keeps rising to 2036.
It changes no result, since these UTs keep their seats; the page notes it.

## Interface

- **Motion**: charts update in place with keyed D3 joins; bars, tile fills and the stat numbers
  tween over ~350 ms (ease-out) and interrupt cleanly on rapid changes; tiles that changed pulse.
  The first render is instant. Under `prefers-reduced-motion` every transition, count-up, pulse
  and fade is instant (checked with Chrome's media emulation).
- **Layout**: from 1100 px the calculator is two columns, settings and stat cards sticky on the
  left; on phones a bottom summary bar ("Bill's design · 834 seats · UP +58") opens the settings
  as a bottom sheet (`<dialog>`: focus trap, Esc, swipe down or tap outside to close).
- **Find your state**: an ARIA combobox; the choice highlights the state in the tile maps, bars,
  dumbbell chart and table, shows a personal card, and goes in the link (`&state=KL`).
- **Links**: `#calc=bill-2011-keep&state=TN` restores scenario and state.
- **Pin to compare**: dashed outlines behind the bars and a Δ column in the table.
- **d3 bundle**: `cd scripts/d3-lite && npm ci && npm run build` rebuilds `vendor/d3-lite.min.js`
  from pinned module versions (esbuild). Add to `entry.js` if the page starts using another
  d3 function.

Lighthouse (mobile, local server with gzip as on GitHub Pages, 3 runs): performance 86–89,
accessibility 100, best practices 100; total blocking time 0 ms. What remains is first paint
over the simulated slow network (render-blocking CSS, including the shared support-card stylesheet).

## Colours

Light: gain/loss `#0b8a78` / `#d2601a` pass the dataviz validator on `#f7f5ef` and the white
cards (CVD ΔE 11.1, both ≥ 3:1). Dark (`#16151b`): `#16a08a` / `#de6c2c` (CVD ΔE 12.3, both
≥ 3:1). Years: 1971 is a hollow ring (shape, not colour), 2011 vs 2026 filled dots differ by
normal-vision ΔE 19 (light) and 27 (dark). Changed tiles also get a dashed outline and, where
there is room, a ▲/▼ shape, so gain/loss never relies on colour alone.
