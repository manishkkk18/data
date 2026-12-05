// India Votes part 2: fortresses, swing seats and growth.
// Reads data/web/seats.json (one record per seat per boundary era), data/web/growth.json and
// data/web/pcs.topo.json (2008 constituencies). Neutral by design: every party family is
// treated the same way; colours follow a stated rule (scripts/page_data.py).
import { tr, reveal } from "../../js/ui/motion.js";
import { segmented, setPressed } from "../../js/ui/seg.js";
import { combobox } from "../../js/ui/combobox.js";
import { sectionProgress } from "../../js/ui/progress.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;");
const track = (name) => window.goatcounter?.count?.({ path: `india-votes-seats/${name}`, title: name, event: true });
const dark = matchMedia("(prefers-color-scheme: dark)");
const tok = (n) => getComputedStyle(document.documentElement).getPropertyValue(`--${n}`).trim();

const [D, G, topo] = await Promise.all(["data/web/seats.json", "data/web/growth.json", "data/web/pcs.topo.json"]
  .map((u) => fetch(u).then((r) => r.json())));
const F = Object.fromEntries(D.fields.map((f, i) => [f, i]));
const byId = new Map(D.seats.map((s) => [s.id, s]));
const ERAS = { 1976: ["1977", "1980", "1984", "1989", "1991", "1996", "1998", "1999", "2004"], 2008: ["2009", "2014", "2019", "2024"], 2023: ["2024"] };
const ERA_LABEL = { 1976: "1977–2004 boundaries", 2008: "2009–2024 boundaries (drawn 2008)", 2023: "2024 boundaries (redrawn 2022–23)" };
// successors: a later-era seat whose "same name" link points back to this seat
const next = new Map();
for (const s of D.seats) if (s.prev) next.set(s.prev, s.id);

// ---------------------------------------------------------------- colours
let C = {};
function readColours() {
  const mode = dark.matches ? "dark" : "light";
  C = { other: tok("p-other"), ind: tok("p-ind"), seq: [1, 2, 3, 4, 5].map((i) => tok(`seq-${i}`)), ink: tok("ink"), paper: tok("paper"),
    fam: Object.fromEntries(Object.entries(D.colours).map(([f, c]) => [f, c[mode]])) };
}
readColours();
const famColour = (f) => (!f ? "transparent" : f.startsWith("IND:") ? C.ind : C.fam[f] || C.other);
const famName = (f) => (!f ? "" : f.startsWith("IND:") ? "Independent" : D.families[f] || f);
const textOn = (fill) => (d3.lab(fill).l < 60 ? "#fff" : "#1d1b26");
const pct = (v, d = 1) => (v == null ? "–" : `${v.toFixed(d)}%`);
const h = (s, ls) => s.h[ls];

