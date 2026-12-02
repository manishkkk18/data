"""Assemble Lok Sabha results 1977-2024 into one table, with stable seat IDs.

  python fetch.py   # ECI reports -> raw/eci/ (and the DataMeet boundaries -> raw/datameet/)
  python build.py   # -> ../data/results.csv, ../data/seats.csv, ../data/validation.md

Sources (see fetch.py): candidate-level results from ECI's statistical reports, parsed from
PDF for 1977-2014 (parse_pdf.py) and Excel for 2019 and 2024 (parse_excel.py).

Seat IDs:
  2009-2024 (2008 delimitation): DataMeet's pc_id (ECI state code x 100 + seat number), found
            by matching each seat's name within its state. 2009 and 2014 list Telangana's seats
            under Andhra Pradesh; they are matched across both states.
  1977-2004 (1976 delimitation): "<state>-<seat number>" within that era. These seats are not
            the same areas as 2008's; part 2 links across 2008 only by name, labelled as such.
"""
from __future__ import annotations

import csv
import difflib
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

HERE = Path(__file__).parent
RAW = HERE / "raw"
CACHE = RAW / "parsed"
OUT = HERE.parent / "data"
sys.path.insert(0, str(HERE))

PDF_YEARS = {  # year -> (file, whole file is results?)
    "1977": ("GE1977_1977_(Vol_I).pdf", False), "1980": ("GE1980_1980_(Vol_I).pdf", False),
    "1984": ("GE1984_1984_(Vol_I).pdf", False), "1985": ("GE1985_1985_(Vol_I).pdf", False),
    "1989": ("GE1989_1989_(Vol_I).pdf", False), "1991": ("GE1991_1991_(Vol_I).pdf", False),
    "1992": ("GE1992_1992_(Vol_I).pdf", False), "1996": ("GE1996_1996_(Vol_I).pdf", False),
    "1998": ("GE1998_1998_(Vol_I).pdf", False), "1999": ("GE1999_1999_(Vol_I).pdf", False),
    "2004": ("GE2004_2004_(Vol_I).pdf", False),
    "2009": ("GE2009_Constituency_Wise_Detailed_Result.pdf", True),
    # 2014's Excel file leaves out Odisha and Chhattisgarh; the PDF has every seat.
    "2014": ("GE2014_Constituency_wise_detailed_result.pdf", True),
}
EXCEL_YEARS = {
    "2019": "GE2019_33._Constituency_Wise_Detailed_Result.xls",  # includes Vellore (polled later)
    "2024": "GE2024_33-Constituency-Wise-Detailed-Result.xls",
}
# Elections and the polls held late in some states: they belong to the same Lok Sabha.
LOK_SABHA = {"1977": "1977", "1980": "1980", "1984": "1984", "1985": "1984", "1989": "1989", "1991": "1991",
             "1992": "1991", "1996": "1996", "1998": "1998", "1999": "1999", "2004": "2004", "2009": "2009",
             "2014": "2014", "2019": "2019", "2024": "2024"}
# Seats with a result in each report (Assam was not polled in 1980 and 1989 except where noted;
# Assam and Punjab polled in 1985, Punjab in 1992). Checked against the parsed counts.
EXPECTED_SEATS = {"1977": 542, "1980": 529, "1984": 514, "1985": 27, "1989": 529, "1991": 521, "1992": 13,
                  "1996": 543, "1998": 543, "1999": 543, "2004": 543, "2009": 543, "2014": 543, "2019": 543,
                  "2024": 542}  # 2024: plus Surat, unopposed, added separately

STATE_CANON = {
    "ORISSA": "Odisha", "UTTARANCHAL": "Uttarakhand", "PONDICHERRY": "Puducherry", "CHATTISGARH": "Chhattisgarh",
    "NCT OF DELHI": "Delhi", "NATIONAL CAPITAL TERRITORY OF DELHI": "Delhi", "JAMMU AND KASHMIR": "Jammu & Kashmir",
    "ANDAMAN AND NICOBAR ISLANDS": "Andaman & Nicobar Islands", "ANDAMAN & NICOBAR ISLAND": "Andaman & Nicobar Islands",
    "ANDAMAN & NICOBAR": "Andaman & Nicobar Islands", "DADRA AND NAGAR HAVELI": "Dadra & Nagar Haveli",
    # Goa, Daman & Diu was one UT until 1987; its two seats (Panaji, Mormugao) are Goa's
    # two seats afterwards (Daman & Diu got its own seat from 1989).
    "DAMAN AND DIU": "Daman & Diu", "LAKSHADWEEP ISLANDS": "Lakshadweep", "GOA DAMAN & DIU": "Goa",
    "GOA, DAMAN & DIU": "Goa", "NATIONAL CAPITAL TERRITOR": "Delhi",
}


