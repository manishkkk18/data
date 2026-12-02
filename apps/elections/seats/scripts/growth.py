"""Does political alignment track growth? Night-lights growth over each Lok Sabha term,
by whether the seat's MP belonged to the party that led the government.

Terms (night lights start in 2015, NASA's first annual composite):
  2014 term: elected May 2014, growth 2015 -> 2019 (four of its five years)
  2019 term: elected May 2019, growth 2019 -> 2024
  (the 2024 term has only 2024 -> 2025 so far: shown as too early, not analysed)
Outcome: log change in the seat's sum of lights (x100 ~ % growth over the term).
Aligned: the winner's party family is the Prime Minister's party (BJP in 2014 and 2019).
Robustness: aligned = a pre-poll NDA party (mapping/coalitions.csv).

Models (OLS, standard errors clustered by state):
  1. growth ~ aligned + log(baseline lights) + state fixed effects   (within-state comparison)
  2. + margin, streak, switches as further variables
  3. Close elections: seats where the PM's party was first or second and the margin was
     under 5%; local linear regression of growth on the PM's party's signed margin with a
     jump at 0 (a regression-discontinuity comparison of near-identical contests).
Only (3) supports cautious causal language, and its sample is small.

Output: ../data/growth.json
"""
from __future__ import annotations

import csv
import json
import math
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import statsmodels.formula.api as smf

HERE = Path(__file__).parent
DATA = HERE.parent / "data"
sys.path.insert(0, str(HERE))
from history import MAP, family_of, load_families, load_governments  # noqa: E402

TERMS = {"2014": (2015, 2019), "2019": (2019, 2024)}
CLOSE = 5.0  # % of valid votes


def frame() -> pd.DataFrame:
    hist = json.loads((DATA / "seat_history.json").read_text(encoding="utf-8"))["seats"]
    nl = pd.read_csv(DATA / "pc_nightlights.csv", dtype={"pc_id": str})
    lights = nl.pivot(index="pc_id", columns="year", values="sum_rad")
    fam, gov = load_families(), load_governments()
    nda = defaultdict_set()
    for r in csv.DictReader((MAP / "coalitions.csv").open(encoding="utf-8")):
        nda[r["lok_sabha"]].add(r["code"])
    results = list(csv.DictReader((DATA / "results.csv").open(encoding="utf-8")))
    by = {}
    for r in results:
        by.setdefault((r["seat_id"], r["lok_sabha"]), []).append(r)
    rows = []
    for s in hist:
        if s["era"] != "2008":
            continue
        for ls, (y0, y1) in TERMS.items():
            h = s["history"].get(ls)
            if not h or s["id"] not in lights.index:
                continue
            a, b = lights.at[s["id"], y0], lights.at[s["id"], y1]
            if not (a > 0 and b > 0):
                continue
            cands = sorted(by[(s["id"], ls)], key=lambda r: -int(r["votes"] or 0))
            pm = gov[ls]
            fams = [family_of(fam, ls, c["party"], c["candidate"]) for c in cands[:2]]
            valid = sum(int(c["votes"] or 0) for c in cands)
            # Signed margin of the PM's party: + if it won, - if it came second, None otherwise.
            pm_margin = None
            if len(cands) > 1 and pm in fams:
                m = (int(cands[0]["votes"]) - int(cands[1]["votes"])) / valid * 100
                pm_margin = m if fams[0] == pm else -m
            # streak/switches up to and including this election (2008 boundaries)
            seq = [s["history"][l]["family"] for l in ("2009", "2014", "2019") if l <= ls and s["history"].get(l)]
            streak = 1
            for x, y in zip(reversed(seq[:-1]), reversed(seq[1:])):
                if x != y:
                    break
                streak += 1
            rows.append({
                "seat": s["id"], "name": s["name"], "state": s["state"], "term": ls,
                "growth": (math.log(b) - math.log(a)) * 100, "log_base": math.log(a),
                "aligned": int(h["family"] == pm), "nda": int(h["party"] in nda[ls]),
                "margin": h["margin_pct"], "pm_margin": pm_margin, "streak": streak,
                "switches": sum(1 for x, y in zip(seq, seq[1:]) if x != y),
                "elections": len(seq),  # elections on 2008 boundaries so far: 2 in 2014, 3 in 2019
            })
    return pd.DataFrame(rows)