// ---------------------------------------------------------------- seat card
function chainOf(id) {
  // the seat, its same-name predecessor(s), and successor(s): shown in era order with breaks
  const out = [];
  let s = byId.get(id);
  while (s?.prev && byId.get(s.prev)) s = byId.get(s.prev);
  while (s) { out.push(s); s = byId.get(next.get(s.id)); }
  return out;
}
function block(s, ls) {
  const r = h(s, ls);
  if (!r) return `<div class="blk none" title="${ls}: no poll held"><span class="yr">${ls.slice(2)}</span><span class="pt">–</span></div>`;
  const fill = famColour(r[F.family]);
  const label = `${ls}: ${r[F.candidate]} (${r[F.party]}${r[F.party] !== r[F.family] && !r[F.family].startsWith("IND:") ? `, ${famName(r[F.family])}` : ""})` +
    (r[F.unopposed] ? ", elected unopposed" : `, margin ${pct(r[F.margin_pct])}`) + (r[F.turnout_pct] ? `, turnout ${pct(r[F.turnout_pct])}` : "");
  return `<div class="blk" tabindex="0" style="background:${fill};color:${textOn(fill)}" title="${esc(label)}" aria-label="${esc(label)}">` +
    `<span class="yr">${ls.slice(2)}</span><span class="pt">${esc(r[F.party])}</span></div>`;
}
function renderCard(id, target = $("seatcard")) {
  const chain = chainOf(id);
  const s = byId.get(id);
  if (!s) return;
  const latest = chain.at(-1);
  const lastLs = ERAS[latest.era].filter((ls) => h(latest, ls)).at(-1);
  const last = lastLs ? h(latest, lastLs) : null;
  const strip = chain.map((x, i) => (i ? `<div class="gap" title="Boundaries redrawn: same name, different area" aria-label="Boundaries redrawn"></div>` : "") +
    `<div class="era" style="flex:${ERAS[x.era].length}" aria-label="${ERA_LABEL[x.era]}">${ERAS[x.era].map((ls) => block(x, ls)).join("")}</div>`).join("");
  const streakTxt = latest.sk ? `${famName(latest.skf)}, ${latest.sk} election${latest.sk > 1 ? "s" : ""} in a row` : "–";
  const bell = chain.reduce((a, x) => [a[0] + x.bh, a[1] + x.bs], [0, 0]);
  target.hidden = false;
  target.innerHTML = `<header><div><h2>${esc(latest.nm)}</h2><p class="where">${esc(latest.st)}${latest.res && latest.res !== "GEN" ? ` · reserved (${esc(latest.res)})` : ""}</p></div>` +
    `<div class="share"><button type="button" class="btn btn-quiet" data-copy>Copy link</button></div></header>` +
    `<div class="facts">` +
    `<div class="fact"><p class="t-label">Current streak</p><p class="v">${latest.sk || "–"}</p><p class="c">${esc(streakTxt)}</p></div>` +
    `<div class="fact"><p class="t-label">Switches</p><p class="v">${chain.map((x) => x.sw).join(" + ")}</p><p class="c">changes of winning party, per set of boundaries</p></div>` +
    `<div class="fact"><p class="t-label">With the government</p><p class="v">${bell[0]} of ${bell[1]}</p><p class="c">elections where the winner's party led the next government</p></div>` +
    `<div class="fact"><p class="t-label">Latest result, ${lastLs || "–"}</p><p class="v">${last ? (last[F.unopposed] ? "Unopposed" : pct(last[F.margin_pct])) : "–"}</p>` +
    `<p class="c">${last ? `${esc(last[F.candidate])} (${esc(last[F.party])}) won${last[F.unopposed] ? "" : ` over ${esc(last[F.runner_up] || "–")}; turnout ${pct(last[F.turnout_pct])}`}` : ""}</p></div>` +
    `</div><div class="strip-scroll"><div class="strip">${strip}</div></div>` +
    `<div class="eras">${chain.map((x) => `<span style="flex:${ERAS[x.era].length}">${ERA_LABEL[x.era]}</span>`).join("")}</div>` +
    (chain.find((x) => x.ng) ? (() => { const n = chain.find((x) => x.ng).ng; return `<p class="note">Night-time brightness (2008 constituency): ${n[0] == null ? "–" : fmtG(n[0])} over the 2014 term (2015→2019), ${n[1] == null ? "–" : fmtG(n[1])} over the 2019 term (2019→2024).</p>`; })() : "") +
    (chain.length > 1 ? `<p class="note">Dashed line: the boundaries were redrawn. The seats on either side share a name, not an area; streaks and switches are counted separately for each.</p>` : "") +
    `<details class="detail"><summary>Every result (table)</summary><div class="tbl-scroll"><table><thead><tr><th>Lok Sabha</th><th>Winner</th><th>Party</th><th>Runner-up</th><th>Margin</th><th>Turnout*</th></tr></thead><tbody>` +
    chain.flatMap((x) => ERAS[x.era].map((ls) => {
      const r = h(x, ls);
      return r ? `<tr><td>${ls}</td><td>${esc(r[F.candidate])}</td><td>${esc(r[F.party])}</td><td>${esc(r[F.runner_up] || "–")}</td><td>${r[F.unopposed] ? "unopposed" : pct(r[F.margin_pct])}</td><td>${pct(r[F.turnout_pct])}</td></tr>`
        : `<tr><td>${ls}</td><td colspan="5">no poll held</td></tr>`;
    })).join("") + `</tbody></table><p class="note">* Valid votes as a share of electors.</p></div></details>`;
  target.querySelector("[data-copy]").addEventListener("click", async (e) => {
    const url = `${location.origin}${location.pathname}#seat=${id}`;
    history.replaceState(null, "", `#seat=${id}`);
    try { await navigator.clipboard.writeText(url); e.target.textContent = "Link copied"; } catch { e.target.textContent = url; }
    track("copy-seat");
  });
}

// ---------------------------------------------------------------- finder
const finderItems = D.seats.filter((s) => s.era !== "1976" || !next.has(s.id))
  .map((s) => ({ id: s.id, label: `${s.nm}, ${s.st}${s.era === "1976" ? " (1977–2004 seat)" : s.era === "2023" ? " (2024 boundaries)" : ""}` }))
  .sort((a, b) => a.label.localeCompare(b.label));
let selected = null;
const finder = combobox($("find"), $("find-list"), finderItems, {
  label: (x) => x.label,
  match: (x, q) => x.label.toLowerCase().includes(q),
  onSelect: (x) => pick(x?.id ?? null),
});
function pick(id, scroll = false) {
  selected = id;
  if (!id) { $("seatcard").hidden = true; history.replaceState(null, "", location.pathname); paintMap(); return; }
  finder.set(finderItems.find((x) => x.id === id) || finderItems.find((x) => chainOf(id).some((c) => c.id === x.id)));
  renderCard(id);
  history.replaceState(null, "", `#seat=${id}`);
  paintMap();
  if (scroll) $("seatcard").scrollIntoView({ behavior: "smooth", block: "start" });
  track("pick");
}
// Examples chosen by rule, not by party: the longest 1977-2004 streak, the most switches, a perfect bellwether.
{
  const s76 = D.seats.filter((s) => s.era === "1976");
  const s08 = D.seats.filter((s) => s.era === "2008");
  const ex = [
    ["Longest 1977–2004 streak", [...s76].sort((a, b) => b.sk - a.sk || a.nm.localeCompare(b.nm))[0]],
    ["Most switches", [...s76].sort((a, b) => b.sw - a.sw || a.nm.localeCompare(b.nm))[0]],
    ["Always with the government, 2009–24", [...s08].filter((s) => s.bs === 4 && s.bh === 4).sort((a, b) => a.nm.localeCompare(b.nm))[0]],
  ].filter((e) => e[1]);
  $("examples").innerHTML = "Try: " + ex.map(([why, s]) => `<button type="button" data-id="${s.id}">${esc(s.nm)} <span class="note">(${why})</span></button>`).join("");
  $("examples").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) pick(b.dataset.id); });
}