def canon_state(s: str) -> str:
    s = re.sub(r"\s+", " ", (s or "").strip())
    u = s.upper()
    if u in STATE_CANON:
        return STATE_CANON[u]
    return " ".join(w if w in ("&",) else w.capitalize() for w in u.split(" ")).replace(" And ", " & ")


def clean_name(s: str) -> str:
    """Drop the "( Total Electors N )" text that 2009/2014's PDFs interleave into some names
    ("NAINITAL-UDHAMSINGH NAGA(R TOTAL ELECTORS 1284092 )") and stray brackets."""
    s = re.sub(r"\s*S?TOTAL\s*ELECTORS.*$", "", s, flags=re.I)
    s = re.sub(r"\((SC|ST|GEN)\)", "", s, flags=re.I)
    s = re.sub(r"\(\s*(\w)", r"\1", s).replace(")", "")
    return re.sub(r"\s+", " ", s).strip(" .-")


def norm_name(s: str) -> str:
    return re.sub(r"[^A-Z]", "", clean_name(s).upper())


# States created in 2000: their seats belonged to these states in 1977-1999, and ECI
# renumbered the parent states' seats for 2004. Pre-2008 seat IDs use the parent state and
# the 1977-1999 number; 2004 seats in these states are matched to that number by name.
PARENT_2000 = {"Jharkhand": "Bihar", "Chhattisgarh": "Madhya Pradesh", "Uttarakhand": "Uttar Pradesh"}
RENUMBERED_2004 = {"Bihar", "Madhya Pradesh", "Uttar Pradesh"}
# DataMeet attribute fixes (its file labels seat 2730 "Mumbai South" as well as 2731).
DATAMEET_NAME_FIX = {"2730": "Mumbai South Central"}
# Seats redrawn after 2008, before the 2024 election: Assam (delimitation 2023) and Jammu &
# Kashmir (2022). Their 2024 seats are new areas, so they get their own IDs (era "2023") and
# are never matched to 2008 seats, even where a name survived.
REDRAWN_FOR_2024 = {"Assam", "Jammu & Kashmir"}


def parsed(year: str) -> tuple[list[dict], list[dict]]:
    """Parse one year (cached in raw/parsed/, since the PDFs take a minute each)."""
    CACHE.mkdir(parents=True, exist_ok=True)
    f = CACHE / f"{year}.json"
    if f.exists():
        d = json.loads(f.read_text(encoding="utf-8"))
        return d["cands"], d["pcs"]
    if year in PDF_YEARS:
        from parse_pdf import parse_pdf
        name, every = PDF_YEARS[year]
        cands, pcs, notes = parse_pdf(RAW / "eci" / name, year, every_page=every)
    else:
        from parse_excel import parse_excel
        cands, pcs, notes = parse_excel(RAW / "eci" / EXCEL_YEARS[year], year)
    if notes:
        print(f"  {year}: {len(notes)} parser notes, e.g. {notes[:2]}")
    f.write_text(json.dumps({"cands": cands, "pcs": pcs}, ensure_ascii=False), encoding="utf-8", newline="\n")
    return cands, pcs


def datameet() -> list[dict]:
    g = json.loads((RAW / "datameet" / "india_pc_2019_simplified.geojson").read_text(encoding="utf-8"))
    return [{"pc_id": str(f["properties"]["pc_id"]), "state": canon_state(f["properties"]["st_name"]),
             "pc_no": int(f["properties"]["pc_no"]),
             "pc_name": DATAMEET_NAME_FIX.get(str(f["properties"]["pc_id"]), f["properties"]["pc_name"]),
             "reserved": f["properties"]["pc_category"], "wikidata": f["properties"].get("wikidata_qid")}
            for f in g["features"]]


