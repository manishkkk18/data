# India Votes, part 2: Fortresses, Swing Seats and Growth

Every Lok Sabha seat's winners since 1977: which seats one party never loses, which change
hands every time, which vote with the government, and whether seats that elect the ruling
party's MP grow faster (night lights). Neutral by design: identical treatment of every party,
no predictions, no verdicts.

Live: https://manishkkk18.github.io/data/india/elections/seats/ (part 1: `../`)

A static page like part 1 (HTML + CSS + a small D3 bundle, no build step at deploy). It reuses
part 1's stylesheet (`../css/votes.css`) and UI components (`../js/ui/`), with its own accent
and party palette in `css/seats.css`. `scripts/build-site.sh` copies `index.html css js vendor`
and `data/web/` to `_site/india/elections/seats/` and adds the support card.

```
seats/
  index.html  css/seats.css  js/main.js
  vendor/d3-seats.min.js   d3 7.9.0 subset incl. d3-geo (../scripts/d3-lite: npm run build:seats)
  vendor/topojson-client.min.js
  data/            results.csv, seats.csv, turnout.csv, seat_history.json, pc_nightlights.csv,
                   growth.json, validation.md, party_families_report.md (all written by scripts/)
  data/web/        what the page reads: seats.json, growth.json, pcs.topo.json, the CSV download
  scripts/         the pipeline (Python); raw/ is not committed (fetch.py re-downloads it)
  tests/           test_history.py, test_results.py (python tests/<file>)
```

## Pipeline

```bash
cd apps/elections/seats/scripts
python fetch.py          # ECI reports (1977-2024) + DataMeet boundaries -> raw/
python build.py          # parse + assemble -> ../data/results.csv, seats.csv, turnout.csv
python validate.py       # vs ECI's own tables -> ../data/validation.md (must say "all checks pass")
python families_report.py
python history.py        # -> ../data/seat_history.json
python growth.py         # needs ../data/pc_nightlights.csv -> ../data/growth.json
python page_data.py      # -> ../data/web/
npx mapshaper@0.6.102 raw/datameet/india_pc_2019_simplified.geojson -filter-fields pc_id \
  -simplify 18% keep-shapes -clean -o format=topojson quantization=1e5 ../data/web/pcs.topo.json
```

Python: `pdfplumber`, `xlrd`, `openpyxl` for parsing; the Night Lights pipeline's requirements
plus `statsmodels` for `nightlights_pc.py` and `growth.py`.

**Night lights** (`pc_nightlights.csv`): GitHub Actions → "India Votes constituency night
lights" (`.github/workflows/elections-nightlights.yml`, run on this branch) downloads NASA's
yearly Black Marble images with the repository's `EARTHDATA_TOKEN` and runs
`nightlights_pc.py`, which measures every 2008 constituency with the Night Lights code
(`nightlights.zonal`). Constituency totals match the district totals within 0.33–0.45% every
year 2015–2025 (`pc_nightlights_check.json`).

## Sources and decisions

- **Results**: Election Commission of India statistical reports (eci.gov.in). PDFs 1977–2014
  (`parse_pdf.py`, rows rebuilt from word positions), Excel 2019 and 2024 (`parse_excel.py`).
  2014's Excel omits Odisha and Chhattisgarh, so 2014 comes from the PDF. Every election's
  seat count, and every national party's seats and votes, match ECI's own tables exactly.
- **Not Lok Dhaba**: lokdhaba.ashoka.edu.in refused connections from our network, so the page
  is built on ECI's reports directly.
- **Seat IDs**: 2009–2024: DataMeet `pc_id` (matched by name; `mapping/seat_aliases.csv`).
  1977–2004: pre-2000 state + the 1977–99 number (2004 renumbered Bihar, MP and UP after the
  2000 splits: matched by name). Assam and J&K 2024 (redrawn 2022–23) are their own seats.
  Across a redraw, seats are linked only by an exact name match, shown with a break.
- **Party families** (`mapping/party_families.csv`): renames joined; splits and unclear
  successions flagged and never joined; independents are never a family. ECI's party codes are
  not unique (e.g. "CPIM" with the Saw symbol in 2014/2019): national-party codes without the
  party's reserved symbol are relabelled.
- **Bellwether**: the winner's family led the government formed after that election
  (`mapping/governments.csv`); 1996 is not scored.
- **Growth** (`growth.py`): log change in the seat's sum of lights over the term (2014 term:
  2015→2019; 2019 term: 2019→2024), OLS with state fixed effects and baseline brightness,
  standard errors clustered by state; robustness with the NDA (`mapping/coalitions.csv`,
  checked: 336 and 353 seats); close elections (margin under 5%) as a local regression
  discontinuity. Result: no clear difference (pooled within-state +2.9 points, 95% range
  −1.9 to 7.7).
- **Growth map**: the map's "Night-lights growth" mode shows each 2008 constituency's raw
  growth over the 2014 or 2019 term (same measure as `growth.py`, shown as % change) in five
  equal-count groups for that term, one hue. It accounts for nothing (states, starting
  brightness, parties); the alignment comparison is in section 3.
- **Colours**: on a map any two parties can be neighbours, so the party palette must pass the
  dataviz validator for all pairs: only 4 colours do, in both modes. The 4 party families
  with the most seats in 2009–2024 get them (nearest their usual colour); all others are grey
  and always labelled.