// ---------------------------------------------------------------- map
const feats = topojson.feature(topo, topo.objects[Object.keys(topo.objects)[0]]).features;
const mapEl = $("pcmap");
const tip = $("map-tip");
let mode = "party", isolate = null;
const s08 = (pcId) => byId.get(String(pcId));
const redrawn = (s) => s && (s.st === "Assam" || s.st === "Jammu & Kashmir") && !h(s, "2024");
const MODES = {
  party: { value: (s) => h(s, "2024")?.[F.family], colour: (v) => famColour(v),
    legend: () => Object.keys(D.colours).map((f) => [f, famName(f), famColour(f)]).concat([["__other", "Other parties", C.other], ["__ind", "Independents", C.ind]]),
    note: "2024 winners by party. Coloured: the four parties with the most seats in 2009–2024 (by that rule); every other party is grey and named on hover. Assam and Jammu & Kashmir were redrawn before 2024, so their 2008 shapes are hatched; use the seat finder for their 2024 seats." },
  streak: { value: (s) => s.sk, colour: (v) => C.seq[Math.max(0, v - 1)], legend: () => [1, 2, 3, 4].map((v) => [v, `${v} in a row`, C.seq[v - 1]]),
    note: "Elections in a row, ending in 2024, that the same party has won the seat (on 2008 boundaries, so at most 4)." },
  switches: { value: (s) => s.sw, colour: (v) => C.seq[v + 1], legend: () => [0, 1, 2, 3].map((v) => [v, v === 0 ? "never changed" : `${v} change${v > 1 ? "s" : ""}`, C.seq[v + 1]]),
    note: "Changes of winning party between consecutive elections, 2009–2024 (at most 3)." },
  switches77: { value: (s) => {
      const p = byId.get(s.prev);
      if (!p) return null;
      const a = ERAS[1976].map((ls) => h(p, ls)?.[F.family]).filter(Boolean).at(-1), b = h(s, "2009")?.[F.family];
      return p.sw + s.sw + (a && b && a !== b ? 1 : 0);
    }, colour: (v) => C.seq[Math.min(4, Math.floor(v / 3))],
    legend: () => [[0, "0–2", C.seq[0]], [3, "3–5", C.seq[1]], [6, "6–8", C.seq[2]], [9, "9–11", C.seq[3]], [12, "12", C.seq[4]]],
    note: "Changes of winning party since 1977, linking each seat to the 1977–2004 seat of the same name. The boundaries were redrawn in 2008, so this joins two different areas that share a name; hatched seats have no same-name predecessor." },
  bell: { value: (s) => (s.bs ? s.bh : null), colour: (v) => C.seq[v], legend: () => [0, 1, 2, 3, 4].map((v) => [v, `${v} of 4`, C.seq[v]]),
    note: "How often, 2009–2024, the seat's winner was from the party that went on to lead the government (the Prime Minister's party)." },
  // Night-lights growth over a term: five equal-count groups (quintiles) for that term, one hue.
  growth: { value: (s) => s.ng?.[term] ?? null, colour: (v) => C.seq[growthBin(v)],
    legend: () => growthCuts().map((_, i, cuts) => [`g${i}`, i === 0 ? `under ${fmtG(cuts[1])}` : i === 4 ? `${fmtG(cuts[4])} or more` : `${fmtG(cuts[i])} to ${fmtG(cuts[i + 1])}`, C.seq[i]]),
    note: "Change in each constituency's night-time brightness (NASA Black Marble) over the term, in five equal-sized groups. This is raw growth: it doesn't account for state differences or starting brightness, and says nothing about parties. Section 3 compares seats by their MP's party, within states." },
};
let term = 1; // 0: 2014 term (2015->2019), 1: 2019 term (2019->2024)
const pctChange = (logPts) => (Math.exp(logPts / 100) - 1) * 100; // stored as log change x100
const fmtG = (v) => `${pctChange(v) >= 0 ? "+" : "−"}${Math.abs(pctChange(v)).toFixed(0)}%`;
const growthCache = {};
function growthCuts() { // [min, q20, q40, q60, q80] of the term's values
  if (!growthCache[term]) {
    const v = D.seats.filter((s) => s.era === "2008" && s.ng?.[term] != null).map((s) => s.ng[term]).sort((a, b) => a - b);
    growthCache[term] = [0, .2, .4, .6, .8].map((q) => v[Math.floor(q * (v.length - 1))]);
  }
  return growthCache[term];
}
const growthBin = (v) => { const c = growthCuts(); let i = 0; while (i < 4 && v >= c[i + 1]) i++; return i; };
let paths;
function drawMap() {
  const W = mapEl.clientWidth;
  const H = Math.round(W * 1.08);
  const proj = d3.geoMercator().fitSize([W, H], { type: "FeatureCollection", features: feats });
  const path = d3.geoPath(proj);
  const svg = d3.select(mapEl).html("").append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("role", "img")
    .attr("aria-label", "Map of Lok Sabha constituencies. Use the seat finder above for any seat's details.");
  svg.append("defs").html(`<pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="${C.paper}"/><line x1="0" y1="0" x2="0" y2="6" stroke="${C.other}" stroke-width="2"/></pattern>`);
  paths = svg.append("g").selectAll("path").data(feats).join("path").attr("class", "pc").attr("d", path)
    .attr("data-id", (f) => f.properties.pc_id)
    .on("pointermove", (ev, f) => showTip(ev, s08(f.properties.pc_id)))
    .on("pointerleave", () => { tip.hidden = true; })
    .on("click", (ev, f) => pick(String(f.properties.pc_id), true));
  paintMap(true);
}
function showTip(ev, s) {
  if (!s) return;
  const r = mapEl.getBoundingClientRect();
  const l = h(s, "2024") || h(s, "2019");
  tip.innerHTML = `<b>${esc(s.nm)}</b> <span class="dim">${esc(s.st)}</span>` +
    (redrawn(s) ? `<div class="dim">Redrawn before 2024: see the seat finder</div>` : "") +
    (l ? `<div class="row"><span>${h(s, "2024") ? "2024" : "2019"}</span><span>${esc(l[F.party])}</span></div>` : "") +
    `<div class="row"><span>Streak</span><span>${s.sk}</span></div><div class="row"><span>Switches 2009–24</span><span>${s.sw}</span></div>` +
    `<div class="row"><span>With government</span><span>${s.bh} of ${s.bs}</span></div>` +
    (s.ng ? `<div class="row"><span>Night lights 2019→24</span><span>${s.ng[1] == null ? "–" : fmtG(s.ng[1])}</span></div>` +
      `<div class="row"><span>Night lights 2015→19</span><span>${s.ng[0] == null ? "–" : fmtG(s.ng[0])}</span></div>` : "");
  tip.hidden = false;
  const x = ev.clientX - r.left, y = ev.clientY - r.top;
  tip.style.left = `${Math.min(x + 14, r.width - tip.offsetWidth)}px`;
  tip.style.top = `${Math.max(0, y - tip.offsetHeight - 10)}px`;
}
function paintMap(instant) {
  if (!paths) return;
  const m = MODES[mode];
  // Night lights don't depend on elections, so redrawn Assam/J&K seats are coloured in "growth".
  const val = (f) => { const s = s08(f.properties.pc_id); return !s || redrawn(s) && !["switches77", "growth"].includes(mode) ? undefined : m.value(s); };
  const fill = (f) => {
    const s = s08(f.properties.pc_id);
    if (!s || redrawn(s) && ["party", "streak", "bell"].includes(mode)) return "url(#hatch)";
    const v = val(f);
    return v == null ? "url(#hatch)" : m.colour(v);
  };
  const sel = (s) => [s?.id, s?.prev, next.get(s?.id)].includes(selected) || chainOf(selected || "").some((c) => c.id === s?.id);
  (instant ? paths : tr(paths, "fill", 300)).attr("fill", fill);
  // legend isolation compares the legend key: in "growth" the key is the group (g0..g4)
  const key = (f) => (mode === "growth" ? (val(f) == null ? null : `g${growthBin(val(f))}`) : val(f));
  paths.classed("sel", (f) => Boolean(selected) && sel(s08(f.properties.pc_id)))
    .classed("dim", (f) => isolate != null && String(key(f)) !== String(isolate) && !(isolate === "__other" && !D.colours[val(f)] && !String(val(f)).startsWith("IND:")) && !(isolate === "__ind" && String(val(f)).startsWith("IND:")));
  $("term-ctl").hidden = mode !== "growth";
  $("map-legend").innerHTML = m.legend().map(([v, label, col]) =>
    `<button type="button" class="key" data-v="${esc(v)}" aria-pressed="${String(isolate) === String(v)}"><span class="sw" style="background:${col}"></span>${esc(label)}</button>`).join("") +
    (mode === "growth" ? "" : `<span class="key"><span class="sw" style="background:repeating-linear-gradient(45deg,${C.other} 0 2px,transparent 2px 5px)"></span>${mode === "switches77" ? "No same-name seat before 2008" : "Redrawn before 2024 / no data"}</span>`);
  $("map-note").textContent = m.note + " Tap a legend entry to show only those seats.";
}
segmented($("mapmode"), (v) => { mode = v; isolate = null; paintMap(); track(`map-${v}`); });
segmented($("growth-term"), (v) => { term = +v; isolate = null; paintMap(); track(`map-growth-${v}`); });
$("map-legend").addEventListener("click", (e) => {
  const b = e.target.closest("button.key"); if (!b) return;
  isolate = String(isolate) === b.dataset.v ? null : b.dataset.v;
  paintMap();
});