def load_aliases() -> dict:
    """mapping/seat_aliases.csv: year,state,printed_name,pc_id for names the matcher can't place."""
    p = HERE / "mapping" / "seat_aliases.csv"
    if not p.exists():
        return {}
    return {(r["year"], canon_state(r["state"]), norm_name(r["printed_name"])): str(r["pc_id"])
            for r in csv.DictReader(p.open(encoding="utf-8"))}


def match_2008(year: str, pcs: list[dict], dm: list[dict], aliases: dict) -> tuple[dict, list[str]]:
    """(state, printed name) -> DataMeet pc_id, for one 2009-2024 election."""
    by_state = defaultdict(list)
    for d in dm:
        by_state[d["state"]].append(d)
    # 2009 and 2014 printed Telangana's seats under Andhra Pradesh.
    pool = lambda st: by_state[st] + (by_state["Telangana"] if st == "Andhra Pradesh" and year in ("2009", "2014") else [])
    out, problems, used = {}, [], set()
    for pc in pcs:
        st, key = canon_state(pc["state"]), norm_name(pc["pc_name"])
        if year == "2024" and st in REDRAWN_FOR_2024:
            continue  # handled as era "2023" by the caller
        alias = aliases.get((year, st, key)) or aliases.get(("*", st, key))
        if alias:
            out[(pc["state"], pc["pc_name"])] = alias
            used.add(alias)
            continue
        cands = pool(st)
        exact = [d for d in cands if norm_name(d["pc_name"]) == key]
        if len(exact) == 1:
            hit = exact[0]
        else:
            names = {norm_name(d["pc_name"]): d for d in cands}
            close = difflib.get_close_matches(key, list(names), n=2, cutoff=0.78)
            hit = names[close[0]] if len(close) == 1 or (close and difflib.SequenceMatcher(None, key, close[0]).ratio() >= 0.9) else None
        if not hit:
            problems.append(f"{year} {st}: no boundary match for '{pc['pc_name']}'")
            continue
        if hit["pc_id"] in used:
            problems.append(f"{year} {st}: '{pc['pc_name']}' matched {hit['pc_name']} ({hit['pc_id']}) twice")
        used.add(hit["pc_id"])
        out[(pc["state"], pc["pc_name"])] = hit["pc_id"]
    return out, problems


# Reserved symbols of the national parties (upper-case fragments, as printed 2014-2024).
RESERVED_SYMBOLS = {
    "BJP": ["LOTUS"], "INC": ["HAND"], "BSP": ["ELEPHANT"], "CPI": ["EARS OF CORN"],
    "CPM": ["HAMMER, SICKLE AND STAR", "HAMMER SICKLE"], "CPIM": ["HAMMER, SICKLE AND STAR", "HAMMER SICKLE"],
    "CPI(M)": ["HAMMER, SICKLE AND STAR", "HAMMER SICKLE"], "NCP": ["CLOCK"], "AITC": ["FLOWER", "GRASS"],
    "AAAP": ["BROOM"], "NPEP": ["BOOK"],
}
relabelled: Counter = Counter()


