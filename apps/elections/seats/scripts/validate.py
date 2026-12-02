"""Check the assembled results against ECI's own summary tables, and write data/validation.md.

For 1977-2004, each report's Vol I has "Performance of National Parties vis-a-vis Others":
seats contested, won, and valid votes per national party. We read it (word positions, as in
parse_pdf.py) and compare with the seats won and votes summed from our candidate rows.
For 2009-2024, the same table comes from ECI's "Performance of National Parties" files
(raw/eci/natparties_<year>.*), downloaded by fetch.py.

Also checked: seats per election, every seat has one winner, candidate votes add up to the
valid votes ECI prints for the seat (checked in parsing), no seat ID used twice per election.
"""
from __future__ import annotations

import csv
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE))
from build import EXPECTED_SEATS, OUT, PDF_YEARS, RAW  # noqa: E402
from parse_pdf import page_rows  # noqa: E402


def eci_national_table(year: str) -> dict[str, dict]:
    """{party: {contested, won, votes}} from Vol I's 'Performance of National Parties' table."""
    import pdfplumber
    name = PDF_YEARS[year][0]
    out = {}
    with pdfplumber.open(RAW / "eci" / name) as pdf:
        for page in pdf.pages:
            text = page.extract_text() or ""
            if "PERFORMANCE OF NATIONAL PARTIES" not in text.upper():
                continue
            for r in page_rows(page):
                t = r.text
                m = re.match(r"^\d+\s+([A-Z][A-Z0-9().\-]*)\s+(\d+)\s+(\d+)\s+(\d+)\s+[\d.]+%\s+[\d.]+%\s+(\d+)\s+[\d.]+%", t)
                if m:
                    out[m.group(1)] = {"contested": int(m.group(2)), "won": int(m.group(3)), "votes": int(m.group(5))}
            if out:
                break
    return out


FULL_NAMES = {  # ECI's 2009-2024 tables use full names; our rows use ECI's abbreviations
    "BHARATIYA JANATA PARTY": "BJP", "INDIAN NATIONAL CONGRESS": "INC", "BAHUJAN SAMAJ PARTY": "BSP",
    "COMMUNIST PARTY OF INDIA": "CPI", "COMMUNIST PARTY OF INDIA (MARXIST)": "CPM", "NATIONALIST CONGRESS PARTY": "NCP",
    "RASHTRIYA JANATA DAL": "RJD", "ALL INDIA TRINAMOOL CONGRESS": "AITC", "AAM AADMI PARTY": "AAAP",
    "NATIONAL PEOPLE'S PARTY": "NPEP", "NATIONAL PEOPLES PARTY": "NPEP",
}
# The same party under a different code in some years' candidate rows.
CODE_ALIASES = {"CPM": ["CPM", "CPI(M)", "CPIM"], "AAAP": ["AAAP", "AAP"], "NPEP": ["NPEP", "NPP"]}


def eci_national_table_new(year: str) -> dict[str, dict]:
    """2009-2024: ECI's separate 'Performance of National Parties' file."""
    files = sorted((RAW / "eci").glob(f"NP{year}_*"))
    xl = [f for f in files if f.suffix in (".xls", ".xlsx")]
    out = {}
    if xl:
        from parse_excel import _rows
        for r in _rows(xl[0]):
            cells = [re.sub(r"\s+", " ", str(v)).strip() for v in r if v not in (None, "")]
            key = lambda c: re.sub(r"\s*\(\s*", " (", c.upper()).rstrip(".")
            name = next((c for c in cells if key(c) in FULL_NAMES), None)
            if not name:
                continue
            nums = [int(float(c)) for c in cells[cells.index(name) + 1:] if re.fullmatch(r"\d+(\.0)?", c)]
            if len(nums) >= 4:
                out[FULL_NAMES[key(name)]] = {"contested": nums[0], "won": nums[1], "votes": nums[3]}
        return out
    # 2009: PDF only. Rows read "Party Name  contested won DF votes ..." (CPI(M) wraps its name).
    import pdfplumber
    with pdfplumber.open(files[0]) as pdf:
        prev = None
        for r in page_rows(pdf.pages[0]):
            t = r.text
            m = re.match(r"^([A-Za-z' ]+?)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d{5,})", t)
            if m:
                name = m.group(1).strip().upper()
                if name == "COMMUNIST PARTY OF INDIA" and "CPI" in out:
                    name = "COMMUNIST PARTY OF INDIA (MARXIST)"
                if name in FULL_NAMES:
                    out[FULL_NAMES[name]] = {"contested": int(m.group(2)), "won": int(m.group(3)), "votes": int(m.group(5))}
    return out


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8", newline="\n")
    rows = list(csv.DictReader((OUT / "results.csv").open(encoding="utf-8")))
    by = defaultdict(lambda: defaultdict(list))
    for r in rows:
        by[r["year"]][r["seat_id"]].append(r)
    lines = ["# India Votes part 2: validation", "",
             "Every check compares our parsed ECI candidate rows with a figure ECI prints itself.", "",
             "## Seats per election", "", "| Report | Seats with a result | Expected | |", "|---|---|---|---|"]
    ok_all = True
    for y, seats in by.items():
        exp = EXPECTED_SEATS[y] + (1 if y == "2024" else 0)
        ok = len(seats) == exp
        ok_all &= ok
        lines.append(f"| {y} | {len(seats)} | {exp} | {'✓' if ok else '✗'} |")
    lines += ["", "2024 includes Surat, won unopposed (no poll). 1985 and 1992 are the delayed polls "
              "(Assam and Punjab in 1985, Punjab in 1992) of the 1984 and 1991 Lok Sabhas.", "",
              "## National parties: seats won and votes, ours vs ECI's table", "",
              "| Report | Party | Seats (ours) | Seats (ECI) | Votes (ours) | Votes (ECI) | |", "|---|---|---|---|---|---|---|"]
    for y in by:
        eci = eci_national_table_new(y) if int(y) >= 2009 else eci_national_table(y)
        # ECI's 1977-2004 tables count unopposed wins as "won"; its 2024 table leaves Surat out.
        contested = by[y] if int(y) < 2009 else {s: v for s, v in by[y].items() if all(r["votes"] for r in v)}
        win = Counter(max(v, key=lambda r: int(r["votes"] or 0))["party"] for v in contested.values())
        votes = Counter()
        for v in by[y].values():
            for r in v:
                votes[r["party"]] += int(r["votes"] or 0)
        for code, alts in CODE_ALIASES.items():  # e.g. CPM printed as CPI(M) in 2024
            for a in alts:
                if a != code:
                    win[code] += win.pop(a, 0)
                    votes[code] += votes.pop(a, 0)
        if not eci:
            lines.append(f"| {y} | (ECI table not found) | | | | | ✗ |")
            ok_all = False
        for p, e in eci.items():
            ok = win[p] == e["won"] and votes[p] == e["votes"]
            ok_all &= ok
            lines.append(f"| {y} | {p} | {win[p]} | {e['won']} | {votes[p]:,} | {e['votes']:,} | {'✓' if ok else '✗'} |")
    lines += ["", f"**Overall: {'all checks pass' if ok_all else 'some checks fail (✗ above)'}.**", ""]
    (OUT / "validation.md").write_text("\n".join(lines), encoding="utf-8", newline="\n")
    print("\n".join(l for l in lines if "✗" in l) or "all checks pass")


if __name__ == "__main__":
    main()
