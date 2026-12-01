// India Votes, part 1: the delimitation calculator.
// Charts are drawn once and then updated in place with keyed D3 joins, so every scenario change
// tweens (bars, tile fills, numbers). All motion goes through ui/motion.js, which makes it
// instant under prefers-reduced-motion. No data or seat logic lives here: see alloc.js.
import { allocate, keptByRule, womenSeats, womenTotal, voteGap, BILL_STATE_SEATS, BILL_UT_CAP } from "./alloc.js";
import { TILES, COLS, ROWS } from "./tiles.js";
import { dur, tr, countUp, tw, reveal, rafThrottle, instantly } from "./ui/motion.js";
import { segmented, setPressed } from "./ui/seg.js";
import { combobox } from "./ui/combobox.js";
import { sheet } from "./ui/sheet.js";
import { sectionProgress } from "./ui/progress.js";

// ---------------------------------------------------------------- tokens (re-read on theme change)
let C;
function readTokens() {
  const css = getComputedStyle(document.documentElement);
  const tok = (n) => css.getPropertyValue(`--${n}`).trim();
  C = { gain: tok("gain"), loss: tok("loss"), steel: tok("steel"), today: tok("today"), accent: tok("accent"), ink: tok("ink"), rule: tok("rule"),
    paper: tok("paper"), card: tok("card"), neutral: tok("paper-3"), years: { pop1971: tok("y1971"), pop2011: tok("y2011"), pop2026: tok("y2026") } };
}
readTokens();

const YEARS = [["pop1971", "1971"], ["pop2011", "2011"], ["pop2026", "2026 (projected)"]];
const REGIONS = ["North", "Central", "East", "Northeast", "West", "South"];
const BASE_LABEL = { pop2011: "Census 2011", pop2026: "projected 2026" };

const int = (v) => Math.round(v).toLocaleString("en-IN");
const lakh = (v) => `${(v / 1e5).toFixed(1)} lakh`;
const signed = (v) => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : "0");
const times = (v) => `${v.toFixed(1)}×`;
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
const narrowNow = () => innerWidth < 560;
const short = (n) => (narrowNow() ? n.replace("Andhra Pradesh & Telangana", "AP + Telangana").replace("Dadra & Nagar Haveli and Daman & Diu", "DNH & Daman Diu") : n)
  .replace("Jammu & Kashmir and Ladakh", "J&K and Ladakh").replace("Dadra & Nagar Haveli and Daman & Diu", "DNH and Daman & Diu")
  .replace("Andhra Pradesh & Telangana", "Andhra Pradesh + Telangana").replace("Andaman & Nicobar Islands", "Andaman & Nicobar");
const track = (name) => window.goatcounter?.count?.({ path: `india-votes/${name}`, title: name, event: true });
const $ = (id) => document.getElementById(id);
const abbr = (name) => TILES[name][0];

