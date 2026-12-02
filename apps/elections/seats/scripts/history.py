"""Seat histories: winners per Lok Sabha, streaks, switches and bellwether hits.

Rules (the same for every party family):
  - A Lok Sabha's result for a seat is the winner of that seat's poll for that Lok Sabha
    (the 1985 and 1992 polls count for the 1984 and 1991 Lok Sabhas).
  - Parties are compared by family (mapping/party_families.csv): renames of one organisation
    are one family; splits are separate families. A party with no family row is its own family.
  - Eras: 1977-2004 (1976 boundaries) and 2009-2024 (2008 boundaries). Streaks and switches
    are counted within an era. Across 2008 a seat is linked to an earlier seat only by an exact
    name match in the same state, shown as "same name, redrawn boundaries" with a break.
  - Streak: the number of consecutive Lok Sabhas, ending with the latest, that the same family
    won the seat. Switches: the number of times the winning family changed.
  - Bellwether hit: the seat's winner belongs to the family of the party that led the
    government formed after that election (mapping/governments.csv). Elections where that
    is ambiguous are left out of the score and listed.
"""
from __future__ import annotations

import csv
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).parent
MAP = HERE / "mapping"


def load_families() -> dict[tuple[str, str], str]:
    """(year or '*', party code) -> family id."""
    out = {}
    p = MAP / "party_families.csv"
    if p.exists():
        for r in csv.DictReader(p.open(encoding="utf-8")):
            out[(r["years"] or "*", r["code"])] = r["family"]
    return out


def family_of(fam: dict, year: str, code: str) -> str:
    return fam.get((year, code)) or fam.get(("*", code)) or code


def load_governments() -> dict[str, str | None]:
    """Lok Sabha year -> family that led the government (None = ambiguous, not scored)."""
    out = {}
    p = MAP / "governments.csv"
    for r in csv.DictReader(p.open(encoding="utf-8")):
        out[r["lok_sabha"]] = r["family"] or None
    return out


def winners(results: list[dict]) -> dict[str, dict[str, dict]]:
    """seat_id -> lok_sabha -> winning row (highest votes; an unopposed seat has one row)."""
    best: dict[str, dict[str, dict]] = defaultdict(dict)
    for r in results:
        cur = best[r["seat_id"]].get(r["lok_sabha"])
        v = int(r["votes"] or 0)
        if cur is None or v > int(cur["votes"] or 0):
            best[r["seat_id"]][r["lok_sabha"]] = r
    return best


def streak_and_switches(seq: list[str]) -> tuple[int, int]:
    """seq: winning families in Lok Sabha order. -> (current streak, number of switches)."""
    if not seq:
        return 0, 0
    streak = 1
    for a, b in zip(reversed(seq[:-1]), reversed(seq[1:])):
        if a != b:
            break
        streak += 1
    switches = sum(1 for a, b in zip(seq, seq[1:]) if a != b)
    return streak, switches
