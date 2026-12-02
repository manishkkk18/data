"""Yearly night lights per Lok Sabha constituency (2008 boundaries), 2015 onwards.

Same data and method as the Night Lights app's district figures, so the two reconcile:
  - NASA Black Marble VNP46A4 annual composites, as cached by the Night Lights pipeline
    (apps/night-lights/data/raw/india_yearly/VNP46A4_<year>.tif; downloaded in GitHub Actions
    with the repository's EARTHDATA_TOKEN, see .github/workflows/elections-nightlights.yml);
  - nightlights.zonal.zonal_stats (exactextract, area-weighted pixels) and its coverage rule
    (values blanked where under 50% of the area was observed).
Boundaries: DataMeet india_pc_2019 (2008 delimitation; CC BY-SA 2.5 India, full detail for
measuring). Output: ../data/pc_nightlights.csv, ../data/pc_nightlights_check.json.

Check: for each year, the sum of lights over all constituencies should match the sum over
all districts (the district figures the Night Lights app publishes) to within ~1-2%; the two
sets of polygons cover the same country but differ along coasts and borders.

  python nightlights_pc.py --start 2015 --end 2025
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import geopandas as gpd
import pandas as pd

HERE = Path(__file__).parent
REPO = HERE.parents[3]
sys.path.insert(0, str(REPO / "apps" / "night-lights" / "pipeline"))
from nightlights import annual  # noqa: E402
from nightlights.config import LIT_THRESHOLD, STATS  # noqa: E402
from nightlights.zonal import apply_coverage_rule, zonal_stats  # noqa: E402

PC_SHP = HERE / "raw" / "datameet" / "india_pc_2019.shp"
SIMPLE = HERE / "raw" / "datameet" / "india_pc_2019_simplified.geojson"
OUT = HERE.parent / "data"


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--start", type=int, default=2015)
    p.add_argument("--end", type=int, default=2025)
    a = p.parse_args()

    # The full-detail file's fields are ST_NAME, PC_NAME, ST_CODE, PC_CODE and no pc_id, and its
    # codes differ from the simplified file's for Andhra Pradesh and Telangana (pre-2014 numbering).
    # So each shape gets its pc_id (the ID used everywhere else) by state + seat name.
    import difflib
    import re
    full = gpd.read_file(PC_SHP)
    simple = json.loads(SIMPLE.read_text(encoding="utf-8"))["features"]
    key = lambda s: re.sub(r"[^A-Z]", "", re.sub(r"\((SC|ST)\)", "", str(s).upper()))
    st_key = lambda s: key(s).replace("AND", "")
    by_state: dict = {}
    for f in simple:
        p = f["properties"]
        by_state.setdefault(st_key(p["st_name"]), {})[key(p["pc_name"])] = str(p["pc_id"])
    import csv
    aliases = {(st_key(r["state"]), key(r["printed_name"])): r["pc_id"]
               for r in csv.DictReader((HERE / "mapping" / "seat_aliases.csv").open(encoding="utf-8")) if r["year"] == "*"}
    ids, problems = [], []
    for st, nm in zip(full["ST_NAME"], full["PC_NAME"]):
        if (st_key(st), key(nm)) in aliases:  # the same renames/spellings the results needed
            ids.append(aliases[(st_key(st), key(nm))])
            continue
        pool = by_state.get(st_key(st)) or next((v for k, v in by_state.items() if k[:6] == st_key(st)[:6]), {})
        hit = pool.get(key(nm)) or next(iter(difflib.get_close_matches(key(nm), list(pool), n=1, cutoff=0.75)), None)
        hit = pool.get(hit, hit) if hit in pool else hit
        ids.append(hit)
        if not hit:
            problems.append(f"{st} / {nm}")
    full["pc_id"] = ids
    if problems or full["pc_id"].nunique() != 543:
        dup = full["pc_id"][full["pc_id"].duplicated()].tolist()
        sys.exit(f"could not give every shape one pc_id: unmatched {problems[:10]}, duplicated {dup[:10]}")
    pcs = full.rename(columns={"ST_NAME": "st_name", "PC_NAME": "pc_name"})[["pc_id", "st_name", "pc_name", "geometry"]]
    rows, check = [], []
    for year in range(a.start, a.end + 1):
        if not annual.cache_path(year).exists():
            print(f"{year}: no annual raster, skipped")
            continue
        rast = annual.load_cache(year)
        df = apply_coverage_rule(zonal_stats(rast, pcs, id_col="pc_id", lit_threshold=LIT_THRESHOLD))
        df.insert(1, "year", year)
        rows.append(df)
        dist_csv = STATS / annual.PRODUCT.value / f"{year}.csv"
        pc_sum = float(df["sum_rad"].sum())
        dist_sum = float(pd.read_csv(dist_csv)["sum_rad"].sum()) if dist_csv.exists() else None
        diff = None if not dist_sum else (pc_sum - dist_sum) / dist_sum * 100
        check.append({"year": year, "pc_sum_rad": round(pc_sum, 1), "district_sum_rad": dist_sum and round(dist_sum, 1),
                      "diff_pct": diff and round(diff, 2), "pcs_blank": int(df["sum_rad"].isna().sum())})
        print(f"{year}: {len(df)} constituencies, sum {pc_sum:,.0f} vs districts {dist_sum or 0:,.0f} ({diff or 0:+.2f}%), "
              f"{check[-1]['pcs_blank']} blank (under 50% observed)")
    OUT.mkdir(exist_ok=True)
    out = pd.concat(rows).round({"mean_rad": 4, "sum_rad": 3, "lit_pct": 3, "valid_pct": 2})
    out.to_csv(OUT / "pc_nightlights.csv", index=False, lineterminator="\n")
    (OUT / "pc_nightlights_check.json").write_text(json.dumps(check, indent=1) + "\n", encoding="utf-8", newline="\n")
    bad = [c for c in check if c["diff_pct"] is not None and abs(c["diff_pct"]) > 2]
    if bad:
        sys.exit(f"Constituency and district totals differ by more than 2%: {bad}")


if __name__ == "__main__":
    main()