function tooltip(tipEl, container) {
  return {
    show(html, x, y) {
      tipEl.innerHTML = html; tipEl.hidden = false;
      const cw = container.clientWidth, w = tipEl.offsetWidth, h = tipEl.offsetHeight;
      let left = x + 14; if (left + w > cw) left = Math.max(0, x - w - 14);
      let top = y - h - 10; if (top < 0) top = y + 16;
      tipEl.style.left = `${left}px`; tipEl.style.top = `${top}px`;
    },
    hide() { tipEl.hidden = true; },
  };
}
const rel = (ev, el) => { const r = el.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
const relEl = (target, el) => { const r = target.getBoundingClientRect(), c = el.getBoundingClientRect(); return [r.left + r.width / 2 - c.left, r.top - c.top]; };
function onResize(el, fn) {
  let w = el.clientWidth, t;
  new ResizeObserver(() => { if (el.clientWidth === w) return; w = el.clientWidth; clearTimeout(t); t = setTimeout(fn, 120); }).observe(el);
}

const data = await (await fetch("data/states.json")).json();
const U = data.units;
const ppm = (u, y) => u[y] / u.seats;
const byName = new Map(U.map((u) => [u.name, u]));

// ---------------------------------------------------------------- linked highlighting
// Hover/tap/focus on a state anywhere marks it (.lk) in the tile maps, bars, dumbbell and table;
// "Find your state" marks it persistently (.sel).
let hoverName = null, selName = null;
function paintLinks() {
  document.querySelectorAll("[data-name]").forEach((el) => {
    el.classList.toggle("lk", el.dataset.name === hoverName);
    el.classList.toggle("sel", el.dataset.name === selName);
  });
}
const link = (name) => { if (hoverName !== name) { hoverName = name; paintLinks(); } };

// ---------------------------------------------------------------- tile map (shared)
function tileColour(r, maxAbs) {
  if (r.kept) return C.steel;
  if (r.d === 0) return C.neutral;
  const t = Math.min(1, Math.abs(r.d) / maxAbs);
  return d3.interpolateLab(C.neutral, r.d > 0 ? C.gain : C.loss)(0.3 + 0.7 * t);
}
const textOn = (fill) => (d3.lab(fill).l < 58 ? "#fff" : "#1d1b26");
const glyph = (r) => (r.kept || r.d === 0 ? "" : r.d > 0 ? " ▲" : " ▼");

/** Tile map of rows ({u, now, next, d, kept}). Persistent: later calls tween to new values. */
function drawTiles(el, rows, { tip, label, max = 64, onPick } = {}) {
  const W = el.clientWidth, gap = 4;
  const cell = Math.floor(Math.min(max, W / COLS));
  const s = cell - gap;
  let svg = d3.select(el).select("svg");
  const fresh = svg.empty() || el._cell !== cell;
  if (fresh) { d3.select(el).html(""); svg = d3.select(el).append("svg"); el._cell = cell; el._prev = null; }
  svg.attr("width", cell * COLS).attr("height", cell * ROWS).attr("role", "img").attr("aria-label", label);
  const maxAbs = d3.max(rows.filter((r) => !r.kept), (r) => Math.abs(r.d)) || 1;
  const small = cell < 44;
  const c = s / 2;
  const g = svg.selectAll("g.tile-g").data(rows, (r) => r.u.name).join((enter) => {
    const g = enter.append("g").attr("class", "tile-g").attr("data-name", (r) => r.u.name)
      .attr("transform", (r) => `translate(${TILES[r.u.name][1] * cell},${TILES[r.u.name][2] * cell})`);
    const inner = g.append("g").attr("class", "in");
    inner.append("rect").attr("class", "bg").attr("width", s).attr("height", s).attr("rx", 7).attr("fill", (r) => tileColour(r, maxAbs));
    inner.append("rect").attr("class", "ring").attr("x", 1.5).attr("y", 1.5).attr("width", s - 3).attr("height", s - 3).attr("rx", 6);
    // One text element, two lines: its text content reads "UP 88", matching the spoken name.
    const t = inner.append("text").attr("class", "lbl");
    t.append("tspan").attr("class", "ab").attr("x", c).attr("y", c - (small ? 1 : 3)).style("font-size", small ? "10px" : null);
    t.append("tspan").text(" ");
    t.append("tspan").attr("class", "n").attr("x", c).attr("y", c + (small ? 10 : 13)).style("font-size", small ? "9.5px" : null);
    // Direction cue that doesn't rely on colour: a small ▲/▼ shape in the corner (a shape, not
    // text, so the visible text stays exactly the abbreviation and seat count).
    inner.append("path").attr("class", "gl").attr("transform", `translate(${s - (small ? 7 : 9)},${small ? 7 : 9})`);
    if (tip) {
      const html = (r) => `<b>${esc(r.u.name)}</b><div class="row"><span>Seats today</span><span>${r.now}</span></div>` +
        `<div class="row"><span>Under this scenario</span><span>${r.next} (${signed(r.d)})</span></div>` +
        (r.kept ? `<div class="dim">${keptWhy(r.u)}</div>` : "");
      g.attr("tabindex", 0).attr("role", "button")
        .on("pointerenter", (ev, r) => link(r.u.name))
        .on("pointermove", (ev, r) => { const [x, y] = rel(ev, el.parentElement); tip.show(html(r), x, y); })
        .on("pointerleave", () => { tip.hide(); link(null); })
        .on("focus", (ev, r) => { link(r.u.name); const [x, y] = relEl(ev.currentTarget, el.parentElement); tip.show(html(r), x, y); })
        .on("blur", () => { tip.hide(); link(null); })
        .on("click", (ev, r) => onPick?.(r.u.name))
        .on("keydown", (ev, r) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); onPick?.(r.u.name); } });
    }
    return g;
  });
  // The accessible name starts with the tile's visible text ("KL 15"), then explains it.
  if (tip) g.attr("aria-label", (r) => `${abbr(r.u.name)} ${r.next}: ${r.u.name}, ${r.now} seats today${r.kept ? ", kept by rule" : r.d ? `, ${r.d > 0 ? "up" : "down"} ${Math.abs(r.d)}` : ", no change"}`);
  g.classed("changed", (r) => !r.kept && r.d !== 0);
  tr(g.select("rect.bg"), "fill").attr("fill", (r) => tileColour(r, maxAbs));
  g.select("tspan.ab").text((r) => abbr(r.u.name));
  g.select("tspan.n").text((r) => r.next);
  tr(g.select("text.lbl"), "tf").attr("fill", (r) => textOn(tileColour(r, maxAbs)));
  // Small tiles (phones) have no room for the triangle; the dashed "changed" outline is their cue.
  const k = 4.2;
  g.select("path.gl").attr("d", (r) => (small ? null : glyph(r) === " ▲" ? `M0,${-k}L${k},${k * .8}L${-k},${k * .8}Z` : glyph(r) === " ▼" ? `M0,${k}L${k},${-k * .8}L${-k},${-k * .8}Z` : null))
    .attr("fill", (r) => textOn(tileColour(r, maxAbs)));

  // Tiles whose seats changed since the last render get a short staggered pulse.
  const prev = el._prev;
  if (prev && dur() > 0) {
    const base = `translate(${c},${c}) scale(1) translate(${-c},${-c})`, up = `translate(${c},${c}) scale(1.12) translate(${-c},${-c})`;
    let i = 0;
    g.filter((r) => prev.get(r.u.name) !== r.next).select("g.in").each(function () {
      d3.select(this).attr("transform", base).interrupt("pulse").transition("pulse").delay(i++ * 14).duration(140).ease(d3.easeCubicOut)
        .attr("transform", up).transition().duration(220).ease(d3.easeCubicInOut).attr("transform", base);
    });
  }
  el._prev = new Map(rows.map((r) => [r.u.name, r.next]));
  paintLinks();
}
let S; // scenario state, set below
const keptWhy = (u) => (S?.mode === "bill" && u.ut ? "UT: holds today's seats (assumption; the bill set only a 35-seat cap)"
  : u.ut ? "Keeps today's seats: UT seats are set by Parliament" : "Keeps today's seats: state of 60 lakh or fewer (Article 81)");

// ---------------------------------------------------------------- hero
const heroOpts = { mode: "same", base: "pop2011", keepSmall: true };
const heroMap = allocate(U, heroOpts);
const heroRows = U.map((u) => ({ u, now: u.seats, next: heroMap.get(u.name), kept: keptByRule(u, heroOpts) })).map((r) => ({ ...r, d: r.next - r.now }));
const gapToday = voteGap(U, "pop2026", (u) => u.seats);
{
  const { hi, lo } = gapToday;
  $("stat-hi").textContent = lakh(hi.ppm).replace(" lakh", "L");
  $("stat-hi-name").textContent = `per MP in ${short(hi.u.name)}`;
  $("stat-lo").textContent = lakh(lo.ppm).replace(" lakh", "L");
  $("stat-lo-name").textContent = `per MP in ${short(lo.u.name)}`;
  $("stat-gap-cap").textContent = `The most and fewest people per MP among states of over 60 lakh people. (L = lakh; 10 lakh = 1 million.)`;
  const m26 = allocate(U, { mode: "same", base: "pop2026", keepSmall: true });
  const g26 = voteGap(U, "pop2026", (u) => m26.get(u.name));
  const g11 = voteGap(U, "pop2011", (u) => u.seats);
  $("stat-vgap").textContent = times(gapToday.ratio);
  $("stat-vgap-cap").textContent = `With today's seats and projected 2026 population, an MP from ${short(hi.u.name)} represents ${times(gapToday.ratio)} as many people as one from ${short(lo.u.name)}. ` +
    `Re-sharing the 543 seats on that population would bring the gap down to ${times(g26.ratio)}. (On the Census 2011 count, the calculator's default, today's gap is ${times(g11.ratio)}.)`;
  const s = [...heroRows].sort((a, b) => b.d - a.d);
  const g = s[0], l = s.at(-1);
  $("stat-gain").textContent = signed(g.d);
  $("stat-gain-name").textContent = `${short(g.u.name)} (${g.now} → ${g.next})`;
  $("stat-loss").textContent = signed(l.d);
  $("stat-loss-name").textContent = `${short(l.u.name)} (${l.now} → ${l.next})`;
  $("stat-move-cap").textContent = `${d3.sum(heroRows, (r) => Math.max(0, r.d))} of the 543 seats would change states. The calculator shows every state and the other scenarios.`;
}
const heroEl = $("hero-tiles");
const drawHero = () => drawTiles(heroEl, heroRows, { label: "Tile map: seats per state if today's 543 were shared on the 2011 census. The calculator below gives every figure.", max: 72 });
instantly(drawHero);
onResize(heroEl, () => { heroEl._cell = null; instantly(drawHero); });

