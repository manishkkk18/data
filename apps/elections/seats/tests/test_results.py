"""Hand-checked seats: winners compared with the ECI reports' own text (lists of successful
candidates / detailed results), and the streak/switch values that follow from them.
Run after build.py and history.py: python apps/elections/seats/tests/test_results.py
"""
import json
import sys
from pathlib import Path

DATA = Path(__file__).parents[1] / "data"
d = json.loads((DATA / "seat_history.json").read_text(encoding="utf-8"))
seats = {(s["era"], s["state"], s["name"]): s for s in d["seats"]}
n = 0


def check(key, winners, streak, switches, link=None):
    global n
    s = seats[key]
    got = {ls: (h["party"], h["candidate"].upper()) if h else None for ls, h in s["history"].items()}
    for ls, (party, who) in winners.items():
        assert got[ls] and got[ls][0] == party and who in got[ls][1], f"{key} {ls}: got {got[ls]}, ECI says {party} {who}"
    assert (s["streak"], s["switches"]) == (streak, switches), f"{key}: streak/switches {s['streak']}/{s['switches']}"
    if link is not None:
        assert s["same_name_earlier"] == link, f"{key}: link {s['same_name_earlier']}"
    n += 1
    print(f"ok {n} - {key[2]} ({key[0]} boundaries)")


# 1976 boundaries (1977-2004). Amethi: Rajiv Gandhi 1984-91 (INC); BJP in 1998.
check(("1976", "Uttar Pradesh", "Amethi"), {
    "1977": ("BLD", "RAVINDRA PRATAP SINGH"), "1980": ("INC(I)", "SANJAY GANDHI"), "1984": ("INC", "RAJIV GANDHI"),
    "1989": ("INC", "RAJIV GANDHI"), "1991": ("INC", "RAJIV GANDHI"), "1996": ("INC", "SATISH SHARMA"),
    "1998": ("BJP", "SANJAY SINGH"), "1999": ("INC", "SONIA GANDHI"), "2004": ("INC", "RAHUL GANDHI")},
    streak=2, switches=3)  # JNP -> INC (1980 INC(I) is the INC family) -> BJP (1998) -> INC (1999)
check(("1976", "Uttar Pradesh", "Rae Bareli"), {
    "1977": ("BLD", "RAJ NARAIN"), "1980": ("INC(I)", "INDIRA GANDHI"), "2004": ("INC", "SONIA GANDHI")},
    streak=2, switches=3)
# 2008 boundaries (2009-2024)
check(("2008", "Uttar Pradesh", "Varanasi"), {
    "2009": ("BJP", "MURLI MANOHAR JOSHI"), "2014": ("BJP", "NARENDRA MODI"), "2019": ("BJP", "NARENDRA MODI"),
    "2024": ("BJP", "NARENDRA MODI")}, streak=4, switches=0, link="uttar-pradesh-52")  # 1977-99 number
check(("2008", "Kerala", "Thiruvananthapuram"), {
    "2009": ("INC", "SHASHI THAROOR"), "2014": ("INC", "SHASHI THAROOR"), "2019": ("INC", "SHASHI THAROOR"),
    "2024": ("INC", "SHASHI THAROOR")}, streak=4, switches=0)
check(("2008", "Telangana", "Hyderabad"), {
    "2009": ("AIMIM", "ASADUDDIN OWAISI"), "2014": ("AIMIM", "ASADUDDIN OWAISI"), "2019": ("AIMIM", "ASADUDDIN OWAISI"),
    "2024": ("AIMIM", "ASADUDDIN OWAISI")}, streak=4, switches=0, link="andhra-pradesh-30")
print(f"\n{n} hand-checked seats pass")