// ---------------------------------------------------------------- lists
const rowBtn = (s, meta) => `<li><button type="button" data-id="${s.id}"><span>${esc(s.nm)} <span class="meta">${esc(s.st)}</span></span><span class="meta">${meta}</span></button></li>`;
function lists() {
  // Fortresses: for every party family, the seats it has won in every election of an era. Same format for each.
  const fams = new Map();
  for (const s of D.seats) {
    if (s.era === "2023" || !s.skf || s.skf.startsWith("IND:")) continue;
    const full = s.sk === ERAS[s.era].length;
    if (!full) continue;
    const k = s.skf;
    if (!fams.has(k)) fams.set(k, { 1976: [], 2008: [] });
    fams.get(k)[s.era].push(s);
  }
  const order = [...fams.entries()].sort((a, b) => (b[1][2008].length + b[1][1976].length) - (a[1][2008].length + a[1][1976].length) || a[0].localeCompare(b[0]));
  $("fort-note").textContent = "Seats a party has won in every election of an era: all 4 since 2009, or all 9 from 1977 to 2004. Parties in order of the number of such seats.";
  $("fortresses").innerHTML = order.map(([f, e]) => `<div class="fam"><h4><span class="dot" style="background:${famColour(f)}"></span>${esc(famName(f))}</h4>` +
    `<details><summary>${e[2008].length} seat${e[2008].length === 1 ? "" : "s"} 2009–2024${e[1976].length ? `, ${e[1976].length} in 1977–2004` : ""}</summary><ol class="rows">` +
    e[2008].concat(e[1976]).sort((a, b) => a.nm.localeCompare(b.nm)).map((s) => rowBtn(s, s.era === "1976" ? "all 9, 1977–2004" : "all 4, 2009–24")).join("") + `</ol></details></div>`).join("");
  const vol = (era) => {
    const S = D.seats.filter((s) => s.era === era).sort((a, b) => b.sw - a.sw || a.nm.localeCompare(b.nm));
    const max = S[0].sw;
    const top = S.filter((s) => s.sw === max);
    $("volatile").innerHTML = `<li class="note">${top.length} seat${top.length === 1 ? "" : "s"} changed party ${max} time${max > 1 ? "s" : ""} (${era === "2008" ? "every election since 2009" : "of 8 possible, 1977–2004"}):</li>` +
      top.map((s) => rowBtn(s, `${s.sw} switches`)).join("");
  };
  segmented($("vol-era"), (v) => vol(v));
  vol("2008");
  const bell = D.seats.filter((s) => s.era !== "2023" && s.bs >= 4 && s.bh === s.bs).sort((a, b) => b.bs - a.bs || a.nm.localeCompare(b.nm));
  $("bellwethers").innerHTML = `<li class="note">${bell.length} seats always voted for the party that went on to lead the government (1996, when that was unclear, is not counted):</li>` +
    bell.map((s) => rowBtn(s, `${s.bh} of ${s.bs}, ${s.era === "1976" ? "1977–2004" : "2009–24"}`)).join("");
  for (const id of ["fortresses", "volatile", "bellwethers"]) $(id).addEventListener("click", (e) => { const b = e.target.closest("button[data-id]"); if (b) pick(b.dataset.id, true); });
}

