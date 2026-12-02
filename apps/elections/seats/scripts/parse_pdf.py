"""Parse candidate-level results from ECI's Lok Sabha PDF reports (1977-2009).

The PDFs have real text, but its reading order is scrambled, so we rebuild each printed row
from word positions (pdfplumber), then read the columns by their x position. Column x
positions come from each page's own header row (SEX, PARTY, ...), so small layout shifts
between years and pages don't matter.

Where the results are:
  1977-2004  Vol I, Part II "Detailed Results"
  2009       "Constituency wise detailed results"

Output rows (one per candidate):
  year, state, pc_no, pc_name, reserved, cand_no, name, sex, party, votes
plus one row per constituency in a separate list:
  year, state, pc_no, pc_name, reserved, electors, voters, valid_votes
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from pathlib import Path

import pdfplumber

ROW_TOL = 3.6  # points: words this close vertically are on the same printed row

# State/UT names as printed across 1977-2009 (old names included). Matched case-insensitively
# against a row's text with digits/brackets removed.
STATES = [
    "ANDHRA PRADESH", "ARUNACHAL PRADESH", "ASSAM", "BIHAR", "GOA", "GOA, DAMAN & DIU", "GOA DAMAN & DIU",
    "GUJARAT", "HARYANA", "HIMACHAL PRADESH", "JAMMU & KASHMIR", "JAMMU AND KASHMIR", "KARNATAKA", "KERALA",
    "MADHYA PRADESH", "MAHARASHTRA", "MANIPUR", "MEGHALAYA", "MIZORAM", "NAGALAND", "ORISSA", "ODISHA",
    "PUNJAB", "RAJASTHAN", "SIKKIM", "TAMIL NADU", "TRIPURA", "UTTAR PRADESH", "WEST BENGAL",
    "CHHATTISGARH", "CHATTISGARH", "JHARKHAND", "UTTARANCHAL", "UTTARAKHAND",
    "ANDAMAN & NICOBAR ISLANDS", "ANDAMAN AND NICOBAR ISLANDS", "ANDAMAN & NICOBAR ISLAND", "CHANDIGARH",
    "DADRA & NAGAR HAVELI", "DADRA AND NAGAR HAVELI", "DAMAN & DIU", "DAMAN AND DIU", "DELHI", "NCT OF DELHI",
    "NATIONAL CAPITAL TERRITORY OF DELHI", "LAKSHADWEEP", "LAKSHADWEEP ISLANDS", "PONDICHERRY", "PUDUCHERRY",
    "LACCADIVE, MINICOY & AMINDIVI ISLANDS",
]
STATE_SET = {s.upper() for s in STATES}

# "Constituency : 8 . RAJAHMUNDRY", "CONSTITUENCY : 1 . Adilabad ( Total Electors 1131211 )",
# and 1998/1999's "Constituency 16 BAPATLA" (no colon, no dot).
CONST_RE = re.compile(r"^CONSTITUENCY\s*:?\s*(\d+)\s*\.?\s*(.+?)\s*(?:\(\s*TOTAL ELECTORS\s*(\d+)?\s*\)?)?\s*$", re.I)
RESERVED_RE = re.compile(r"\((SC|ST|GEN)\)\s*$", re.I)
ELECTORS_RE = re.compile(r"ELECTORS\s*:\s*(\d+).*?VOTERS\s*:\s*(\d+)(?:.*?VALID VOTES\s*:\s*(\d+))?", re.I)
SERIAL_RE = re.compile(r"^(\d+)\s*\.?$")
INT_RE = re.compile(r"^\d+$")
SEX = {"M", "F", "O", "TG", "T"}


@dataclass
class Row:
    top: float
    words: list = field(default_factory=list)

    @property
    def text(self) -> str:
        return " ".join(w["text"] for w in sorted(self.words, key=lambda w: w["x0"]))


def page_rows(page) -> list[Row]:
    words = sorted(page.extract_words(x_tolerance=1.5, keep_blank_chars=False), key=lambda w: (w["top"], w["x0"]))
    rows: list[Row] = []
    for w in words:
        if rows and abs(w["top"] - rows[-1].top) <= ROW_TOL:
            rows[-1].words.append(w)
        else:
            rows.append(Row(w["top"], [w]))
    for r in rows:
        r.words.sort(key=lambda w: w["x0"])
    return rows


def header_columns(rows: list[Row]) -> dict | None:
    """x positions of SEX and PARTY from the page's header row(s)."""
    cols = {}
    for r in rows[:12]:
        for w in r.words:
            t = w["text"].upper()
            if t == "SEX" and "sex" not in cols:
                cols["sex"] = w["x0"]
            elif t == "PARTY" and "party" not in cols:
                cols["party"] = w["x0"]
            elif t == "SYMBOL" and "symbol" not in cols:  # 2014: party symbol column after the party
                cols["symbol"] = w["x0"]
    return cols if {"sex", "party"} <= cols.keys() else None


