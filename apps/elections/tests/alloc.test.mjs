// Tests for js/alloc.js. No framework: run `node apps/elections/tests/alloc.test.mjs`
// from the repo root (exits non-zero on the first failure).
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { allocate, keptByRule, womenTotal, voteGap, BILL_STATE_SEATS } from "../js/alloc.js";

const data = JSON.parse(readFileSync(new URL("../data/states.json", import.meta.url), "utf8"));
const U = data.units;
const sum = (m) => [...m.values()].reduce((a, b) => a + b, 0);
let n = 0;
const test = (name, fn) => { fn(); n += 1; console.log(`ok ${n} - ${name}`); };

test("data: 34 units, 543 seats, populations add up to the all-India totals", () => {
  assert.equal(U.length, 34);
  assert.equal(U.reduce((s, u) => s + u.seats, 0), 543);
  for (const y of ["pop1971", "pop2011"]) assert.equal(U.reduce((s, u) => s + u[y], 0), data.india[y]);
  // 2026 state figures are rounded to thousands in the source.
  assert.ok(Math.abs(U.reduce((s, u) => s + u.pop2026, 0) - data.india.pop2026) < 50_000);
});

test("totals always equal the seats requested", () => {
  for (const base of ["pop1971", "pop2011", "pop2026"])
    for (const keepSmall of [true, false]) {
      assert.equal(sum(allocate(U, { mode: "same", base, keepSmall })), 543, `same ${base} ${keepSmall}`);
      for (const total of [543, 600, 700, 815, 850, 1000])
        for (const noLoss of [false, true])
          assert.equal(sum(allocate(U, { mode: "expand", total, base, keepSmall, noLoss })), total, `expand ${total} ${base} ${keepSmall} ${noLoss}`);
    }
});

test("every unit gets at least one seat; no-loss keeps everyone at or above today", () => {
  for (const total of [543, 700, 815, 1000]) {
    const m = allocate(U, { mode: "expand", total, base: "pop2011", keepSmall: false });
    for (const u of U) assert.ok(m.get(u.name) >= 1, u.name);
    const nl = allocate(U, { mode: "expand", total, base: "pop2011", keepSmall: true, noLoss: true });
    for (const u of U) assert.ok(nl.get(u.name) >= u.seats, `${u.name} at ${total}`);
  }
});

test("543 on 1971 population reproduces today's seats within ±1 (method sanity check)", () => {
  // Today's seats were shared on the 1971 census, so the method should give them back.
  // Excluded: Delhi (UT seats are set by Parliament: 7 today, 4 by formula) and
  // Jammu & Kashmir + Ladakh (outside Article 81's formula under J&K's special status: 6 today, 4 by formula).
  const m = allocate(U, { mode: "same", base: "pop1971", keepSmall: true });
  for (const u of U) {
    if (u.name === "NCT of Delhi" || u.name === "Jammu & Kashmir and Ladakh") continue;
    assert.ok(Math.abs(m.get(u.name) - u.seats) <= 1, `${u.name}: ${u.seats} today, ${m.get(u.name)} by formula`);
  }
});

test("uniform +50%: every unit rises, 1-seat units become 2, total 822", () => {
  const m = allocate(U, { mode: "uniform", uplift: 0.5, base: "pop2011", keepSmall: true });
  for (const u of U) assert.equal(m.get(u.name), Math.floor(u.seats * 1.5 + 0.5), u.name);
  assert.equal(m.get("Lakshadweep"), 2);
  // 543 x 1.5 = 814.5, and each of the 15 units with an odd number of seats rounds up by half
  // a seat: 814.5 + 15 x 0.5 = 822.
  assert.equal(U.filter((u) => u.seats % 2).length, 15);
  assert.equal(sum(m), 822);
  assert.ok(U.every((u) => !keptByRule(u, { mode: "uniform", keepSmall: true, base: "pop2011" })));
  assert.equal(sum(allocate(U, { mode: "uniform", uplift: 0, base: "pop2011" })), 543);
});

test("bill's design: 815 state seats, UTs hold today's seats within the 35 cap", () => {
  for (const base of ["pop2011", "pop2026"])
    for (const keepSmall of [true, false]) {
      const m = allocate(U, { mode: "bill", base, keepSmall });
      const states = U.filter((u) => !u.ut).reduce((s, u) => s + m.get(u.name), 0);
      const uts = U.filter((u) => u.ut).reduce((s, u) => s + m.get(u.name), 0);
      assert.equal(states, BILL_STATE_SEATS);
      assert.equal(uts, 19);
      assert.ok(uts <= 35);
    }
});

test("women's seats: one-third of the House nationally", () => {
  assert.equal(womenTotal(543), 181);
  assert.equal(womenTotal(815), 272);
});

test("vote value gap: Rajasthan vs Kerala, 1.8x on 2026 projections with today's seats", () => {
  const g = voteGap(U, "pop2026", (u) => u.seats);
  assert.equal(g.hi.u.name, "Rajasthan");
  assert.equal(g.lo.u.name, "Kerala");
  assert.equal(g.ratio.toFixed(1), "1.8");
});

// PRS Legislative Research, "Issues for Consideration: Delimitation Bills of 2026", Table 1:
// projected seats on the 2011 census, total unchanged / seats up 50%. PRS rounds each state on
// its own, so its columns add up to 548 and 813; ours add up to exactly 543 and 815.
const PRS = {
  "Andaman & Nicobar Islands": [1, 1], "Andhra Pradesh & Telangana": [38, 56], "Arunachal Pradesh": [2, 2], Assam: [14, 21],
  Bihar: [46, 69], Chandigarh: [1, 1], "Dadra & Nagar Haveli and Daman & Diu": [2, 2], Goa: [2, 2], Gujarat: [27, 40],
  Haryana: [11, 17], "Himachal Pradesh": [3, 5], "Jammu & Kashmir and Ladakh": [6, 8], Jharkhand: [15, 22], Karnataka: [27, 41],
  Kerala: [15, 22], Lakshadweep: [1, 1], "Madhya Pradesh": [32, 48], Maharashtra: [50, 75], Manipur: [2, 2], Meghalaya: [2, 2],
  Mizoram: [1, 1], Nagaland: [1, 1], "NCT of Delhi": [7, 11], Odisha: [19, 28], Puducherry: [1, 1], Punjab: [12, 19],
  Rajasthan: [30, 46], Sikkim: [1, 1], "Tamil Nadu": [32, 48], Tripura: [2, 2], "Uttar Pradesh": [89, 133], Uttarakhand: [4, 7],
  "West Bengal": [41, 61],
};
test("PRS comparison: within ±1 per state at 543 and 815", () => {
  assert.equal(Object.keys(PRS).length, 33); // + Ladakh merged: every unit but none extra
  const a = allocate(U, { mode: "same", base: "pop2011", keepSmall: true });
  const b = allocate(U, { mode: "expand", total: 815, base: "pop2011", keepSmall: true });
  for (const [name, [p543, p815]] of Object.entries(PRS)) {
    assert.ok(Math.abs(a.get(name) - p543) <= 1, `${name} at 543: PRS ${p543}, ours ${a.get(name)}`);
    assert.ok(Math.abs(b.get(name) - p815) <= 1, `${name} at 815: PRS ${p815}, ours ${b.get(name)}`);
  }
});

console.log(`\n${n} tests passed`);
