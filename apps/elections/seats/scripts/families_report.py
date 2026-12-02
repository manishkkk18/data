"""Party-family coverage report -> ../data/party_families_report.md.

Lists: how many seat wins have a party with a family row; every flagged (split/ambiguous)
row and how many wins it covers; and any party code that won seats in two or more Lok Sabhas
without a family row (it then counts as its own family; check it isn't a rename we missed).
"""
from __future__ import annotations

import csv
import sys
from collections import Counter, defaultdict
from pathlib import Path

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE))
from history import MAP, load_families, winners  # noqa: E402

OUT = HERE.parent / "data"


def main() -> None:
    rows = list(csv.DictReader((OUT / "results.csv").open(encoding="utf-8")))
    fam = load_families()
    spec = list(csv.DictReader((MAP / "party_families.csv").open(encoding="utf-8")))
    w = winners(rows)
    wins = Counter()
    lsets = defaultdict(set)
    for sid, by_ls in w.items():
        for ls, r in by_ls.items():
            wins[(ls, r["party"])] += 1
            lsets[r["party"]].add(ls)
    total = sum(wins.values())
    mapped = sum(n for (ls, p), n in wins.items() if (ls, p) in fam or ("*", p) in fam)
    ind = sum(n for (ls, p), n in wins.items() if p == "IND")
    lines = ["# Party families: coverage", "",
             f"- Seat wins 1977-2024: **{total}** (one per seat per Lok Sabha).",
             f"- Won by a party with a family row: **{mapped}** ({mapped / total:.1%}).",
             f"- Won by independents: {ind} (each independent is their own family).",
             f"- The rest ({total - mapped - ind}) are parties with no row: each is its own family.", "",
             "## Flagged rows (splits and unclear successions: not joined to another party's history)", "",
             "| Code | Years | Family | Wins covered | Note |", "|---|---|---|---|---|"]
    for r in spec:
        if r["flag"]:
            n = sum(c for (ls, p), c in wins.items() if p == r["code"] and (r["years"] == "*" or r["years"] == ls))
            lines.append(f"| {r['code']} | {r['years']} | {r['family_name']} | {n} | {r['note']} |")
    lines += ["", "## Codes that won in two or more Lok Sabhas with no family row (one consistent code: each is simply itself)", "",
              "| Code | Lok Sabhas won | Wins |", "|---|---|---|"]
    for p, ls in sorted(lsets.items(), key=lambda kv: -len(kv[1])):
        if p != "IND" and len(ls) >= 2 and ("*", p) not in fam and not any((l, p) in fam for l in ls):
            lines.append(f"| {p} | {', '.join(sorted(ls))} | {sum(n for (l, q), n in wins.items() if q == p)} |")
    (OUT / "party_families_report.md").write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")
    print("\n".join(lines[:6]))


if __name__ == "__main__":
    main()