// ---------------------------------------------------------------- growth
function growth() {
  const T = G.terms;
  const ci = (r) => `${r.coef > 0 ? "+" : ""}${r.coef.toFixed(1)} [${r.ci[0].toFixed(1)}, ${r.ci[1].toFixed(1)}]`;
  const crosses = (r) => r.ci[0] <= 0 && r.ci[1] >= 0;
  const p = T.pooled.within_state;
  $("growth-lede").innerHTML = `Night-time brightness from NASA's satellites is a rough proxy for economic activity. Over each Lok Sabha term since 2014, did seats whose MP was from the Prime Minister's party brighten faster than other seats in the same state? ` +
    `<b>${crosses(p) ? "No clear difference." : "A difference, with caveats below."}</b> Within states, aligned seats grew ${Math.abs(p.coef).toFixed(1)} percentage points ${p.coef >= 0 ? "more" : "less"} over a term on average, but the 95% range runs from ${p.ci[0].toFixed(1)} to ${p.ci[1].toFixed(1)}${crosses(p) ? ", which includes zero" : ""}. ` +
    `The closest-fought seats, the most like-for-like comparison, point ${T.pooled.close.coef < 0 ? "the other way" : "the same way"} but with a wide range that also includes zero.`;
  const tile = (label, big, cap) => `<div class="tile"><p class="t-label">${label}</p><p class="t-big">${big}</p><p class="t-cap">${cap}</p></div>`;
  $("growth-tiles").innerHTML =
    tile("2014 term (2015→2019)", `${T["2014"].within_state.coef > 0 ? "+" : ""}${T["2014"].within_state.coef.toFixed(1)} pts`, `95% range ${T["2014"].within_state.ci.map((v) => v.toFixed(1)).join(" to ")}. ${T["2014"].n_aligned} of ${T["2014"].n_seats} seats aligned.`) +
    tile("2019 term (2019→2024)", `${T["2019"].within_state.coef > 0 ? "+" : ""}${T["2019"].within_state.coef.toFixed(1)} pts`, `95% range ${T["2019"].within_state.ci.map((v) => v.toFixed(1)).join(" to ")}. ${T["2019"].n_aligned} of ${T["2019"].n_seats} seats aligned.`) +
    tile("Close elections, both terms", `${T.pooled.close.coef > 0 ? "+" : ""}${T.pooled.close.coef.toFixed(1)} pts`, `95% range ${T.pooled.close.ci.map((v) => v.toFixed(1)).join(" to ")}. ${T.pooled.close.n} seats with margins under 5%.`);

  // estimates chart
  const specs = [["raw", "Raw difference"], ["within_state", "Within states"], ["within_state_nda", "Within states, NDA as 'aligned'"], ["with_controls", "Within states, + margin, streak, switches"], ["close", "Close elections only"]];
  const terms = [["2014", "2014 term"], ["2019", "2019 term"], ["pooled", "Both terms"]];
  const tcol = [C.seq[2], C.seq[3], C.seq[4]];
  $("est-legend").innerHTML = terms.map(([, l], i) => `<span class="key"><span class="dot" style="background:${tcol[i]}"></span>${l}</span>`).join("");
  const el = $("estimates"), W = el.clientWidth, narrow = W < 560;
  const M = { t: 20, r: 16, b: 30, l: narrow ? 150 : 270 }, rh = 46;
  const Hh = M.t + specs.length * rh + M.b;
  const all = specs.flatMap(([k]) => terms.map(([t]) => T[t][k])).filter((r) => r && r.ci);
  const x = d3.scaleLinear().domain([d3.min(all, (r) => r.ci[0]), d3.max(all, (r) => r.ci[1])]).nice().range([M.l, W - M.r]);
  const svg = d3.select(el).html("").append("svg").attr("width", W).attr("height", Hh).attr("role", "img")
    .attr("aria-label", "Estimated difference in growth, aligned minus other seats, with 95% intervals, by method and term.");
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${Hh - M.b + 6})`).call(d3.axisBottom(x).ticks(narrow ? 4 : 8).tickFormat((v) => `${v > 0 ? "+" : ""}${v}`).tickSize(0)).call((g) => g.select(".domain").remove());
  svg.append("line").attr("class", "zero").attr("x1", x(0)).attr("x2", x(0)).attr("y1", M.t - 6).attr("y2", Hh - M.b);
  specs.forEach(([k, label], i) => {
    const y0 = M.t + i * rh;
    svg.append("text").attr("class", "row-label").attr("x", M.l - 12).attr("y", y0 + rh / 2).attr("dy", ".35em").attr("text-anchor", "end").text(label);
    terms.forEach(([t], j) => {
      const r = T[t][k];
      if (!r || !r.ci) return;
      const y = y0 + 10 + j * 12;
      svg.append("line").attr("class", "est-ci").attr("x1", x(r.ci[0])).attr("x2", x(r.ci[1])).attr("y1", y).attr("y2", y).attr("stroke", tcol[j]);
      svg.append("circle").attr("cx", x(r.coef)).attr("cy", y).attr("r", 4.5).attr("fill", tcol[j]).attr("stroke", C.paper).attr("stroke-width", 1.5)
        .append("title").text(`${label}, ${terms[j][1]}: ${ci(r)} (n = ${r.n})`);
    });
  });

  // distributions
  // Never narrower than the labels plus a plot (a redraw mid-resize can measure ~0).
  const de = $("dists"), dW = Math.max(de.clientWidth, 280), dH = 4 * 34 + 40;
  const rows = ["2014", "2019"].flatMap((t) => [["aligned", t], ["not_aligned", t]]);
  const vals = rows.flatMap(([a, t]) => T[t].dist[a]);
  const dx = d3.scaleLinear().domain([Math.min(0, d3.min(vals)), d3.max(vals)]).nice().range([140, dW - 16]);
  const ds = d3.select(de).html("").append("svg").attr("width", dW).attr("height", dH).attr("role", "img").attr("aria-label", "Growth percentiles by alignment and term.");
  ds.append("g").attr("class", "axis").attr("transform", `translate(0,${dH - 22})`).call(d3.axisBottom(dx).ticks(5).tickFormat((v) => `${v}`).tickSize(0)).call((g) => g.select(".domain").remove());
  rows.forEach(([a, t], i) => {
    const q = T[t].dist[a], y = 14 + i * 34;
    ds.append("text").attr("class", "row-label").attr("x", 130).attr("y", y).attr("dy", ".35em").attr("text-anchor", "end").text(`${t} term, ${a === "aligned" ? "aligned" : "other"}`);
    ds.append("line").attr("x1", dx(q[0])).attr("x2", dx(q[4])).attr("y1", y).attr("y2", y).attr("stroke", C.seq[2]).attr("stroke-width", 2);
    ds.append("rect").attr("x", dx(q[1])).attr("width", dx(q[3]) - dx(q[1])).attr("y", y - 7).attr("height", 14).attr("rx", 3).attr("fill", a === "aligned" ? C.seq[3] : C.seq[1]);
    ds.append("circle").attr("cx", dx(q[2])).attr("cy", y).attr("r", 4).attr("fill", C.ink);
  });
  ds.append("text").attr("x", dW - 16).attr("y", dH - 4).attr("text-anchor", "end").attr("class", "val").text("growth over the term, %");

  // binned scatter
  const be = $("binned"), bW = Math.max(be.clientWidth, 280), bH = 240, bins = T.pooled.binned_margin;
  const bx = d3.scaleLinear().domain(d3.extent(bins, (b) => b.x)).nice().range([44, bW - 12]);
  const by = d3.scaleLinear().domain(d3.extent(bins, (b) => b.y)).nice().range([bH - 30, 10]);
  const bs = d3.select(be).html("").append("svg").attr("width", bW).attr("height", bH).attr("role", "img").attr("aria-label", "Binned scatter of growth against winning margin.");
  bs.append("g").attr("class", "axis").attr("transform", `translate(0,${bH - 26})`).call(d3.axisBottom(bx).ticks(5).tickSize(0)).call((g) => g.select(".domain").remove());
  bs.append("g").attr("class", "axis").attr("transform", "translate(40,0)").call(d3.axisLeft(by).ticks(4).tickSize(0)).call((g) => g.select(".domain").remove());
  bs.selectAll("circle").data(bins).join("circle").attr("cx", (b) => bx(b.x)).attr("cy", (b) => by(b.y)).attr("r", 5).attr("fill", C.seq[3])
    .append("title").text((b) => `margin ~${b.x.toFixed(1)}%: growth ${b.y.toFixed(1)}% (${b.n} seats)`);
  bs.append("text").attr("x", bW - 12).attr("y", bH - 4).attr("text-anchor", "end").attr("class", "val").text("winning margin, % (adjusted)");

  const c = T.pooled.close;
  $("close-text").innerHTML = `When a seat is decided by a few points, whether the Prime Minister's party just won or just lost is close to a coin toss, so the two groups of seats should otherwise be alike. ` +
    `Comparing ${c.n_won} close seats it narrowly won with ${c.n_lost} it narrowly lost (margins under 5%, both terms), growth differed by ${c.coef > 0 ? "+" : ""}${c.coef.toFixed(1)} points, with a 95% range of ${c.ci[0].toFixed(1)} to ${c.ci[1].toFixed(1)}. ` +
    `That range includes zero and is wide, because there are few close seats: it can neither show an effect nor rule out a moderate one, in either direction.`;
}

