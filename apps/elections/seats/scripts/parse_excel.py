"""Parse candidate-level results from ECI's 2014, 2019 and 2024 Excel reports
("33. Constituency Wise Detailed Result").

Each sheet has one row per candidate: State Name, PC Name, Candidate, Sex/Gender, Age,
Category, Party Name, Party Symbol, [General, Postal,] Total, ... Total Electors.
The files give constituency names, not numbers; numbers are added later by matching names
to the 2009 report (same 2008 boundaries). NOTA ("None of the above", 2014+) rows are kept
apart from candidates.
"""
from __future__ import annotations

import os
import re
from pathlib import Path

import openpyxl
import xlrd


def _num(v):
    try:
        return int(float(v))
    except (TypeError, ValueError):
        return None


def _rows(path: Path) -> list[list]:
    if path.suffix == ".xlsx":
        ws = openpyxl.load_workbook(path, read_only=True, data_only=True).worksheets[0]
        return [list(r) for r in ws.iter_rows(values_only=True)]
    with open(os.devnull, "w") as quiet:  # the 2019 file trips xlrd's strict check; it reads fine
        sh = xlrd.open_workbook(path, ignore_workbook_corruption=True, logfile=quiet).sheet_by_index(0)
    return [sh.row_values(i) for i in range(sh.nrows)]


def parse_excel(path: Path, year: str) -> tuple[list[dict], list[dict], list[str]]:
    rows = _rows(path)
    hdr_i = next(i for i, r in enumerate(rows[:10]) if any(str(v or "").strip().lower() == "state name" for v in r))
    hdr = [re.sub(r"\s+", " ", str(v or "")).strip().lower() for v in rows[hdr_i]]

    def col(*names):
        for n in names:
            for j, h in enumerate(hdr):
                if h.startswith(n):
                    return j
        raise KeyError(names)

    c_state, c_pc, c_name = col("state name"), col("pc name"), col("candidate")
    c_sex, c_party, c_total = col("sex", "gender"), col("party name"), col("total")
    c_symbol = col("party symbol")
    # "Total Votes Polled In The Constituency" also starts with "total" in 2024: take the
    # Votes Secured "Total" column, i.e. the one right after "postal".
    c_postal = col("postal")
    c_total = c_postal + 1
    c_elec = col("total electors")

    cands, pcs, notes = [], {}, []
    state = None
    for r in rows[hdr_i + 1:]:
        if len(r) <= c_elec:
            continue
        st = str(r[c_state] or "").strip()
        if st and not st.startswith("="):  # 2014 repeats the state as a formula (=A4): carry it down
            state = st
        pc_name = str(r[c_pc] or "").strip()
        votes = _num(r[c_total])
        if not state or not pc_name or votes is None:
            continue
        key = (state.upper(), pc_name.upper())
        pc = pcs.setdefault(key, {"year": year, "state": state.upper(), "pc_no": None, "pc_name": pc_name.upper(),
                                  "reserved": None, "electors": _num(r[c_elec]), "voters": None, "valid_votes": 0, "nota": None})
        name = str(r[c_name] or "").strip()
        party = str(r[c_party] or "").strip()
        if name.upper() == "NOTA" or party.upper() == "NOTA":
            pc["nota"] = votes
            continue
        sex = str(r[c_sex] or "").strip().upper()[:1] or None
        cands.append({"year": year, "state": state.upper(), "pc_no": None, "pc_name": pc_name.upper(), "reserved": None,
                      "cand_no": None, "name": name, "sex": {"T": "O"}.get(sex, sex), "party": party, "votes": votes,
                      "symbol": re.sub(r"\s+", " ", str(r[c_symbol] or "")).strip()})
        pc["valid_votes"] += votes
    for pc in pcs.values():
        if pc["nota"]:
            pc["valid_votes"] += pc["nota"]  # NOTA votes are valid votes in ECI's totals
    return cands, list(pcs.values()), notes
