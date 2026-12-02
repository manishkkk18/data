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


def family_of(fam: dict, year: str, code: str, candidate: str | None = None) -> str:
    """Independents are not a party: each one is their own "family", so two different
    independents winning a seat in turn is not a streak."""
    if code == "IND":
        return f"IND:{candidate or '?'}"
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


ERAS = {
    "1976": ["1977", "1980", "1984", "1989", "1991", "1996", "1998", "1999", "2004"],
    "2008": ["2009", "2014", "2019", "2024"],
    "2023": ["2024"],  # Assam and Jammu & Kashmir, redrawn 2022/23
}


def seat_histories(results, seats, turnout, fam, gov) -> list[dict]:
    """One record per seat (per era) for the page."""
    import re
    w = winners(results)
    by_ls = defaultdict(lambda: defaultdict(list))
    for r in results:
        by_ls[r["seat_id"]][r["lok_sabha"]].append(r)
    tmap = {}
    for t in turnout:  # 1985/1992 polls fill their Lok Sabha
        ls = {"1985": "1984", "1992": "1991"}.get(t["year"], t["year"])
        tmap[(t["seat_id"], ls)] = t
    name_key = lambda s: re.sub(r"[^A-Z]", "", s.upper())
    # A 2008 seat in a newer state looks for its same-name predecessor in the parent state.
    parent = {"Telangana": "Andhra Pradesh", "Jharkhand": "Bihar", "Chhattisgarh": "Madhya Pradesh",
              "Uttarakhand": "Uttar Pradesh", "Ladakh": "Jammu & Kashmir"}
    old = {(s["state"], name_key(s["pc_name"])): s["seat_id"] for s in seats if s["era"] == "1976"}
    old_lookup = lambda st, n: old.get((st, name_key(n))) or old.get((parent.get(st, st), name_key(n)))
    mid = {(s["state"], name_key(s["pc_name"])): s["seat_id"] for s in seats if s["era"] == "2008"}
    out = []
    for s in seats:
        sid, era = s["seat_id"], s["era"]
        history, fams = {}, []
        for ls in ERAS[era]:
            win = w.get(sid, {}).get(ls)
            if not win:
                history[ls] = None  # no poll held for this Lok Sabha (e.g. Assam 1980, 1989)
                fams.append(None)
                continue
            rows = sorted(by_ls[sid][ls], key=lambda r: -int(r["votes"] or 0))
            t = tmap.get((sid, ls), {})
            valid = int(t.get("valid_votes") or 0)
            electors = int(t.get("electors") or 0)
            unopposed = not win["votes"]
            margin = None if unopposed or len(rows) < 2 or not valid else (int(rows[0]["votes"]) - int(rows[1]["votes"])) / valid * 100
            f = family_of(fam, ls, win["party"], win["candidate"])
            fams.append(f)
            g = gov.get(ls)
            history[ls] = {
                "party": win["party"], "family": f, "candidate": win["candidate"],
                "runner_up": rows[1]["party"] if len(rows) > 1 else None,
                "margin_pct": None if margin is None else round(margin, 2),
                "turnout_pct": round(valid / electors * 100, 1) if valid and electors else None,
                "unopposed": unopposed, "candidates": len(rows),
                "with_government": None if g is None else f == g,
            }
        # A Lok Sabha with no poll breaks a run (the seat was unrepresented).
        tail = []
        for f in reversed(fams):
            if f is None or (tail and f != tail[0]):
                break
            tail.append(f)
        seq = [f for f in fams if f is not None]
        _, switches = streak_and_switches(seq)
        scored = [h for h in history.values() if h and h["with_government"] is not None]
        link = None
        if era == "2008":
            link = old_lookup(s["state"], s["pc_name"])
        elif era == "2023":
            link = mid.get((s["state"], name_key(s["pc_name"])))
        out.append({
            "id": sid, "era": era, "state": s["state"], "name": s["pc_name"], "reserved": s["reserved"],
            "wikidata": s.get("wikidata") or None, "history": history,
            "streak": len(tail), "streak_family": tail[0] if tail else None, "switches": switches,
            "bellwether_hits": sum(1 for h in scored if h["with_government"]), "bellwether_scored": len(scored),
            "same_name_earlier": link,  # "same name, redrawn boundaries": never the same area
        })
    return out


def main() -> None:
    import csv as _csv
    import json
    out_dir = HERE.parent / "data"
    results = list(_csv.DictReader((out_dir / "results.csv").open(encoding="utf-8")))
    seats = list(_csv.DictReader((out_dir / "seats.csv").open(encoding="utf-8")))
    turnout = list(_csv.DictReader((out_dir / "turnout.csv").open(encoding="utf-8")))
    hist = seat_histories(results, seats, turnout, load_families(), load_governments())
    names = {r["family"]: r["family_name"] for r in _csv.DictReader((MAP / "party_families.csv").open(encoding="utf-8"))}
    gov = list(_csv.DictReader((MAP / "governments.csv").open(encoding="utf-8")))
    (out_dir / "seat_history.json").write_text(json.dumps({"seats": hist, "family_names": names, "governments": gov},
                                                          ensure_ascii=False, separators=(",", ":")), encoding="utf-8", newline="\n")
    print(f"{len(hist)} seat histories ->", out_dir / "seat_history.json")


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


if __name__ == "__main__":
    main()