def state_of(text: str) -> str | None:
    t = re.sub(r"\(.*?\)|\d+", "", text).strip(" :-").upper()
    t = re.sub(r"\s+", " ", t)
    return t if t in STATE_SET else None


def parse_candidate(r: Row, cols: dict) -> dict | None:
    ws = r.words
    if not ws:
        return None
    # serial: "3", "3 .", "3." at the left
    first = ws[0]["text"].rstrip(".")
    if not INT_RE.match(first):
        return None
    i = 1
    if i < len(ws) and ws[i]["text"] == ".":
        i += 1
    # name: words left of the SEX column
    sex_x, party_x = cols["sex"], cols["party"]
    name = [w["text"] for w in ws[i:] if w["x0"] < sex_x - 6]
    rest = [w for w in ws[i:] if w["x0"] >= sex_x - 6]
    sex = next((w["text"] for w in rest if w["x0"] < sex_x + 24 and w["text"].upper() in SEX), None)
    # Party names can start a little left of the PARTY header (2004: 374 vs 383).
    sym_x = cols.get("symbol", 1e9)
    # Unopposed winners are printed with 0 votes and a spreadsheet error after the party
    # ("INC #Num!"); drop such "#..." tokens.
    party_words = [w["text"] for w in rest if party_x - 16 <= w["x0"] < sym_x - 4 and not INT_RE.match(w["text"].replace(",", ""))
                   and not w["text"].endswith("%") and not re.match(r"^\d+\.\d+$", w["text"]) and not w["text"].startswith("#")]
    ints = [int(w["text"].replace(",", "")) for w in rest if w["x0"] > party_x + 20 and INT_RE.match(w["text"].replace(",", ""))]
    if not name or not party_words or not ints:
        return None
    # votes: the TOTAL column where there is one (2004+: general, postal, total), else the only count.
    votes = ints[-1] if len(ints) >= 3 else ints[0] if len(ints) == 1 else max(ints)
    # 2014: the party's election symbol, printed between the party and the vote columns
    symbol = " ".join(w["text"] for w in rest if sym_x - 4 <= w["x0"] and not INT_RE.match(w["text"].replace(",", ""))
                      and not re.match(r"^\d+\.\d+$", w["text"]))
    return {"cand_no": int(first), "name": " ".join(name), "sex": sex, "party": " ".join(party_words), "votes": votes,
            "symbol": symbol}


def parse_summary(path: Path) -> dict[tuple[str, int], dict]:
    """Vol II "Constituency Data - Summary" (one seat per page): electors and voters.
    Used for 2004, whose Vol I detailed results don't print electors.
    -> {(STATE, seat number): {"electors": n, "voters": n}}"""
    out = {}
    with pdfplumber.open(path) as pdf:
        for page in pdf.pages:
            rows = page_rows(page)
            texts = [r.text for r in rows]
            if not any("CONSTITUENCY DATA" in t.upper() for t in texts[:6]):
                continue
            state = no = None
            section = None
            vals = {}
            for t in texts:
                u = t.upper()
                m = re.search(r"STATE/UT\s*:\s*(.+?)\s+(?:CODE\s*:\s*)?[SU]\d+\s*$", u)
                if m:
                    state = re.sub(r"\s+", " ", re.sub(r"CODE\s*:", "", m.group(1))).strip()
                m = re.search(r"\bNO\s*:\s*(\d+)", u)
                if m and "CONSTITUENCY" in u:
                    no = int(m.group(1))
                if re.match(r"^II\.\s*ELECTORS", u):
                    section = "electors"
                elif re.match(r"^III\.\s*VOTERS", u):
                    section = "voters"
                elif re.match(r"^IV\.", u):
                    section = None
                if section and re.search(r"\bTOTAL\b", u) and section not in vals:
                    nums = [int(x) for x in re.findall(r"(?<![\d.])\d{3,}(?![\d.])", t)]
                    if nums:
                        vals[section] = max(nums)
            if state and no:
                out[(state, no)] = vals
    return out