def defaultdict_set():
    from collections import defaultdict
    return defaultdict(set)


def fit(df: pd.DataFrame, formula: str, term: str) -> dict:
    m = smf.ols(formula, data=df).fit(cov_type="cluster", cov_kwds={"groups": pd.factorize(df["state"])[0]})
    lo, hi = m.conf_int().loc[term]
    return {"coef": round(m.params[term], 2), "ci": [round(lo, 2), round(hi, 2)], "p": round(m.pvalues[term], 3),
            "n": int(m.nobs), "states": int(df["state"].nunique())}


def binned(df: pd.DataFrame, x: str, bins: int = 15) -> list[dict]:
    """Binned scatter of growth against x, both with state means and baseline removed."""
    d = df.dropna(subset=[x]).copy()
    for c in ("growth", x):
        r = smf.ols(f"{c} ~ log_base + C(state)", data=d).fit()
        d[c + "_r"] = r.resid + d[c].mean()
    d["bin"] = pd.qcut(d[x + "_r"], bins, labels=False, duplicates="drop")
    # (binned per term; the pooled bins use the same state-only adjustment)
    g = d.groupby("bin").agg(x=(x + "_r", "mean"), y=("growth_r", "mean"), n=("growth_r", "size"))
    return [{k: round(float(v), 2) for k, v in r.items()} for r in g.to_dict("records")]


GROUPINGS = {
    # key: (label, [(group label, row filter)])
    "aligned": ("MP from the ruling party", [
        ("MP from the PM's party", lambda d: d.aligned == 1), ("MP from another party", lambda d: d.aligned == 0)]),
    "consistent": ("Same party every time", [
        ("Same party every election since 2009", lambda d: d.streak == d.elections),
        ("Changed hands at least once", lambda d: d.streak < d.elections)]),
    "streak": ("Streak at the election", [
        ("1 (new party)", lambda d: d.streak == 1), ("2 in a row", lambda d: d.streak == 2), ("3 in a row", lambda d: d.streak == 3)]),
    "margin": ("Winning margin", [
        ("Close: under 5%", lambda d: d.margin < 5), ("5% to 15%", lambda d: (d.margin >= 5) & (d.margin < 15)),
        ("Over 15%", lambda d: d.margin >= 15)]),
}


def groups(d: pd.DataFrame, fe: str) -> dict:
    """Average growth per group, as measured and within states (state effects and starting
    brightness removed), with simple 95% ranges (mean +/- 1.96 standard errors), and the share
    of each group's seats that are in the term's fastest-growing fifth."""
    d = d.copy()
    r = smf.ols(f"growth ~ log_base + {fe}", data=d).fit()
    d["adj"] = r.resid + d.growth.mean()
    top = d.growth >= d.growth.quantile(.8)
    out = {}
    for key, (title, gs) in GROUPINGS.items():
        rows = []
        for label, f in gs:
            m = f(d).fillna(False).astype(bool)
            g = d[m]
            if len(g) < 5:
                continue
            def ci(x):
                se = x.std(ddof=1) / math.sqrt(len(x))
                return [round(x.mean(), 1), round(x.mean() - 1.96 * se, 1), round(x.mean() + 1.96 * se, 1)]
            rows.append({"label": label, "n": int(len(g)), "raw": ci(g.growth), "within": ci(g.adj),
                         "top_fifth_pct": round(float(top[m].mean() * 100), 1)})
        out[key] = {"title": title, "groups": rows}
    return out


