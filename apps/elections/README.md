# India Votes, part 1: The Delimitation Calculator

**Who would gain seats if India redrew its electoral map?** Lok Sabha seats are still shared
among states on the 1971 census. This page shows how many people each state's MP represents
(1971, 2011, projected 2026) and how seats would move under each redrawing scenario: keep 543,
expand by population (e.g. 815 or 850), or the same rise everywhere.

Live: https://manishkkk18.github.io/data/india/elections/

Plan: the "India Votes — Electoral Data Project Plan" doc. Next parts: fortresses/swing seats/
bellwethers, and votes vs seats (from TCPD Lok Dhaba).

A static site (HTML + CSS + D3, no build step), like `apps/monsoon` and
`apps/manufacturing-insights`. `scripts/build-site.sh` copies it (without `scripts/`) to
`_site/india/elections/` and adds the shared support card.

```
apps/elections/
  index.html  favicon.svg
  css/votes.css      all styling ("ballot paper"; colour tokens at the top)
  js/alloc.js        the seat arithmetic (pure functions)
  js/main.js         hero figures, people-per-MP chart, calculator, regions
  vendor/d3.min.js   d3 7.9.0 (the same pinned copy as Monsoon)
  data/states.json   34 units: seats, population 1971 / 2011 / 2026 (written by scripts/build.py)
  scripts/           the data pipeline (Python)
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

Largest-remainder apportionment, at least one seat each. "Small states and UTs keep their
seats" applies Article 81(1)(b)'s proviso (states of 60 lakh or fewer) and keeps UT seats
other than Delhi and J&K/Ladakh. At 543 and 815 seats on the 2011 census the results match
PRS's published projection within rounding (PRS's table adds up to 548 and 813).

## Colours

Gain/loss `#0b8a78` / `#d2601a` pass the dataviz validator on `#f7f5ef` (CVD ΔE 11.1, both
≥ 3:1). The years are a sequential violet ramp (1971 light → 2026 dark); the lightest is under
3:1, so the chart has a legend, tooltips and a full table.