def parse_pdf(path: Path, year: str, pages: range | None = None, every_page: bool = False) -> tuple[list[dict], list[dict], list[str]]:
    """every_page: the whole file is detailed results (2009), so don't look for the section title."""
    cands, pcs, notes = [], [], []
    state = pc = None
    with pdfplumber.open(path) as pdf:
        cols = None
        for pno, page in enumerate(pdf.pages):
            if pages and pno not in pages:
                continue
            text = page.extract_text() or ""
            # A results page: titled "Detailed Results", or (2004's first page has no title) it has
            # the SEX/PARTY header and a "Constituency :" line.
            is_results = re.search(r"DETAILED RESULTS?", text, re.I) or (
                re.search(r"Constituency\s*:", text, re.I) and re.search(r"\bSEX\b", text) and re.search(r"\bPARTY\b", text))
            if not every_page and not is_results:
                continue
            rows = page_rows(page)
            cols = header_columns(rows) or cols
            if not cols:
                continue
            pending_electors = None  # 2009 prints "( Total Electors N )"'s number just above its row
            for r in rows:
                t = r.text
                # A state name can share a printed line with the first constituency
                # (2009: "West Bengal CONSTITUENCY : 1 . Cooch behar ..."): take it, then go on.
                lead = re.match(r"^(.+?)\s+(CONSTITUENCY\s*:.*)$", t, re.I)
                if lead and state_of(lead.group(1)):
                    state = state_of(lead.group(1))
                    t = lead.group(2)
                me = re.fullmatch(r"(\d{4,})\s*\)", t)
                if me:
                    pending_electors = int(me.group(1))
                    continue
                m = CONST_RE.match(t.replace("Constituency", "CONSTITUENCY"))
                if m:
                    name = m.group(2).strip()
                    res = RESERVED_RE.search(name)
                    reserved = res.group(1).upper() if res else "GEN"
                    name = RESERVED_RE.sub("", name).strip(" .")
                    pc = {"year": year, "state": state, "pc_no": int(m.group(1)), "pc_name": name.upper(), "reserved": reserved,
                          "electors": int(m.group(3)) if m.group(3) else pending_electors, "voters": None, "valid_votes": None, "page": pno + 1}
                    pending_electors = None
                    pcs.append(pc)
                    continue
                st = state_of(t)
                if st and len(r.words) <= 8:
                    state = st
                    continue
                m = ELECTORS_RE.search(t)
                if m and pc:
                    pc["electors"], pc["voters"] = int(m.group(1)), int(m.group(2))
                    if m.group(3):
                        pc["valid_votes"] = int(m.group(3))
                    continue
                if t.upper().startswith("TOTAL") and pc:
                    # whole numbers only (not the % columns); the total is the largest
                    nums = [int(x) for x in re.findall(r"(?<![\d.])\d+(?![\d.])", t)]
                    if nums:
                        pc["valid_votes"] = max(nums)
                    continue
                c = parse_candidate(r, cols)
                if c and pc and ("NOTA" in (c["name"].upper(), c["party"].upper()) or c["name"].upper().startswith("NONE OF THE ABOVE")):
                    pc["nota"] = c["votes"]  # 2014+: "None of the above" is not a candidate
                    continue
                if c and pc:
                    cands.append({"year": year, "state": pc["state"], "pc_no": pc["pc_no"], "pc_name": pc["pc_name"],
                                  "reserved": pc["reserved"], **c})
                elif re.match(r"^\d+\s*\.", t) and pc:
                    notes.append(f"p{pno + 1}: unparsed candidate-like row: {t[:120]}")
    return cands, pcs, notes