// ---------------------------------------------------------------- simple comparisons
// Average growth by type of seat (dot) with a 95% range (line), as measured or within states.
// One x scale per term, shared by both views, so switching the view moves the dots.
let cmpTerm = "2019", cmpView = "raw";
const ORDER = ["aligned", "consistent", "streak", "margin"];
function comparisons(instant) {
  const T = G.terms[cmpTerm].groups;
  const all = ORDER.flatMap((k) => T[k].groups.flatMap((g) => [g.raw[1], g.raw[2], g.within[1], g.within[2]]));
  const grid = $("cmp-grid");
  if (!grid.children.length || grid.dataset.term !== cmpTerm || grid._w !== grid.clientWidth) {
    grid.innerHTML = ORDER.map((k) => `<div class="cmp" data-k="${k}"><h4>${esc(T[k].title)}</h4><div class="chart"></div></div>`).join("");
    grid.dataset.term = cmpTerm;
    grid._w = grid.clientWidth;
    instant = true;
  }
  ORDER.forEach((k) => {
    const el = grid.querySelector(`.cmp[data-k="${k}"] .chart`);
    const rows = T[k].groups;
    // Each group's label sits on its own line above its range, so long labels never collide.
    const W = el.clientWidth, rh = 48, ly = 13, cy = 33, M = { t: 16, r: 52, b: 24, l: 8 };
    const H = M.t + rows.length * rh + M.b;
    const x = d3.scaleLinear().domain(d3.extent(all)).nice().range([M.l, W - M.r]);
    let svg = d3.select(el).select("svg");
    if (svg.empty()) {
      svg = d3.select(el).append("svg").attr("role", "img");
      svg.append("g").attr("class", "axis");
      svg.append("g").attr("class", "rows");
      svg.append("text").attr("class", "top5 hdr").attr("y", 10).attr("text-anchor", "end").text("In fastest 20%");
    }
    svg.select(".hdr").attr("x", W - 4);
    svg.attr("width", W).attr("height", H).attr("aria-label", `${T[k].title}: average growth by group, ${cmpView === "raw" ? "as measured" : "within states"}, ${cmpTerm} term.`);
    svg.select(".axis").attr("transform", `translate(0,${H - M.b + 4})`)
      .call(d3.axisBottom(x).ticks(W < 420 ? 3 : 5).tickFormat((v) => fmtG(v)).tickSize(0)).call((g) => g.select(".domain").remove());
    const g = svg.select(".rows").selectAll("g.r").data(rows, (d) => d.label).join((enter) => {
      const r = enter.append("g").attr("class", "r");
      r.append("text").attr("class", "row-label").attr("x", M.l).attr("y", ly);
      r.append("line").attr("class", "ci").attr("y1", cy).attr("y2", cy).attr("stroke-width", 2.5).attr("stroke-linecap", "round");
      r.append("circle").attr("r", 6).attr("cy", cy).attr("stroke-width", 1.5);
      r.append("text").attr("class", "top5").attr("x", W - 4).attr("y", cy).attr("dy", ".35em").attr("text-anchor", "end");
      r.append("title");
      return r;
    });
    g.attr("transform", (d, i) => `translate(0,${M.t + i * rh})`);
    g.select(".row-label").text((d) => `${d.label} (${d.n})`);
    g.select(".top5").attr("x", W - 4).text((d) => `${d.top_fifth_pct.toFixed(0)}%`);
    g.select("title").text((d) => `${d.label}: ${d.n} seats. As measured ${fmtG(d.raw[0])} (${fmtG(d.raw[1])} to ${fmtG(d.raw[2])}); within states ${fmtG(d.within[0])} (${fmtG(d.within[1])} to ${fmtG(d.within[2])}). ${d.top_fifth_pct}% in the fastest-growing fifth.`);
    const v = (d) => d[cmpView];
    const line = g.select("line.ci").attr("stroke", C.seq[2]);
    const dot = g.select("circle").attr("fill", C.seq[4]).attr("stroke", C.paper);
    (instant ? line : tr(line, "c", 450)).attr("x1", (d) => x(v(d)[1])).attr("x2", (d) => x(v(d)[2]));
    (instant ? dot : tr(dot, "c", 450)).attr("cx", (d) => x(v(d)[0]));
  });
  // One sentence that reads the first comparison in the current view.
  const [a, b] = T.aligned.groups;
  const overlap = (p, q) => p[cmpView][1] <= q[cmpView][2] && q[cmpView][1] <= p[cmpView][2];
  const view = cmpView === "raw" ? "As measured" : "Within states";
  const other = cmpView === "raw" ? a.within : a.raw, otherB = cmpView === "raw" ? b.within : b.raw;
  $("cmp-takeaway").innerHTML = `<b>${view}, ${cmpTerm} term:</b> seats with an MP from the Prime Minister's party grew ${fmtG(a[cmpView][0])} on average, ` +
    `other seats ${fmtG(b[cmpView][0])}. ${overlap(a, b) ? "The ranges overlap: no clear difference." : "The ranges don't overlap."} ` +
    `${cmpView === "raw" ? `Within states the figures are ${fmtG(other[0])} and ${fmtG(otherB[0])}: switch the view to see how much of the gap comes from which states the seats are in.`
      : `As measured they were ${fmtG(other[0])} and ${fmtG(otherB[0])}.`}`;
}
segmented($("cmp-term"), (v) => { cmpTerm = v; comparisons(); track(`cmp-${v}`); });
segmented($("cmp-view"), (v) => { cmpView = v; comparisons(); track(`cmp-${v}`); });

// ---------------------------------------------------------------- start
drawMap();
lists();
growth();
comparisons(true);
// The comparison cards change width on their own (one column below 900px, two above), so
// they watch their own grid rather than the map.
let cW = $("cmp-grid").clientWidth;
new ResizeObserver(() => { const w = $("cmp-grid").clientWidth; if (w !== cW) { cW = w; comparisons(true); } }).observe($("cmp-grid"));
let wW = mapEl.clientWidth;
new ResizeObserver(() => { if (mapEl.clientWidth !== wW) { wW = mapEl.clientWidth; drawMap(); growth(); } }).observe(mapEl);
dark.addEventListener("change", () => { readColours(); drawMap(); lists(); growth(); $("cmp-grid").innerHTML = ""; comparisons(true); if (selected) renderCard(selected); });
const m = /seat=([\w-]+)/.exec(location.hash);
if (m && byId.has(m[1])) pick(m[1]);
sectionProgress($("progress"), $("nav"), ["finder", "map", "lists", "growth", "method"]);
reveal("main > section:not(.hero) .wrap");
