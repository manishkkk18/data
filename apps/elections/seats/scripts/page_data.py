"""Compact files the page reads, plus the downloadable CSV.

  ../data/web/seats.json   one record per seat (both eras + Assam/J&K 2024), party families,
                           colour assignments, governments
  ../data/web/growth.json  copy of ../data/growth.json
  ../data/web/india-votes-seat-results.csv   winner, runner-up, margin, turnout per seat per Lok Sabha

Colour rule (identical for every party): the 4 party families with the most seats won in
2009-2024 get a colour; every other party is grey (and always labelled).
"""
from __future__ import annotations

import csv
import json
import shutil
from collections import Counter
from pathlib import Path

HERE = Path(__file__).parent
DATA = HERE.parent / "data"
WEB = DATA / "web"
# Colour slots. On a map any two parties can be neighbours, so the palette has to pass the
# dataviz validator for ALL pairs (not just adjacent ones): only 4 colours do, in both modes
# (light on #f7f5ef / dark on #16151b: CVD dE >= 10.6 / 12.0, normal-vision dE >= 21.6 / 17.9).
SLOTS_LIGHT = ["#2f6fd0", "#e07a1f", "#14a383", "#a3286e"]  # blue, orange, teal, magenta
SLOTS_DARK = ["#5a8ee6", "#cf7428", "#25a88c", "#ad387e"]
N_COLOURS = 4


def main() -> None:
    d = json.loads((DATA / "seat_history.json").read_text(encoding="utf-8"))
    seats, names, govs = d["seats"], d["family_names"], d["governments"]
    wins = Counter()
    for s in seats:
        if s["era"] in ("2008", "2023"):
            for h in s["history"].values():
                if h and not h["family"].startswith("IND:"):
                    wins[h["family"]] += 1
    top = [f for f, _ in wins.most_common(N_COLOURS)]
    # Which parties get a colour is decided by the rule above; each gets the slot nearest its
    # usual colour, so readers aren't misled (BJP saffron-orange, INC blue, AITC green -> teal,
    # SP red -> magenta). A different top 4 would take the remaining slots in order.
    usual = {"BJP": 1, "INC": 0, "AITC": 2, "SP": 3}
    free = [i for i in range(N_COLOURS) if i not in {usual[f] for f in top if f in usual}]
    colours = {}
    for f in top:
        i = usual[f] if f in usual else free.pop(0)
        colours[f] = {"slot": i, "light": SLOTS_LIGHT[i], "dark": SLOTS_DARK[i]}

    # Night-lights growth per 2008 constituency over each term, as in growth.py:
    # log change in the sum of lights x100 (2014 term: 2015 -> 2019; 2019 term: 2019 -> 2024).
    import math
    lights = {}
    for r in csv.DictReader((DATA / "pc_nightlights.csv").open(encoding="utf-8")):
        if r["sum_rad"]:
            lights[(r["pc_id"], int(r["year"]))] = float(r["sum_rad"])
    def g(pc, y0, y1):
        a, b = lights.get((pc, y0)), lights.get((pc, y1))
        return round((math.log(b) - math.log(a)) * 100, 1) if a and b and a > 0 and b > 0 else None

    out = []
    for s in seats:
        hist = {}
        for ls, h in s["history"].items():
            hist[ls] = None if not h else [h["party"], h["family"], h["candidate"], h["runner_up"], h["margin_pct"],
                                           h["turnout_pct"], 1 if h["unopposed"] else 0, h["with_government"], h["candidates"]]
        out.append({"id": s["id"], "era": s["era"], "st": s["state"], "nm": s["name"], "res": s["reserved"],
                    "h": hist, "sk": s["streak"], "skf": s["streak_family"], "sw": s["switches"],
                    "bh": s["bellwether_hits"], "bs": s["bellwether_scored"], "prev": s["same_name_earlier"],
                    # night-lights growth [2014 term, 2019 term]; 2008 constituencies only
                    "ng": [g(s["id"], 2015, 2019), g(s["id"], 2019, 2024)] if s["era"] == "2008" else None})
    WEB.mkdir(parents=True, exist_ok=True)
    (WEB / "seats.json").write_text(json.dumps({
        "fields": ["party", "family", "candidate", "runner_up", "margin_pct", "turnout_pct", "unopposed", "with_government", "candidates"],
        "seats": out, "families": names, "colours": colours, "governments": govs,
        "colour_rule": "The 4 party families with the most seats won 2009-2024 have a colour (nearest their usual colour); all others are grey and labelled. Only 4 colours stay distinguishable for every pair, including for colour-blind readers.",
    }, ensure_ascii=False, separators=(",", ":")), encoding="utf-8", newline="\n")
    shutil.copy(DATA / "growth.json", WEB / "growth.json")

    with (WEB / "india-votes-seat-results.csv").open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["boundaries", "seat_id", "state", "seat", "reserved", "lok_sabha", "winner", "party", "party_family",
                    "runner_up_party", "margin_pct_of_valid_votes", "turnout_valid_votes_pct_of_electors", "unopposed",
                    "same_family_as_government"])
        for s in seats:
            for ls, h in s["history"].items():
                if h:
                    w.writerow([s["era"], s["id"], s["state"], s["name"], s["reserved"], ls, h["candidate"], h["party"], h["family"],
                                h["runner_up"] or "", "" if h["margin_pct"] is None else h["margin_pct"],
                                "" if h["turnout_pct"] is None else h["turnout_pct"], "yes" if h["unopposed"] else "",
                                "" if h["with_government"] is None else ("yes" if h["with_government"] else "no")])
    print("colours:", top)
    for p in WEB.iterdir():
        print(f"  {p.name}: {p.stat().st_size:,} bytes")


if __name__ == "__main__":
    main()
