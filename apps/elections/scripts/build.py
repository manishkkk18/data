"""Build data/states.json for the delimitation calculator from the raw files (see fetch.py)
and seats.csv (current Lok Sabha seats per state/UT).

Units: the calculator compares 1971, 2011 and 2026 on one set of boundaries, so states and
UTs split after 1971 that the Census reports only as one unit are kept together:
  Andhra Pradesh + Telangana (one state in the 2011 Census table; split in 2014),
  Jammu & Kashmir + Ladakh (one state until 2019),
  Dadra & Nagar Haveli + Daman & Diu (merged in 2020).
That leaves 33 units whose seats add up to 543.
"""
import csv
import json
import re
from collections import defaultdict
from pathlib import Path

import xlrd
from pypdf import PdfReader

HERE = Path(__file__).parent
RAW = HERE / "raw"
OUT = HERE.parent / "data" / "states.json"


def norm(name: str) -> str:
    """Strip footnote marks and spacing so names from different tables can be matched."""
    name = re.sub(r"[\*\^\$#@]+", "", name)
    name = name.replace("(UT)", "").replace("NCT OF", "NCT of")
    return re.sub(r"\s+", " ", name).strip().lower()


# Census A-02 / projection report name -> unit name used in seats.csv
ALIASES = {
    "jammu & kashmir": "Jammu & Kashmir and Ladakh",
    "ladakh": "Jammu & Kashmir and Ladakh",
    "andhra pradesh": "Andhra Pradesh & Telangana",
    "telangana": "Andhra Pradesh & Telangana",
    "dadra & nagar haveli": "Dadra & Nagar Haveli and Daman & Diu",
    "daman & diu": "Dadra & Nagar Haveli and Daman & Diu",
    "daman diu": "Dadra & Nagar Haveli and Daman & Diu",
    "uttaranchal": "Uttarakhand",
}


def census_a02() -> tuple[dict, dict]:
    """1971 and 2011 population by unit, from Census Table A-02 (2011 boundaries)."""
    sh = xlrd.open_workbook(RAW / "census_a02_india.xls").sheet_by_index(0)
    pop = {"1971": defaultdict(int), "2011": defaultdict(int)}
    india = {}
    current = None
    for r in range(sh.nrows):
        row = sh.row_values(r)
        if str(row[2]).strip():
            current = norm(str(row[2]))
        year = str(row[3]).strip()[:4]
        if year in pop and row[4] != "":
            if current == "india":
                india[year] = int(row[4])
            else:
                pop[year][current] += int(row[4])
    return pop, india


def projections_2026() -> tuple[dict, int]:
    """Projected population on 1 March 2026 (thousands -> persons), Table 21 of the report."""
    reader = PdfReader(RAW / "population_projections_2011_2036.pdf")
    page = next(p.extract_text() for p in reader.pages
                if "TABLE-21" in (p.extract_text() or "") and re.search(r"\b2026\b", p.extract_text() or ""))
    out = {}
    total = None
    for line in page.splitlines():
        m = re.match(r"\s*INDIA\s+([\d,]+)", line)
        if m:
            total = int(m.group(1).replace(",", "")) * 1000
            continue
        m = re.match(r"\s*\d{2}\s+(.+?)\s+([\d,]+)\s+[\d,]+\s+[\d,]+\s", line)
        if m:
            out[norm(m.group(1))] = int(m.group(2).replace(",", "")) * 1000
    return out, total


def main() -> None:
    rows = list(csv.DictReader(open(HERE / "seats.csv", encoding="utf-8")))
    units: dict[str, dict] = {}
    for r in rows:
        u = units.setdefault(r["unit"], {"name": r["unit"], "region": r["region"], "seats": 0, "members": [], "ut": True})
        u["seats"] += int(r["seats"])
        u["members"].append(r["state"])
        if r["type"] == "state":
            u["ut"] = False
    assert sum(u["seats"] for u in units.values()) == 543

    def unit_of(raw_name: str) -> str:
        n = norm(raw_name)
        if n in ALIASES:
            return ALIASES[n]
        for name in units:
            if norm(name) == n:
                return name
        raise KeyError(f"no unit for {raw_name!r}")

    census, india = census_a02()
    for year in ("1971", "2011"):
        agg = defaultdict(int)
        for name, v in census[year].items():
            agg[unit_of(name)] += v
        assert set(agg) == set(units), set(units) ^ set(agg)
        assert sum(agg.values()) == india[year], (year, sum(agg.values()), india[year])
        for name, v in agg.items():
            units[name][f"pop{year}"] = v

    proj, total2026 = projections_2026()
    agg = defaultdict(int)
    for name, v in proj.items():
        agg[unit_of(name)] += v
    assert set(agg) == set(units), set(units) ^ set(agg)
    # The table's state figures are rounded to thousands, so their sum is within a few
    # thousand of the all-India figure, not equal to it.
    assert abs(sum(agg.values()) - total2026) < 50_000, (sum(agg.values()), total2026)
    for name, v in agg.items():
        units[name]["pop2026"] = v

    data = {
        "units": sorted(units.values(), key=lambda u: -u["pop2011"]),
        "india": {"pop1971": india["1971"], "pop2011": india["2011"], "pop2026": total2026},
        "rajya_sabha": 245,
        "sources": {
            "census": "Census of India 2011, Table A-02: Decadal variation in population 1901-2011 (2011 boundaries)",
            "census_url": "https://censusindia.gov.in/nada/index.php/catalog/43333",
            "projection": "Report of the Technical Group on Population Projections 2011-2036, National Commission on Population (MoHFW), Table 21, 1 March 2026",
            "projection_url": "https://nhm.gov.in/New_Updates_2018/Report_Population_Projection_2019.pdf",
            "seats": "Delimitation of Parliamentary and Assembly Constituencies Order, 2008, with the Andhra Pradesh Reorganisation Act 2014 (25 + 17) and the Jammu and Kashmir Reorganisation Act 2019 (5 + 1)",
        },
    }
    OUT.write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {OUT}: {len(units)} units")
    for u in data["units"]:
        print(f"  {u['name']:<40} {u['seats']:>3} {u['pop1971']:>12,} {u['pop2011']:>13,} {u['pop2026']:>13,}")


if __name__ == "__main__":
    main()