// ---------------------------------------------------------------- 1. people per MP (dumbbell)
const weight = (() => {
  const el = $("weight-chart");
  const tip = tooltip($("weight-tip"), el.parentElement);
  const avg = data.india.pop2026 / 543;
  const hl = new Set([gapToday.hi.u.name, gapToday.lo.u.name]);
  let sort = "ppm";
  const growth = (u) => u.pop2026 / u.pop1971;
  const legend = () => { $("weight-legend").innerHTML = YEARS.map(([k, l]) => `<span class="key"><span class="${k === "pop1971" ? "ring" : "dot"}" style="${k === "pop1971" ? "" : `background:${C.years[k]}`}"></span>${l}</span>`).join(""); };
  legend();
  segmented($("wsort"), (v) => { sort = v; order(); track(`wsort-${v}`); });

  const k = byName.get("Kerala"), tn = byName.get("Tamil Nadu");
  const top3 = [...U].filter((u) => !u.ut && u.pop2026 > 6e6).sort((a, b) => ppm(b, "pop2026") - ppm(a, "pop2026")).slice(0, 3);
  $("weight-lede").innerHTML =
    `On the 1971 census most states had close to the national average of ${lakh(data.india.pop1971 / 543)} people per MP. ` +
    `By 2026 the average is projected at <b>${lakh(avg)}</b>, but it ranges from ${top3.map((u) => `${short(u.name)} (${lakh(ppm(u, "pop2026"))})`).join(", ")} ` +
    `down to Kerala (${lakh(ppm(k, "pop2026"))}) and Tamil Nadu (${lakh(ppm(tn, "pop2026"))}), whose populations grew more slowly.`;

  const rh = 24, M = { t: 28, r: 52, b: 8 };
  let g;
  function draw() {
    const W = el.clientWidth;
    M.l = W < 560 ? 128 : 210;
    const H = M.t + U.length * rh + M.b;
    const x = d3.scaleLinear().domain([0, d3.max(U, (u) => ppm(u, "pop2026")) * 1.02]).range([M.l, W - M.r]).nice();
    const svg = d3.select(el).html("").append("svg").attr("width", W).attr("height", H).attr("role", "img")
      .attr("aria-label", "People per Lok Sabha seat in each state in 1971, 2011 and 2026. The table under the calculator gives the figures.");
    const ticks = x.ticks(W < 560 ? 4 : 7);
    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${M.t - 6})`)
      .call(d3.axisTop(x).tickValues(ticks).tickFormat((v) => (v ? `${v / 1e5}L` : "0")).tickSize(0)).call((s) => s.select(".domain").remove());
    svg.append("g").attr("class", "grid").selectAll("line").data(ticks).join("line").attr("x1", x).attr("x2", x).attr("y1", M.t).attr("y2", H - M.b);
    svg.append("line").attr("x1", x(avg)).attr("x2", x(avg)).attr("y1", M.t - 2).attr("y2", H - M.b).attr("stroke", C.ink).attr("stroke-dasharray", "3 3").attr("opacity", .5);
    g = svg.append("g").selectAll("g").data(U, (u) => u.name).join("g").attr("class", (u) => `row${hl.has(u.name) ? " hl" : ""}`).attr("data-name", (u) => u.name);
    g.append("rect").attr("class", "hit").attr("x", 0).attr("width", W).attr("height", rh).attr("rx", 4);
    g.append("text").attr("class", "row-label").attr("x", M.l - 10).attr("y", rh / 2).attr("dy", ".35em").attr("text-anchor", "end").text((u) => short(u.name));
    g.append("line").attr("x1", (u) => x(Math.min(ppm(u, "pop1971"), ppm(u, "pop2026")))).attr("x2", (u) => x(Math.max(ppm(u, "pop1971"), ppm(u, "pop2026"))))
      .attr("y1", rh / 2).attr("y2", rh / 2).attr("stroke", C.rule).attr("stroke-width", 2);
    // 1971 as a hollow ring, 2011 and 2026 filled: the legend doesn't rely on colour alone.
    g.append("circle").attr("cx", (u) => x(ppm(u, "pop1971"))).attr("cy", rh / 2).attr("r", 4.5).attr("fill", C.paper).attr("stroke", C.years.pop1971).attr("stroke-width", 2);
    for (const key of ["pop2011", "pop2026"])
      g.append("circle").attr("cx", (u) => x(ppm(u, key))).attr("cy", rh / 2).attr("r", 5).attr("fill", C.years[key]).attr("stroke", C.card).attr("stroke-width", 1.5);
    g.append("text").attr("class", "end").attr("x", (u) => x(Math.max(ppm(u, "pop2026"), ppm(u, "pop1971"), ppm(u, "pop2011"))) + 9).attr("y", rh / 2).attr("dy", ".35em")
      .text((u) => `${(ppm(u, "pop2026") / 1e5).toFixed(1)}L`);
    g.on("pointerenter", (ev, u) => link(u.name))
      .on("pointermove", (ev, u) => {
        const [px, py] = rel(ev, el.parentElement);
        tip.show(`<b>${esc(u.name)}</b><div class="dim">${u.seats} seat${u.seats > 1 ? "s" : ""} today</div>` +
          YEARS.map(([key, l]) => `<div class="row"><span><i style="background:${C.years[key]}"></i>${l}</span><span>${lakh(ppm(u, key))}</span></div>`).join("") +
          `<div class="row"><span>Population growth 1971–2026</span><span>${growth(u).toFixed(1)}×</span></div>` +
          `<div class="dim">India average 2026: ${lakh(avg)}</div>`, px, py);
      }).on("pointerleave", () => { tip.hide(); link(null); });
    order(true);
    legend();
    paintLinks();
  }
  function order(instant) {
    const sorted = [...U].sort(sort === "ppm" ? (a, b) => ppm(b, "pop2026") - ppm(a, "pop2026") : (a, b) => growth(b) - growth(a));
    const idx = new Map(sorted.map((u, i) => [u.name, i]));
    const pos = (u) => `translate(0,${M.t + idx.get(u.name) * rh})`;
    if (instant) g.attr("transform", pos);
    else tr(g, "sort", 450, 0).delay((u) => (dur() ? idx.get(u.name) * 6 : 0)).attr("transform", pos);
  }
  draw();
  onResize(el, draw);
  return { draw };
})();

// ---------------------------------------------------------------- 2. calculator
const DEFAULT = { mode: "same", total: 815, uplift: 0.5, base: "pop2011", keepSmall: true, noLoss: false };
S = { ...DEFAULT };
const MODE_HELP = {
  same: "Today's 543 seats, re-shared among all states and UTs by population.",
  bill: `The 2026 bill's design: ${BILL_STATE_SEATS} seats shared among the 28 states by population. The bill allowed up to ${BILL_UT_CAP} seats for UTs but did not fix them; here the UTs keep today's 19 (an assumption), counted separately.`,
  expand: "Illustrative: all states and UTs share this total by population.",
  uniform: "Every state and UT gets the same percentage rise, rounded half up, so a 1-seat UT becomes 2 at +50%. Shares barely move.",
};
const MODE_SHORT = { same: "Keep 543", bill: "Bill's design", expand: "Illustrative", uniform: "Same rise" };

// URL hash: #calc=same-2011-keep[&state=KL]; modes: bill-2026-keep, expand-815-2011-keep-noloss, uniform-50-2011
function encode() {
  const p = [S.mode];
  if (S.mode === "expand") p.push(S.total);
  if (S.mode === "uniform") p.push(Math.round(S.uplift * 100));
  p.push(S.base.slice(3));
  if (S.mode !== "uniform") p.push(S.keepSmall ? "keep" : "all");
  if (S.mode === "expand" && S.noLoss) p.push("noloss");
  return p.join("-");
}
const hashString = () => `#calc=${encode()}${selName ? `&state=${abbr(selName)}` : ""}`;
function decode(hash) {
  const params = new Map(hash.replace(/^#/, "").split("&").map((kv) => kv.split("=")));
  const out = {};
  const st = params.get("state");
  if (st) out.state = U.find((u) => abbr(u.name) === st.toUpperCase())?.name ?? null;
  const calc = params.get("calc");
  if (calc && /^[a-z0-9-]+$/.test(calc)) {
    const [mode, ...rest] = calc.split("-");
    if (MODE_HELP[mode]) {
      const s = { ...DEFAULT, mode };
      const nums = rest.filter((x) => /^\d+$/.test(x));
      if (mode === "expand" && nums[0]) s.total = Math.min(1000, Math.max(543, +nums[0]));
      if (mode === "uniform" && nums[0]) s.uplift = Math.min(100, Math.max(0, +nums[0])) / 100;
      if (rest.includes("2026")) s.base = "pop2026";
      if (rest.includes("all")) s.keepSmall = false;
      s.noLoss = rest.includes("noloss");
      out.s = s;
    }
  }
  return out.s || out.state ? out : null;
}
function syncControls() {
  setPressed($("mode"), S.mode);
  setPressed($("base"), S.base);
  $("total").value = S.total;
  $("uplift").value = Math.round(S.uplift * 100);
  $("keep-small").checked = S.keepSmall;
  $("no-loss").checked = S.noLoss;
}

let interacted = false;
const changed = (name) => { interacted = true; if (name) track(name); update(); };
segmented($("mode"), (v) => { S.mode = v; changed(`mode-${v}`); });
segmented($("base"), (v) => { S.base = v; changed(`base-${v}`); });
// The total slider updates live while dragging (once per frame) and snaps softly to 543/815/850.
const SNAPS = [543, 815, 850];
// Reads the slider at frame time, so a snap applied in between always wins.
const liveTotal = rafThrottle(() => { const v = +$("total").value; if (v !== S.total) { S.total = v; changed(); } });
$("total").addEventListener("input", (e) => { $("total-out").textContent = e.target.value; liveTotal(); });
$("total").addEventListener("change", (e) => {
  const v = +e.target.value, near = SNAPS.find((t) => Math.abs(t - v) <= 5);
  if (near && near !== v) { e.target.value = near; S.total = near; changed("snap"); }
});
$("ticks").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  S.total = +b.dataset.t; $("total").value = S.total; changed("tick");
});
const liveUplift = rafThrottle(() => { S.uplift = +$("uplift").value / 100; changed(); });
$("uplift").addEventListener("input", () => liveUplift());
$("keep-small").addEventListener("change", (e) => { S.keepSmall = e.target.checked; changed("keep-small"); });
$("no-loss").addEventListener("change", (e) => { S.noLoss = e.target.checked; changed("no-loss"); });
$("copy-link").addEventListener("click", async () => {
  const url = `${location.origin}${location.pathname}${hashString()}`;
  history.replaceState(null, "", hashString());
  try { await navigator.clipboard.writeText(url); $("share-msg").textContent = "Link copied"; }
  catch { $("share-msg").textContent = url; }
  track("copy-link");
});
let pinned = null;
$("pin").addEventListener("click", () => {
  if (pinned) pinned = null;
  else { pinned = { label: describe(), seats: new Map(result.map((r) => [r.u.name, r.next])) }; $("table-view").open = true; }
  $("pin").setAttribute("aria-pressed", String(Boolean(pinned)));
  $("pin").textContent = pinned ? "Unpin" : "Pin to compare";
  $("share-msg").textContent = pinned ? "Pinned. Change the settings: the dashed outlines and the table's Δ column show the difference." : "";
  track(pinned ? "pin" : "unpin");
  drawChange(); table();
});
addEventListener("hashchange", () => {
  const h = decode(location.hash);
  if (!h) return;
  if (h.s) { Object.assign(S, h.s); syncControls(); }
  if ("state" in h) selectState(h.state, false);
  update();
});

const describe = () => S.mode === "same" ? `543 seats, ${BASE_LABEL[S.base]}${S.keepSmall ? "" : ", no exemptions"}`
  : S.mode === "bill" ? `Bill's design (${BILL_STATE_SEATS} + UTs), ${BASE_LABEL[S.base]}`
  : S.mode === "expand" ? `${S.total} seats, ${BASE_LABEL[S.base]}${S.noLoss ? ", no state loses" : ""}`
  : `Same ${Math.round(S.uplift * 100)}% rise everywhere`;

let result = [];
let keptOpen = false;
const memo = new Map();
const changeEl = $("change-chart"), regionEl = $("region-chart"), calcTiles = $("calc-tiles");
const ctip = tooltip($("change-tip"), changeEl.parentElement);
const rtip = tooltip($("region-tip"), regionEl.parentElement);
const ttip = tooltip($("tiles-tip"), calcTiles.parentElement);
const uni = () => S.mode === "uniform";
const delhi = byName.get("NCT of Delhi");

function update() {
  $("total-ctl").hidden = S.mode !== "expand";
  $("uplift-ctl").hidden = S.mode !== "uniform";
  $("noloss-wrap").hidden = S.mode !== "expand";
  $("total-out").textContent = S.total;
  $("uplift-out").textContent = `${Math.round(S.uplift * 100)}%`;
  $("mode-help").textContent = MODE_HELP[S.mode];
  $("keep-small").disabled = uni();
  $("keep-small-wrap").title = uni() ? "Not used in a uniform rise: no population rule applies, so every unit rises by the same share." : "";
  $("keep-small-why").hidden = !uni();

  const opts = { ...S, noLoss: S.mode === "expand" && S.noLoss };
  const m = allocate(U, opts);
  result = U.map((u) => ({ u, now: u.seats, next: m.get(u.name), kept: keptByRule(u, opts) })).map((r) => ({ ...r, d: r.next - r.now }));
  if (interacted) history.replaceState(null, "", hashString());
  if (pinned) $("share-msg").textContent = `Pinned: ${pinned.label}`;
  cards(); drawTileMap(); drawChange(); table(); drawRegions(); mine(); sumbar();
}

function cards() {
  const total = d3.sum(result, (r) => r.next);
  const g0 = voteGap(U, S.base, (u) => u.seats), g1 = voteGap(U, S.base, (u) => result.find((r) => r.u === u).next);
  const pp = (r) => (r.next / total - r.now / 543) * 100;
  const shareUp = [...result].sort((a, b) => pp(b) - pp(a));
  const winner = shareUp[0], loser = shareUp.at(-1);
  const utSeats = d3.sum(result.filter((r) => r.u.ut), (r) => r.next);
  const card = (label, big, cap) => `<div class="tile"><p class="t-label">${label}</p><p class="t-big">${big}</p><p class="t-cap">${cap}</p></div>`;
  $("tiles").innerHTML =
    card(`Vote value gap, ${BASE_LABEL[S.base]}`, `${tw("g0", g0.ratio, "x1")} → ${tw("g1", g1.ratio, "x1")}`,
      `Most ÷ fewest people per MP among states of over 60 lakh: today's seats, then this scenario. Today: ${short(g0.hi.u.name)} vs ${short(g0.lo.u.name)}; here: ${short(g1.hi.u.name)} vs ${short(g1.lo.u.name)}.`) +
    card("Lok Sabha seats", tw("tot", total), S.mode === "bill" ? `${total - utSeats} from states + ${utSeats} from UTs (held at today's seats)`
      : total === 543 ? "Same as today" : `${signed(total - 543)} on today's 543${uni() && total !== Math.round(543 * (1 + S.uplift)) ? `; rounding each unit up adds ${total - Math.round(543 * (1 + S.uplift))}` : ""}`) +
    card("Lok Sabha : Rajya Sabha", `${tw("ratio", total / data.rajya_sabha, "r1")} : 1`, `Today 2.2 : 1 (Rajya Sabha: ${data.rajya_sabha} members). Matters in joint sittings.`) +
    card("Seats for women", tw("wom", womenTotal(total)), `One-third of ${int(total)}, once the 106th Amendment takes effect`) +
    (uni()
      ? card("Shares barely move", `±${tw("shu", d3.max(result, (r) => Math.abs(pp(r))), "r1")} pts`,
        "The largest change in any state's or UT's share of all seats: a uniform rise keeps today's proportions, apart from rounding.")
      : card("Biggest change in share", `${tw("sh", pp(winner), "p1")} pts`,
        `${short(winner.u.name)} (${winner.now} → ${winner.next}). Biggest fall: ${short(loser.u.name)}, ${pp(loser) >= 0 ? "+" : "−"}${Math.abs(pp(loser)).toFixed(1)} pts (${loser.now} → ${loser.next}).`));
  countUp($("tiles"), memo);

  $("announce").textContent = `${describe()}: ${int(total)} seats. Vote value gap ${times(g0.ratio)} today, ${times(g1.ratio)} under this scenario. ` +
    (selName ? `${selName}: ${byName.get(selName).seats} seats today, ${result.find((r) => r.u.name === selName).next} here.` :
      `Biggest share gain ${short(winner.u.name)}, ${winner.next} seats; biggest fall ${short(loser.u.name)}, ${loser.next} seats.`);

  const kept = result.filter((r) => r.kept);
  const how = S.mode === "same" ? `The 543 seats shared by ${BASE_LABEL[S.base]} population`
    : S.mode === "bill" ? `${BILL_STATE_SEATS} seats shared among the states by ${BASE_LABEL[S.base]} population. UTs are held at today's ${utSeats} seats, an assumption: the bill set only a ${BILL_UT_CAP}-seat cap. So Delhi stays at ${delhi.seats}, although its share of India's population would give it about ${Math.round((delhi[S.base] / data.india[S.base]) * BILL_STATE_SEATS)} of ${BILL_STATE_SEATS} seats`
    : S.mode === "expand" ? `Illustrative: ${S.total} seats shared among all states and UTs by ${BASE_LABEL[S.base]} population${S.noLoss ? ", with no state going below today's seats" : ""}`
    : `Every state and UT's seats raised by ${Math.round(S.uplift * 100)}% and rounded half up, so 1-seat units ${Math.floor(1 + S.uplift + 0.5) > 1 ? `become ${Math.floor(1 + S.uplift + 0.5)}` : "stay at 1"} and the total is ${total}`;
  $("change-note").textContent = `${how}. ${kept.length ? `${kept.length} small states and UTs keep today's seats (grey; the summary row opens to list them).` : "No unit is exempt."} ` +
    `Bars show the change from today's seats; the number is the new total.${pinned ? " Dashed outlines show the pinned scenario." : ""}${S.mode !== "same" ? " When the House grows, almost every state gains seats: the share chart below shows who gains relative to the rest." : ""}`;
}

function drawTileMap() {
  drawTiles(calcTiles, result, { tip: ttip, label: `Tile map of seats per state and UT under this scenario: ${describe()}. The table below gives every figure.`, onPick: (n) => selectState(n === selName ? null : n) });
}

// Bars: one row per formula unit, a summary row for units kept by rule (expands on tap), and
// dashed "ghost" outlines for the pinned scenario. Rows are keyed, so they slide when re-sorted.
function drawChange() {
  const el = changeEl, W = el.clientWidth, narrow = W < 560;
  const formula = result.filter((r) => !r.kept).sort((a, b) => b.d - a.d || b.u.pop2011 - a.u.pop2011);
  const kept = result.filter((r) => r.kept).sort((a, b) => b.u.pop2011 - a.u.pop2011);
  const rows = [...formula];
  if (kept.length) rows.push({ summary: true, key: "__summary" }, ...(keptOpen ? kept : []));
  const M = { t: 24, r: 44, b: 8, l: narrow ? 128 : 200 }, rh = 24;
  const H = M.t + rows.length * rh + M.b;
  const pin = pinned ? (r) => pinned.seats.get(r.u.name) - r.now : null;
  const ds = result.map((r) => r.d).concat(pin ? result.map(pin) : []), ext = d3.max(ds, Math.abs) || 1;
  const x = d3.scaleLinear().domain([Math.min(-ext * .1, d3.min(ds)), Math.max(ext * .1, d3.max(ds))]).range([M.l, W - M.r]).nice();

  let svg = d3.select(el).select("svg");
  if (svg.empty() || el._w !== W) {
    d3.select(el).html("");
    svg = d3.select(el).append("svg").attr("role", "img").attr("aria-label", "Change in Lok Sabha seats per state under the chosen scenario. The table below gives every figure.");
    svg.append("g").attr("class", "axis");
    svg.append("g").attr("class", "grid");
    svg.append("line").attr("class", "zero").attr("stroke", C.ink).attr("stroke-width", 1);
    svg.append("g").attr("class", "rows");
    el._w = W;
  }
  svg.attr("width", W);
  tr(svg, "h").attr("height", H);
  const tickN = narrow ? 4 : 8;
  tr(svg.select(".axis").attr("transform", `translate(0,${M.t - 6})`), "ax").call(d3.axisTop(x).ticks(tickN).tickFormat((v) => signed(v)).tickSize(0)).call((s) => s.select(".domain").remove());
  svg.select(".grid").selectAll("line").data(x.ticks(tickN), (v) => v).join(
    (e) => e.append("line").attr("x1", x).attr("x2", x).attr("y1", M.t).attr("y2", H - M.b).attr("opacity", 0),
  ).call((s) => tr(s, "gr").attr("x1", x).attr("x2", x).attr("y2", H - M.b).attr("opacity", 1));
  tr(svg.select(".zero"), "z").attr("x1", x(0)).attr("x2", x(0)).attr("y1", M.t - 2).attr("y2", H - M.b);

  const key = (r) => (r.summary ? r.key : r.u.name);
  const idx = new Map(rows.map((r, i) => [key(r), i]));
  const pos = (r) => `translate(0,${M.t + idx.get(key(r)) * rh})`;
  const g = svg.select(".rows").selectAll("g.r").data(rows, key).join(
    (enter) => {
      const g = enter.append("g").attr("class", (r) => `r ${r.summary ? "summary" : "row"}`).attr("transform", pos).attr("opacity", 0);
      g.attr("data-name", (r) => (r.summary ? null : r.u.name));
      g.append("rect").attr("class", "hit").attr("x", 0).attr("height", rh).attr("rx", 4);
      g.append("rect").attr("class", "ghost").attr("y", 2).attr("height", rh - 4).attr("rx", 3).attr("x", x(0)).attr("width", 0).attr("opacity", 0);
      g.append("rect").attr("class", "bar").attr("y", 5).attr("height", rh - 10).attr("rx", 3).attr("x", x(0)).attr("width", 0);
      g.append("circle").attr("class", "dot").attr("cx", x(0)).attr("cy", rh / 2).attr("r", 3.5).attr("opacity", 0);
      g.append("text").attr("class", "row-label").attr("x", M.l - 10).attr("y", rh / 2).attr("dy", ".35em").attr("text-anchor", "end");
      g.append("text").attr("class", "val").attr("y", rh / 2).attr("dy", ".35em").attr("x", x(0) + 6);
      g.filter((r) => !r.summary)
        .on("pointerenter", (ev, r) => link(r.u.name))
        .on("pointermove", (ev, r) => {
          const [px, py] = rel(ev, el.parentElement);
          ctip.show(`<b>${esc(r.u.name)}</b><div class="row"><span>Seats today</span><span>${r.now}</span></div>` +
            `<div class="row"><span>Under this scenario</span><span>${r.next} (${signed(r.d)})</span></div>` +
            (pinned ? `<div class="row"><span>Pinned scenario</span><span>${pinned.seats.get(r.u.name)}</span></div>` : "") +
            `<div class="row"><span>People per MP</span><span>${lakh(r.u[S.base] / r.next)}</span></div>` +
            (r.kept ? `<div class="dim">${keptWhy(r.u)}</div>` : ""), px, py);
        }).on("pointerleave", () => { ctip.hide(); link(null); })
        .on("click", (ev, r) => selectState(r.u.name === selName ? null : r.u.name));
      const sum = g.filter((r) => r.summary).attr("tabindex", 0).attr("role", "button");
      // One text element (label + value) so its text content matches the spoken name; the
      // ▸/▾ chevron is a shape.
      const st = sum.append("text").attr("class", "sumtext").attr("y", rh / 2).attr("dy", ".35em");
      st.append("tspan").attr("class", "row-label").attr("text-anchor", "end");
      st.append("tspan").text(" ");
      st.append("tspan").attr("class", "val").attr("text-anchor", "start");
      sum.append("path").attr("class", "chev").attr("fill", "currentColor");
      const toggle = () => { keptOpen = !keptOpen; drawChange(); el.querySelector(".summary")?.focus(); };
      sum.on("click", toggle).on("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); toggle(); } });
      return g;
    },
    // A row coming back mid-exit cancels its exit; an exiting row drops its move transition,
    // or transition.remove() would wait on it and leave the row behind.
    (update) => update.interrupt("x"),
    (exit) => tr(exit.interrupt("pos"), "x", 200).attr("opacity", 0).remove(),
  );
  g.select(".hit").attr("width", W);
  tr(g, "pos", 380).attr("transform", pos).attr("opacity", 1);

  const rowsG = g.filter((r) => !r.summary);
  rowsG.select(".row-label").text((r) => short(r.u.name));
  tr(rowsG.select(".bar"), "b").attr("x", (r) => Math.min(x(0), x(r.d))).attr("width", (r) => Math.abs(x(r.d) - x(0)))
    .attr("fill", (r) => (r.kept ? C.steel : r.d > 0 ? C.gain : C.loss));
  tr(rowsG.select(".dot"), "d").attr("cx", x(0)).attr("opacity", (r) => (r.d === 0 ? 1 : 0)).attr("fill", (r) => (r.kept ? C.steel : C.ink));
  tr(rowsG.select(".ghost"), "gh").attr("x", (r) => (pin ? Math.min(x(0), x(pin(r))) : x(0))).attr("width", (r) => (pin ? Math.max(0, Math.abs(x(pin(r)) - x(0))) : 0))
    .attr("opacity", (r) => (pin && pin(r) !== 0 ? 1 : 0));
  rowsG.select(".val").text((r) => `${r.next}`);
  tr(rowsG.select(".val"), "v").attr("x", (r) => Math.max(x(Math.max(0, r.d)), pin ? x(Math.max(0, pin(r))) : 0) + 6);

  const sum = g.filter((r) => r.summary);
  const keptSeats = d3.sum(kept, (r) => r.next), keptChange = d3.sum(kept, (r) => r.d);
  const sumLabel = `${kept.length} ${narrow ? "kept by rule" : "small states & UTs"}`;
  const sumVal = keptChange === 0 ? `unchanged, ${keptSeats} seats` : `${signed(keptChange)}, ${keptSeats} seats`;
  sum.attr("aria-expanded", String(keptOpen)).attr("aria-label", `${sumLabel} ${sumVal}. ${keptOpen ? "Hide" : "Show"} them.`);
  sum.selectAll(":scope > .row-label, :scope > .val").text("");
  sum.select(".sumtext .row-label").attr("x", M.l - 10).text(sumLabel);
  sum.select(".sumtext .val").attr("x", x(0) + 8).text(sumVal);
  const labelW = sum.select(".sumtext .row-label").node()?.getComputedTextLength() ?? sumLabel.length * 7;
  const cx = M.l - 10 - labelW - 10, cy = rh / 2;
  sum.select(".chev").attr("d", keptOpen ? `M${cx - 4},${cy - 2}L${cx + 4},${cy - 2}L${cx},${cy + 3}Z` : `M${cx - 2},${cy - 4}L${cx + 3},${cy}L${cx - 2},${cy + 4}Z`)
    .style("color", "var(--ink)");
  sum.select(".bar").attr("width", 0);
  tr(sum.select(".dot"), "d").attr("cx", x(0)).attr("opacity", 1).attr("fill", C.steel);
  $("ghost-key").hidden = !pinned;
  paintLinks();
}

function table() {
  const rows = [...result].sort((a, b) => b.u.pop2011 - a.u.pop2011);
  const T = (k) => d3.sum(rows, (r) => r[k]);
  const total = T("next");
  const pin = pinned ? (r) => pinned.seats.get(r.u.name) : null;
  const pinCols = pin ? `<th class="pin">Pinned</th><th class="pin">Δ vs pinned</th>` : "";
  const pinCells = (r) => {
    if (!pin) return "";
    const dd = r.next - pin(r);
    return `<td class="pin">${pin(r)}</td><td class="pin ${dd > 0 ? "up" : dd < 0 ? "down" : ""}">${signed(dd)}</td>`;
  };
  const pinTotal = pin ? d3.sum(rows, pin) : 0;
  $("calc-table").innerHTML = `<table><thead><tr><th>State / UT</th><th>Pop. 1971</th><th>Pop. 2011</th><th>Pop. 2026 (proj.)</th><th>Seats today</th><th>Scenario</th><th>Change</th>${pinCols}<th>Women's seats*</th><th>People per MP</th></tr></thead><tbody>` +
    rows.map((r) => `<tr data-name="${esc(r.u.name)}"><td>${esc(r.u.name)}${r.kept ? " †" : ""}</td><td>${int(r.u.pop1971)}</td><td>${int(r.u.pop2011)}</td><td>${int(r.u.pop2026)}${r.u.name.startsWith("Dadra") ? " ‡" : ""}</td><td>${r.now}</td><td>${r.next}</td>` +
      `<td class="${r.d > 0 ? "up" : r.d < 0 ? "down" : ""}">${signed(r.d)}</td>${pinCells(r)}<td>${womenSeats(r.next)}</td><td>${int(r.u[S.base] / r.next)}</td></tr>`).join("") +
    `</tbody><tfoot><tr><td>India</td><td>${int(data.india.pop1971)}</td><td>${int(data.india.pop2011)}</td><td>${int(data.india.pop2026)}</td><td>${T("now")}</td><td>${total}</td><td>${signed(T("d"))}</td>` +
    (pin ? `<td class="pin">${pinTotal}</td><td class="pin">${signed(total - pinTotal)}</td>` : "") +
    `<td>${womenTotal(total)}</td><td>${int(data.india[S.base] / total)}</td></tr></tfoot></table>` +
    `<p class="note">${pin ? `Pinned scenario: ${esc(pinned.label)}. ` : ""}* Women's seats per state: about one-third of each state's seats, rounded (Article 330A says "as nearly as may be"), so the states' figures need not add up to the national one-third shown in the total row. ` +
    `† Keeps today's seats by rule. ‡ As published in the projection report (Table 21): 15.4 lakh in 2026 against 5.9 lakh in 2011, far faster growth than any other unit; it doesn't change any result here, since these UTs keep their seats. People per MP uses ${BASE_LABEL[S.base]} population. State 2026 figures are rounded to thousands in the source.</p>`;
  paintLinks();
}
$("calc-table").addEventListener("pointerover", (e) => { const tr_ = e.target.closest("tr[data-name]"); link(tr_ ? tr_.dataset.name : null); });
$("calc-table").addEventListener("pointerleave", () => link(null));

function drawRegions() {
  const el = regionEl, W = el.clientWidth, narrow = W < 560;
  const total = d3.sum(result, (r) => r.next);
  const reg = REGIONS.map((name) => {
    const rs = result.filter((r) => r.u.region === name);
    return { name, now: d3.sum(rs, (r) => r.now), next: d3.sum(rs, (r) => r.next), members: rs.map((r) => short(r.u.name)),
      pop: d3.sum(rs, (r) => r.u.pop2011) / data.india.pop2011 };
  }).map((r) => ({ ...r, a: r.now / 543 * 100, b: r.next / total * 100 }));
  const south = reg.find((r) => r.name === "South"), north = reg.find((r) => r.name === "North");
  $("regions-lede").innerHTML = `Under the scenario chosen above (${esc(describe())}), the South (${south.members.join(", ")}) would go from <b>${south.a.toFixed(1)}%</b> of Lok Sabha seats to <b>${south.b.toFixed(1)}%</b>, ` +
    `and the North from <b>${north.a.toFixed(1)}%</b> to <b>${north.b.toFixed(1)}%</b>. Change the scenario and these move with it.`;
  $("region-note").textContent = "Regions here: North (Punjab, Haryana, Himachal, Uttarakhand, Uttar Pradesh, Rajasthan, Delhi, Chandigarh, J&K and Ladakh); Central (Madhya Pradesh, Chhattisgarh); East (Bihar, Jharkhand, Odisha, West Bengal, Andaman & Nicobar); Northeast (the eight states); West (Gujarat, Maharashtra, Goa, DNH and Daman & Diu); South (Andhra Pradesh, Telangana, Karnataka, Kerala, Tamil Nadu, Puducherry, Lakshadweep).";

  const M = { t: 8, r: 60, b: 8, l: narrow ? 92 : 120 }, gh = 48;
  const H = M.t + reg.length * gh + M.b;
  const x = d3.scaleLinear().domain([0, 32]).range([M.l, W - M.r]); // fixed scale so bars move, not the axis
  let svg = d3.select(el).select("svg");
  if (svg.empty() || el._w !== W) {
    d3.select(el).html("");
    svg = d3.select(el).append("svg").attr("width", W).attr("height", H).attr("role", "img").attr("aria-label", "Each region's share of Lok Sabha seats today and under the chosen scenario.");
    el._w = W;
  }
  const g = svg.selectAll("g.row").data(reg, (r) => r.name).join((enter) => {
    const g = enter.append("g").attr("class", "row").attr("transform", (_, i) => `translate(0,${M.t + i * gh})`);
    g.append("rect").attr("class", "hit").attr("width", W).attr("height", gh - 4).attr("rx", 4);
    g.append("text").attr("class", "row-label").attr("x", M.l - 10).attr("y", (gh - 4) / 2).attr("dy", ".35em").attr("text-anchor", "end").text((r) => r.name);
    for (const [k, y] of [["a", 5], ["b", 23]]) {
      g.append("rect").attr("class", `bar-${k}`).attr("x", M.l).attr("y", y).attr("height", 15).attr("rx", 3).attr("width", 0);
      g.append("text").attr("class", `val val-${k}`).attr("y", y + 7.5).attr("dy", ".35em").attr("x", M.l + 6);
    }
    g.on("pointermove", (ev, r) => {
      const [px, py] = rel(ev, el.parentElement);
      rtip.show(`<b>${r.name}</b><div class="row"><span>Seats today</span><span>${r.now} (${r.a.toFixed(1)}%)</span></div>` +
        `<div class="row"><span>Scenario</span><span>${r.next} (${r.b.toFixed(1)}%)</span></div>` +
        `<div class="row"><span>Share of 2011 population</span><span>${(r.pop * 100).toFixed(1)}%</span></div><div class="dim">${esc(r.members.join(", "))}</div>`, px, py);
    }).on("pointerleave", () => rtip.hide());
    return g;
  });
  for (const [k, col] of [["a", C.today], ["b", C.accent]]) {
    tr(g.select(`.bar-${k}`), `b${k}`).attr("width", (r) => Math.max(1, x(r[k]) - M.l)).attr("fill", col);
    g.select(`.val-${k}`).text((r) => `${r[k].toFixed(1)}%`);
    tr(g.select(`.val-${k}`), `v${k}`).attr("x", (r) => x(r[k]) + 6);
  }
}

// ---------------------------------------------------------------- find your state
const findList = [...U].sort((a, b) => a.name.localeCompare(b.name));
const finder = combobox($("find"), $("find-list"), findList, {
  label: (u) => u.name,
  match: (u, q) => u.name.toLowerCase().includes(q) || abbr(u.name).toLowerCase() === q,
  onSelect: (u) => selectState(u ? u.name : null),
});
function selectState(name, push = true) {
  selName = name || null;
  finder.set(selName ? byName.get(selName) : null);
  if (push) { interacted = true; history.replaceState(null, "", hashString()); track(selName ? "find" : "find-clear"); }
  mine(); paintLinks();
  if (result.length) cards();
}
function mine() {
  const box = $("mine");
  if (!selName || !result.length) { box.hidden = true; return; }
  const r = result.find((x) => x.u.name === selName);
  const total = d3.sum(result, (x) => x.next);
  const k = abbr(selName);
  const pp = (r.next / total - r.now / 543) * 100;
  box.hidden = false;
  box.innerHTML = `<h3>${esc(selName)} <button type="button" id="mine-clear">Clear</button></h3>` +
    `<dl><dt>Seats</dt><dd>${r.now} → ${tw(`m-${k}-s`, r.next)} (${signed(r.d)})</dd>` +
    `<dt>People per MP</dt><dd>${lakh(r.u[S.base] / r.now).replace(" lakh", "L")} → ${tw(`m-${k}-p`, r.u[S.base] / r.next, "lakh")}L</dd>` +
    `<dt>Share of seats</dt><dd>${(r.now / 543 * 100).toFixed(1)}% → ${tw(`m-${k}-sh`, r.next / total * 100, "r1")}% (${pp >= 0 ? "+" : "−"}${Math.abs(pp).toFixed(1)} pts)</dd>` +
    `<dt>Women's seats</dt><dd>about ${womenSeats(r.next)}</dd></dl>` +
    (r.kept ? `<p class="note">${keptWhy(r.u)}.</p>` : "");
  countUp(box, memo);
  $("mine-clear").addEventListener("click", () => selectState(null));
}

// ---------------------------------------------------------------- phone summary bar + sheet
const bar = $("sumbar");
function sumbar() {
  const total = d3.sum(result, (r) => r.next);
  const focus = selName ? result.find((r) => r.u.name === selName)
    : [...result].sort((a, b) => Math.abs(b.d) - Math.abs(a.d) || b.u.pop2011 - a.u.pop2011)[0];
  $("sumbar-text").textContent = `${MODE_SHORT[S.mode]} · ${int(total)} seats · ${abbr(focus.u.name)} ${signed(focus.d)}`;
}
new IntersectionObserver(([e]) => { bar.hidden = !e.isIntersecting; }, { rootMargin: "-30% 0px -30% 0px" }).observe($("calculator"));
const controls = $("controls");
const sh = sheet($("sheet"), {
  onOpen: () => { $("sheet-body").append(controls); requestAnimationFrame(() => { $("mode")._place?.(); $("base")._place?.(); }); },
  onClose: () => { $("controls-home").append(controls); requestAnimationFrame(() => { $("mode")._place?.(); $("base")._place?.(); }); bar.focus(); },
});
bar.addEventListener("click", () => { sh.open(); track("sheet"); });

// ---------------------------------------------------------------- start
const fromHash = decode(location.hash);
if (fromHash?.s) { Object.assign(S, fromHash.s); syncControls(); interacted = true; }
if (fromHash?.state) selName = fromHash.state;
instantly(() => { update(); if (selName) selectState(selName, false); });
if (fromHash) document.fonts.ready.then(() => requestAnimationFrame(() => $("calculator").scrollIntoView({ behavior: "instant" })));
onResize(changeEl, () => { calcTiles._cell = null; changeEl._w = null; regionEl._w = null; drawTileMap(); drawChange(); drawRegions(); });
sectionProgress($("progress"), $("nav"), ["weight", "calculator", "regions", "method"]);
reveal("main > section:not(.hero):not(#calculator) .wrap");

// Theme switch: re-read the colour tokens and redraw everything.
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
  readTokens();
  heroEl._cell = calcTiles._cell = null; changeEl._w = regionEl._w = null;
  drawHero(); weight.draw(); update();
});
