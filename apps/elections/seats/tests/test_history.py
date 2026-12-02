"""Tests for scripts/history.py (run: python apps/elections/seats/tests/test_history.py)."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[1] / "scripts"))
from history import family_of, streak_and_switches, winners  # noqa: E402

n = 0


def test(name, fn):
    global n
    fn()
    n += 1
    print(f"ok {n} - {name}")


def _streaks():
    assert streak_and_switches(["A", "A", "B", "B", "B"]) == (3, 1)  # counts back from the latest
    assert streak_and_switches(["A", "A", "A", "B"]) == (1, 1)       # changed hands last time
    assert streak_and_switches(["A", "B", "A", "B"]) == (1, 3)       # every change is a switch
    assert streak_and_switches([]) == (0, 0)


test("streaks and switches", _streaks)


def _winners():
    rows = [
        {"seat_id": "s1", "lok_sabha": "1984", "votes": "100", "party": "INC"},
        {"seat_id": "s1", "lok_sabha": "1984", "votes": "90", "party": "BJP"},
        {"seat_id": "s1", "lok_sabha": "1984", "votes": "120", "party": "TDP"},  # a delayed 1985 poll row
        {"seat_id": "s2", "lok_sabha": "2024", "votes": "", "party": "BJP"},       # unopposed
    ]
    w = winners(rows)
    assert w["s1"]["1984"]["party"] == "TDP"
    assert w["s2"]["2024"]["party"] == "BJP"


test("winner is the highest vote; an unopposed seat has one row", _winners)


def _families():
    fam = {("*", "INC(I)"): "INC", ("1977", "BLD"): "JNP"}
    assert family_of(fam, "1980", "INC(I)") == "INC"
    assert family_of(fam, "1977", "BLD") == "JNP"
    assert family_of(fam, "1980", "BLD") == "BLD"  # year-specific rows don't leak
    assert family_of(fam, "2024", "XYZ") == "XYZ"  # unmapped: its own family
    assert family_of(fam, "1984", "IND", "A") != family_of(fam, "1989", "IND", "B")  # independents aren't a family
    assert family_of(fam, "1984", "IND", "A") == family_of(fam, "1989", "IND", "A")  # but the same person is


test("party families: renames joined, year-specific rows, unmapped stays itself", _families)
print(f"\n{n} tests passed")