def main() -> None:
    df = frame()
    out = {"terms": {}, "notes": {
        "outcome": "Log change in the constituency's sum of lights over the term, x100 (about % growth)",
        "aligned": "The MP's party family led the government formed after that election (BJP in 2014 and 2019)",
        "robustness": "Aligned = a pre-poll NDA party (seat-winning members listed in mapping/coalitions.csv)",
        "fe": "Within-state comparison: state fixed effects; baseline = log of lights in the term's first year",
        "se": "95% confidence intervals, standard errors clustered by state",
        "close": f"Seats where the PM's party was first or second with a margin under {CLOSE:.0f}% of valid votes",
    }}
    # sanity: NDA seat totals (well-known: 336 in 2014, 353 in 2019)
    for ls in TERMS:
        out.setdefault("nda_seats", {})[ls] = int(frame_all_nda(ls))
    for term, d in [("2014", df[df.term == "2014"]), ("2019", df[df.term == "2019"]), ("pooled", df)]:
        # pooled: compare within the same state AND term (state x term fixed effects)
        fe = "C(state)" if term != "pooled" else "C(state):C(term)"
        res = {
            "n_seats": len(d), "n_aligned": int(d.aligned.sum()),
            "mean_growth": {"aligned": round(d[d.aligned == 1].growth.mean(), 1), "not_aligned": round(d[d.aligned == 0].growth.mean(), 1)},
            "raw": fit(d, "growth ~ aligned", "aligned"),
            "within_state": fit(d, f"growth ~ aligned + log_base + {fe}", "aligned"),
            "within_state_nda": fit(d, f"growth ~ nda + log_base + {fe}", "nda"),
            "with_controls": fit(d.dropna(subset=["margin"]), f"growth ~ aligned + margin + streak + switches + log_base + {fe}", "aligned"),
            "margin": fit(d.dropna(subset=["margin"]), f"growth ~ margin + log_base + {fe}", "margin"),
            "streak": fit(d, f"growth ~ streak + log_base + {fe}", "streak"),
            "switches": fit(d, f"growth ~ switches + log_base + {fe}", "switches"),
        }
        close = d[d.pm_margin.notna() & (d.pm_margin.abs() < CLOSE)].copy()
        close["won"] = (close.pm_margin > 0).astype(int)
        if len(close) >= 20 and close.won.nunique() == 2:
            rd_fe = "+ C(term)" if term == "pooled" else ""
            res["close"] = {**fit(close, f"growth ~ won + pm_margin + won:pm_margin + log_base {rd_fe}", "won"),
                            "n_won": int(close.won.sum()), "n_lost": int((1 - close.won).sum())}
        else:
            res["close"] = {"n": len(close), "note": "too few close contests for a comparison"}
        res["binned_margin"] = binned(d.dropna(subset=["margin"]), "margin")
        res["groups"] = groups(d, fe)
        res["dist"] = {k: np.percentile(d[d.aligned == v].growth, [10, 25, 50, 75, 90]).round(1).tolist()
                       for k, v in (("aligned", 1), ("not_aligned", 0))}
        out["terms"][term] = res
    (DATA / "growth.json").write_text(json.dumps(out, indent=1) + "\n", encoding="utf-8", newline="\n")
    for t, r in out["terms"].items():
        w, c = r["within_state"], r["close"]
        print(f"{t}: n={r['n_seats']} aligned={r['n_aligned']} | mean growth {r['mean_growth']} | within-state {w['coef']} "
              f"[{w['ci'][0]}, {w['ci'][1]}] p={w['p']} | NDA {r['within_state_nda']['coef']} {r['within_state_nda']['ci']} | "
              f"close {c.get('coef')} {c.get('ci')} n={c.get('n')}")
    print("NDA seat totals (expect 336, 353):", out["nda_seats"])


def frame_all_nda(ls: str) -> int:
    """Seats won by the listed NDA parties in that election (all seats, incl. Assam/J&K)."""
    nda = {r["code"] for r in csv.DictReader((MAP / "coalitions.csv").open(encoding="utf-8")) if r["lok_sabha"] == ls}
    best = {}
    for r in csv.DictReader((DATA / "results.csv").open(encoding="utf-8")):
        if r["lok_sabha"] != ls:
            continue
        k = r["seat_id"]
        if k not in best or int(r["votes"] or 0) > int(best[k]["votes"] or 0):
            best[k] = r
    return sum(1 for r in best.values() if r["party"] in nda)


if __name__ == "__main__":
    main()