def main() -> None:
    dm = {str(d["pc_id"]): d for d in datameet()}
    aliases = load_aliases()
    s_path = CACHE / "summary_2004.json"
    if not s_path.exists():
        from parse_pdf import parse_summary
        s = parse_summary(RAW / "eci" / "GE2004_2004_(Vol_II).pdf")
        s_path.write_text(json.dumps({f"{k[0]}|{k[1]}": v for k, v in s.items()}), encoding="utf-8", newline="\n")
    summary_2004 = {f"{canon_state(k.split('|')[0])}|{k.split('|')[1]}": v
                    for k, v in json.loads(s_path.read_text(encoding="utf-8")).items()}
    # 1999 numbering and names, for 2004's renumbered states
    names_1999, by_name_1999 = {}, defaultdict(dict)
    for pc in parsed("1999")[1]:
        st = PARENT_2000.get(canon_state(pc["state"]), canon_state(pc["state"]))
        names_1999[(st, pc["pc_no"])] = clean_name(pc["pc_name"]).title()
        by_name_1999[st][norm_name(pc["pc_name"])] = pc["pc_no"]

    def match_1999(parent: str, printed: str) -> int | None:
        pool = by_name_1999[parent]
        key = norm_name(printed)
        if key in pool:
            return pool[key]
        close = difflib.get_close_matches(key, list(pool), n=1, cutoff=0.8)
        return pool[close[0]] if close else None
    rows, seat_rows, report, problems = [], {}, [], []
    for year in list(PDF_YEARS) + list(EXCEL_YEARS):
        cands, pcs = parsed(year)
        era = "2008" if int(year) >= 2009 else "1976"
        idmap, probs = match_2008(year, pcs, list(dm.values()), aliases) if era == "2008" else ({}, [])
        problems += probs
        pc_info = {}
        for pc in pcs:
            st = canon_state(pc["state"])
            seat_era = era
            if era == "2008" and year == "2024" and st in REDRAWN_FOR_2024:
                seat_era = "2023"  # redrawn 2022/23: own IDs, never matched to 2008 seats
                name = clean_name(pc["pc_name"]).title()
                no, res = pc["pc_no"], pc["reserved"]
                sid = f"{re.sub(r'[^a-z]+', '-', st.lower()).strip('-')}-2023-{re.sub(r'[^a-z]+', '-', name.lower()).strip('-')}"
            elif era == "2008":
                sid = idmap.get((pc["state"], pc["pc_name"]))
                if not sid:
                    continue
                d = dm[sid]
                st, no, name, res = d["state"], d["pc_no"], d["pc_name"], d["reserved"]
            else:
                parent = PARENT_2000.get(st, st)
                no, res = pc["pc_no"], pc["reserved"]
                if year == "2004" and parent in RENUMBERED_2004:
                    no = match_1999(parent, pc["pc_name"])
                    if no is None:
                        problems.append(f"2004 {st}: no 1977-1999 seat named '{pc['pc_name']}'")
                        continue
                st = parent
                # The seat's name as of 1999 (later spellings: Bombay -> Mumbai etc. vary by year)
                name = names_1999.get((parent, no)) or clean_name(pc["pc_name"]).title()
                sid = f"{re.sub(r'[^a-z]+', '-', st.lower()).strip('-')}-{no}"
            pc_info[(pc["state"], pc["pc_no"], pc["pc_name"])] = (sid, seat_era)
            seat_rows[(seat_era, sid)] = {"era": seat_era, "seat_id": sid, "state": st, "pc_no": no, "pc_name": name, "reserved": res,
                                          "wikidata": dm[sid]["wikidata"] if seat_era == "2008" else ""}
            electors, voters = pc.get("electors"), pc.get("voters")
            m = re.search(r"TOTAL\s*ELECTORS\s*(\d+)", pc["pc_name"], re.I)
            if not electors and m:  # 2009/2014: the number ended up inside the garbled name
                electors = int(m.group(1))
            if year == "2004":  # Vol I has no electors: from Vol II's per-seat summaries
                s = summary_2004.get(f"{st}|{pc['pc_no']}") or {}
                electors, voters = s.get("electors"), s.get("voters")
            report.append({"year": year, "seat_id": sid, "pc_key": (pc["state"], pc["pc_no"], pc["pc_name"]),
                           "electors": electors, "voters": voters, "valid_votes": pc.get("valid_votes"), "nota": pc.get("nota")})
        for c in cands:
            hit = pc_info.get((c["state"], c["pc_no"], c["pc_name"]))
            if not hit:
                continue
            sid, seat_era = hit
            party, symbol = c["party"], c.get("symbol", "")
            # ECI's abbreviations are not unique: e.g. in 2014 and 2019 "CPIM" is also used by a
            # small party with the Saw symbol. A candidate under a national party's code but not
            # its reserved symbol is labelled "<code> (<symbol>)" (listed in validation.md).
            reserved = RESERVED_SYMBOLS.get(party)
            # 2014's PDF wraps long symbols ("Ears of", "Hammer,"): match on the start.
            su = symbol.upper().strip()
            if reserved and su and not any(s in su or s.startswith(su) for s in reserved):
                relabelled[(year, party, symbol)] += 1
                party = f"{party} ({symbol.title()})"
            rows.append({"year": year, "lok_sabha": LOK_SABHA[year], "era": seat_era, "seat_id": sid, "candidate": c["name"].title(),
                         "sex": c["sex"] or "", "party": party, "votes": c["votes"]})
    # Unopposed seats in the PDFs: one candidate, printed with 0 votes (1977 Arunachal Pradesh
    # and Sikkim; Srinagar 1980 and 1989). No poll was held: store votes as empty, like Surat.
    per_seat = defaultdict(list)
    for r in rows:
        per_seat[(r["year"], r["seat_id"])].append(r)
    for (y, sid), v in per_seat.items():
        if len(v) == 1 and str(v[0]["votes"]) == "0":
            v[0]["votes"] = ""
            for t in report:
                if t["year"] == y and t["seat_id"] == sid:
                    t["unopposed"] = True
    # Surat 2024: the BJP candidate was declared elected unopposed (no poll), so the detailed
    # results have no row for it. ECI: "2(A). Constituency Data Summary For PC-SURAT".
    surat = next(s for s, d in dm.items() if d["pc_name"].upper() == "SURAT")
    seat_rows[("2008", surat)] = {"era": "2008", "seat_id": surat, "state": dm[surat]["state"], "pc_no": dm[surat]["pc_no"],
                                  "pc_name": dm[surat]["pc_name"], "reserved": dm[surat]["reserved"], "wikidata": dm[surat]["wikidata"]}
    rows.append({"year": "2024", "lok_sabha": "2024", "era": "2008", "seat_id": surat, "candidate": "Mukesh Dalal",
                 "sex": "M", "party": "BJP", "votes": ""})
    report.append({"year": "2024", "seat_id": surat, "electors": None, "voters": None, "valid_votes": None, "nota": None, "unopposed": True})

    OUT.mkdir(exist_ok=True)
    with (OUT / "results.csv").open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]), lineterminator="\n")
        w.writeheader()
        w.writerows(rows)
    with (OUT / "seats.csv").open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(next(iter(seat_rows.values()))), lineterminator="\n")
        w.writeheader()
        w.writerows(sorted(seat_rows.values(), key=lambda s: (s["era"], s["state"], s["pc_no"])))
    # Valid votes where the report row didn't print them (1998, 1999): the candidates' votes
    # (they add up to ECI's printed totals in every year that has them) plus NOTA.
    cand_sum = defaultdict(int)
    for r in rows:
        cand_sum[(r["year"], r["seat_id"])] += int(r["votes"] or 0)
    for t in report:
        t.pop("pc_key", None)
        if not t.get("valid_votes") and not t.get("unopposed"):
            t["valid_votes"] = cand_sum[(t["year"], t["seat_id"])] + (t.get("nota") or 0)
    with (OUT / "turnout.csv").open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=["year", "seat_id", "electors", "voters", "valid_votes", "nota", "unopposed"],
                           lineterminator="\n", extrasaction="ignore")
        w.writeheader()
        for t in report:
            w.writerow({**t, "unopposed": "1" if t.get("unopposed") else ""})

    # ---- validation summary (printed; validate.py writes the full report)
    by_year = defaultdict(lambda: defaultdict(list))
    for r in rows:
        by_year[r["year"]][r["seat_id"]].append(r)
    print(f"{'year':6}{'seats':>7}{'expected':>10}  top winners")
    for y, seats in by_year.items():
        win = Counter(max(v, key=lambda r: r["votes"] or 0)["party"] for v in seats.values())
        n = len(seats) - (1 if y == "2024" else 0)
        print(f"{y:6}{len(seats):>7}{EXPECTED_SEATS[y] + (1 if y == '2024' else 0):>10}  {win.most_common(4)}")
    print(f"{len(problems)} seat-matching problems")
    for p in problems:
        print("  ", p)
    print("relabelled (code used without the party's reserved symbol):")
    for (y, code, sym), n in sorted(relabelled.items()):
        print(f"   {y} {code} with symbol '{sym}': {n} candidates")
    (RAW / "parsed" / "relabelled.json").write_text(json.dumps([[*k, n] for k, n in relabelled.items()]), encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
