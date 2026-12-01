// India Votes, part 1: the delimitation calculator.
import { allocate, isSmall, womenSeats } from "./alloc.js";

const css = getComputedStyle(document.documentElement);
const tok = (n) => css.getPropertyValue(`--${n}`).trim();
const C = { gain: tok("gain"), loss: tok("loss"), steel: tok("steel"), today: tok("today"), accent: tok("accent"), ink: tok("ink"), rule: tok("rule"),
  years: { pop1971: tok("y1971"), pop2011: tok("y2011"), pop2026: tok("y2026") } };
const YEARS = [["pop1971", "1971"], ["pop2011", "2011"], ["pop2026", "2026 (projected)"]];
const REGIONS = ["North", "Central", "East", "Northeast", "West", "South"];

const int = (v) => Math.round(v).toLocaleString("en-IN");
const lakh = (v) => `${(v / 1e5).toFixed(1)} lakh`;
const signed = (v) => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : "0");
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
const short = (n) => (innerWidth < 560 ? n.replace("Andhra Pradesh & Telangana", "AP + Telangana").replace("Dadra & Nagar Haveli and Daman & Diu", "DNH & Daman Diu") : n).replace("Jammu & Kashmir and Ladakh", "J&K and Ladakh").replace("Dadra & Nagar Haveli and Daman & Diu", "DNH and Daman & Diu")
  .replace("Andhra Pradesh & Telangana", "Andhra Pradesh + Telangana").replace("Andaman & Nicobar Islands", "Andaman & Nicobar");
const track = (name) => window.goatcounter?.count?.({ path: `india-votes/${name}`, title: name, event: true });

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
function onResize(el, fn) {
  let w = el.clientWidth, t;
  new ResizeObserver(() => { if (el.clientWidth === w) return; w = el.clientWidth; clearTimeout(t); t = setTimeout(fn, 120); }).observe(el);
}
function segmented(el, onChange) {
  el.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || b.getAttribute("aria-pressed") === "true") return;
    el.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    onChange(b.dataset.v);
  });
}

const data = await (await fetch("data/states.json")).json();
const U = data.units;
const ppm = (u, y) => u[y] / u.seats;

// ---------------------------------------------------------------- hero
{
  const big = U.filter((u) => !isSmall(u, "pop2026"));
  const s = [...big].sort((a, b) => ppm(b, "pop2026") - ppm(a, "pop2026"));
  const hi = s[0], lo = s.at(-1);
  document.getElementById("stat-hi").textContent = lakh(ppm(hi, "pop2026")).replace(" lakh", "L");
  document.getElementById("stat-hi-name").textContent = `per MP in ${short(hi.name)}`;
  document.getElementById("stat-lo").textContent = lakh(ppm(lo, "pop2026")).replace(" lakh", "L");
  document.getElementById("stat-lo-name").textContent = `per MP in ${short(lo.name)}`;
  document.getElementById("stat-gap-cap").textContent =
    `Among states whose seats follow population, an MP from ${short(hi.name)} represents ${(ppm(hi, "pop2026") / ppm(lo, "pop2026")).toFixed(1)} times as many people as one from ${short(lo.name)}. (L = lakh; 10 lakh = 1 million.)`;

  const m = allocate(U, { mode: "same", base: "pop2011", keepSmall: true });
  const d = U.map((u) => ({ u, d: m.get(u.name) - u.seats })).sort((a, b) => b.d - a.d);
  const g = d[0], l = d.at(-1);
  document.getElementById("stat-gain").textContent = signed(g.d);
  document.getElementById("stat-gain-name").textContent = `${short(g.u.name)} (${g.u.seats} → ${g.u.seats + g.d})`;
  document.getElementById("stat-loss").textContent = signed(l.d);
  document.getElementById("stat-loss-name").textContent = `${short(l.u.name)} (${l.u.seats} → ${l.u.seats + l.d})`;
  const moved = d.reduce((s, x) => s + Math.max(0, x.d), 0);
  document.getElementById("stat-move-cap").textContent = `${moved} of the 543 seats would change states. The calculator below shows every state and the other scenarios.`;
}

// ---------------------------------------------------------------- 1. people per MP
{
  const el = document.getElementById("weight-chart");
  const tip = tooltip(document.getElementById("weight-tip"), el.parentElement);
  const rows = [...U].sort((a, b) => ppm(b, "pop2026") - ppm(a, "pop2026"));
  const avg = data.india.pop2026 / 543;
  document.getElementById("weight-legend").innerHTML = YEARS.map(([k, l]) => `<span class="key"><span class="dot" style="background:${C.years[k]}"></span>${l}</span>`).join("");

  const top3 = rows.filter((u) => !isSmall(u, "pop2026")).slice(0, 3);
  const k = U.find((u) => u.name === "Kerala"), tn = U.find((u) => u.name === "Tamil Nadu");
  document.getElementById("weight-lede").innerHTML =
    `On the 1971 census most states had close to the national average of ${lakh(data.india.pop1971 / 543)} people per MP. ` +
    `By 2026 the average is projected at <b>${lakh(avg)}</b>, but it ranges from ${top3.map((u) => `${short(u.name)} (${lakh(ppm(u, "pop2026"))})`).join(", ")} ` +
    `down to Kerala (${lakh(ppm(k, "pop2026"))}) and Tamil Nadu (${lakh(ppm(tn, "pop2026"))}), whose populations grew more slowly.`;

  function draw() {
    const W = el.clientWidth, narrow = W < 560;
    const M = { t: 26, r: 14, b: 8, l: narrow ? 128 : 210 }, rh = 22;
    const H = M.t + rows.length * rh + M.b;
    const x = d3.scaleLinear().domain([0, d3.max(rows, (u) => ppm(u, "pop2026")) * 1.04]).range([M.l, W - M.r]).nice();
    const svg = d3.select(el).html("").append("svg").attr("width", W).attr("height", H).attr("role", "img")
      .attr("aria-label", "People per Lok Sabha seat in each state in 1971, 2011 and 2026. The table under the calculator gives the figures.");
    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${M.t - 6})`)
      .call(d3.axisTop(x).ticks(narrow ? 4 : 7).tickFormat((v) => (v ? `${v / 1e5}L` : "0")).tickSize(0)).call((g) => g.select(".domain").remove());
    svg.append("g").attr("class", "grid").selectAll("line").data(x.ticks(narrow ? 4 : 7)).join("line")
      .attr("x1", x).attr("x2", x).attr("y1", M.t).attr("y2", H - M.b);
    svg.append("line").attr("x1", x(avg)).attr("x2", x(avg)).attr("y1", M.t - 2).attr("y2", H - M.b)
      .attr("stroke", C.ink).attr("stroke-dasharray", "3 3").attr("opacity", .55);
    const g = svg.append("g").selectAll("g").data(rows).join("g").attr("class", "row").attr("transform", (_, i) => `translate(0,${M.t + i * rh})`);
    g.append("rect").attr("class", "hit").attr("x", 0).attr("width", W).attr("height", rh).attr("rx", 3);
    g.append("text").attr("class", "row-label").attr("x", M.l - 10).attr("y", rh / 2).attr("dy", ".35em").attr("text-anchor", "end").text((u) => short(u.name));
    g.append("line").attr("x1", (u) => x(Math.min(ppm(u, "pop1971"), ppm(u, "pop2026")))).attr("x2", (u) => x(Math.max(ppm(u, "pop1971"), ppm(u, "pop2026"))))
      .attr("y1", rh / 2).attr("y2", rh / 2).attr("stroke", C.rule).attr("stroke-width", 2);
    for (const [k] of YEARS) {
      g.append("circle").attr("cx", (u) => x(ppm(u, k))).attr("cy", rh / 2).attr("r", 5).attr("fill", C.years[k]).attr("stroke", "#fff").attr("stroke-width", 1.5);
    }
    g.on("pointermove", (ev, u) => {
      const [px, py] = rel(ev, el.parentElement);
      tip.show(`<b>${esc(u.name)}</b><div class="dim">${u.seats} seat${u.seats > 1 ? "s" : ""} today</div>` +
        YEARS.map(([k, l]) => `<div class="row"><span><i style="background:${C.years[k]}"></i>${l}</span><span>${lakh(ppm(u, k))}</span></div>`).join("") +
        `<div class="dim">India average 2026: ${lakh(avg)}</div>`, px, py);
    }).on("pointerleave", () => tip.hide());
  }
  draw();
  onResize(el, draw);
}

// ---------------------------------------------------------------- 2. calculator
const S = { mode: "same", total: 815, uplift: 0.5, base: "pop2011", keepSmall: true, noLoss: false };
const $ = (id) => document.getElementById(id);

segmented($("mode"), (v) => { S.mode = v; track(`mode-${v}`); update(); });
segmented($("base"), (v) => { S.base = v; track(`base-${v}`); update(); });
$("total").addEventListener("input", (e) => { S.total = +e.target.value; update(); });
$("uplift").addEventListener("input", (e) => { S.uplift = e.target.value / 100; update(); });
$("keep-small").addEventListener("change", (e) => { S.keepSmall = e.target.checked; update(); });
$("no-loss").addEventListener("change", (e) => { S.noLoss = e.target.checked; update(); });
document.querySelector(".presets").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  S.total = +b.dataset.t; $("total").value = S.total; update();
});

let result = [];
const changeEl = $("change-chart"), regionEl = $("region-chart");
const ctip = tooltip($("change-tip"), changeEl.parentElement);
const rtip = tooltip($("region-tip"), regionEl.parentElement);

function update() {
  $("total-ctl").hidden = S.mode !== "expand";
  $("uplift-ctl").hidden = S.mode !== "uniform";
  $("base-ctl").hidden = S.mode === "uniform";
  $("noloss-wrap").hidden = S.mode !== "expand";
  $("total-out").textContent = S.total;
  $("uplift-out").textContent = `${Math.round(S.uplift * 100)}%`;

  const m = allocate(U, { ...S, noLoss: S.mode === "expand" && S.noLoss });
  result = U.map((u) => ({ u, now: u.seats, next: m.get(u.name), kept: S.keepSmall && isSmall(u, S.base) }))
    .map((r) => ({ ...r, d: r.next - r.now }));
  tiles(); drawChange(); table(); drawRegions();
}

function tiles() {
  const total = d3.sum(result, (r) => r.next);
  const women = d3.sum(result, (r) => womenSeats(r.next));
  const shareUp = [...result].sort((a, b) => (b.next / total - b.now / 543) - (a.next / total - a.now / 543));
  const winner = shareUp[0], loser = shareUp.at(-1);
  const pp = (r) => ((r.next / total - r.now / 543) * 100);
  const tile = (label, big, cap) => `<div class="tile"><p class="t-label">${label}</p><p class="t-big">${big}</p><p class="t-cap">${cap}</p></div>`;
  $("tiles").innerHTML =
    tile("Lok Sabha seats", int(total), total === 543 ? "Same as today" : `${signed(total - 543)} on today's 543`) +
    tile("Lok Sabha : Rajya Sabha", `${(total / data.rajya_sabha).toFixed(1)} : 1`, `Today 2.2 : 1 (Rajya Sabha: ${data.rajya_sabha} members). Matters in joint sittings.`) +
    tile("Seats for women", int(women), "One-third of each state's seats (106th Amendment), once it takes effect") +
    tile("Biggest change in share", `${pp(winner) >= 0 ? "+" : "−"}${Math.abs(pp(winner)).toFixed(1)} pts`,
      `${short(winner.u.name)} (${winner.now} → ${winner.next}). Biggest fall: ${short(loser.u.name)}, ${pp(loser) >= 0 ? "+" : "−"}${Math.abs(pp(loser)).toFixed(1)} pts (${loser.now} → ${loser.next}).`);

  const kept = result.filter((r) => r.kept);
  const how = S.mode === "same" ? `The 543 seats shared by ${S.base === "pop2011" ? "Census 2011" : "projected 2026"} population`
    : S.mode === "expand" ? `${S.total} seats shared by ${S.base === "pop2011" ? "Census 2011" : "projected 2026"} population${S.noLoss ? ", with no state going below today's seats" : ""}`
    : `Every state's seats raised by ${Math.round(S.uplift * 100)}% and rounded, so shares barely move`;
  $("change-note").textContent = `${how}. ${kept.length ? `${kept.length} small states and UTs keep today's seats (grey).` : "No state is exempt: every unit follows the formula, with at least one seat."} Bars show the change from today's seats; the number is the new total.${S.mode !== "same" ? " When the House grows, almost every state gains seats: the share chart below shows who gains relative to the rest." : ""}`;
}

function drawChange() {
  const el = changeEl, W = el.clientWidth, narrow = W < 560;
  const rows = [...result].sort((a, b) => b.d - a.d || b.u.pop2011 - a.u.pop2011);
  const M = { t: 24, r: 44, b: 8, l: narrow ? 128 : 210 }, rh = 21;
  const H = M.t + rows.length * rh + M.b;
  const ext = d3.max(rows, (r) => Math.abs(r.d)) || 1;
  const x = d3.scaleLinear().domain([Math.min(-ext * .1, d3.min(rows, (r) => r.d)), Math.max(ext * .1, d3.max(rows, (r) => r.d))]).range([M.l, W - M.r]).nice();
  const svg = d3.select(el).html("").append("svg").attr("width", W).attr("height", H).attr("role", "img")
    .attr("aria-label", "Change in Lok Sabha seats per state under the chosen scenario. The table below gives every figure.");
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${M.t - 6})`)
    .call(d3.axisTop(x).ticks(narrow ? 4 : 8).tickFormat((v) => signed(v)).tickSize(0)).call((g) => g.select(".domain").remove());
  svg.append("g").attr("class", "grid").selectAll("line").data(x.ticks(narrow ? 4 : 8)).join("line").attr("x1", x).attr("x2", x).attr("y1", M.t).attr("y2", H - M.b);
  svg.append("line").attr("x1", x(0)).attr("x2", x(0)).attr("y1", M.t - 2).attr("y2", H - M.b).attr("stroke", C.ink).attr("stroke-width", 1);
  const g = svg.append("g").selectAll("g").data(rows).join("g").attr("class", "row").attr("transform", (_, i) => `translate(0,${M.t + i * rh})`);
  g.append("rect").attr("class", "hit").attr("x", 0).attr("width", W).attr("height", rh).attr("rx", 3);
  g.append("text").attr("class", "row-label").attr("x", M.l - 10).attr("y", rh / 2).attr("dy", ".35em").attr("text-anchor", "end").text((r) => short(r.u.name));
  g.filter((r) => r.d !== 0).append("rect")
    .attr("x", (r) => Math.min(x(0), x(r.d))).attr("width", (r) => Math.abs(x(r.d) - x(0))).attr("y", 4).attr("height", rh - 8).attr("rx", 3)
    .attr("fill", (r) => (r.kept ? C.steel : r.d > 0 ? C.gain : C.loss));
  g.filter((r) => r.d === 0).append("circle").attr("cx", x(0)).attr("cy", rh / 2).attr("r", 3.5).attr("fill", (r) => (r.kept ? C.steel : C.ink));
  g.append("text").attr("class", "val").attr("y", rh / 2).attr("dy", ".35em")
    .attr("x", (r) => x(Math.max(0, r.d)) + 6).attr("text-anchor", "start")
    .text((r) => `${r.next}`);
  g.on("pointermove", (ev, r) => {
    const [px, py] = rel(ev, el.parentElement);
    ctip.show(`<b>${esc(r.u.name)}</b>` +
      `<div class="row"><span>Seats today</span><span>${r.now}</span></div>` +
      `<div class="row"><span>Under this scenario</span><span>${r.next} (${signed(r.d)})</span></div>` +
      `<div class="row"><span>Women's seats</span><span>${womenSeats(r.next)}</span></div>` +
      `<div class="row"><span>People per MP</span><span>${lakh(r.u[S.mode === "uniform" ? "pop2011" : S.base] / r.next)}</span></div>` +
      (r.kept ? `<div class="dim">Keeps today's seats: ${r.u.ut ? "UT seats are set by Parliament" : "state of 60 lakh or fewer (Article 81)"}</div>` : ""), px, py);
  }).on("pointerleave", () => ctip.hide());
}

function table() {
  const base = S.mode === "uniform" ? "pop2011" : S.base;
  const rows = [...result].sort((a, b) => b.u.pop2011 - a.u.pop2011);
  const T = (k) => d3.sum(rows, (r) => r[k]);
  $("calc-table").innerHTML = `<table><thead><tr><th>State / UT</th><th>Pop. 1971</th><th>Pop. 2011</th><th>Pop. 2026 (proj.)</th><th>Seats today</th><th>Scenario</th><th>Change</th><th>Women's seats</th><th>People per MP</th></tr></thead><tbody>` +
    rows.map((r) => `<tr><td>${esc(r.u.name)}${r.kept ? " *" : ""}</td><td>${int(r.u.pop1971)}</td><td>${int(r.u.pop2011)}</td><td>${int(r.u.pop2026)}</td><td>${r.now}</td><td>${r.next}</td>` +
      `<td class="${r.d > 0 ? "up" : r.d < 0 ? "down" : ""}">${signed(r.d)}</td><td>${womenSeats(r.next)}</td><td>${int(r.u[base] / r.next)}</td></tr>`).join("") +
    `</tbody><tfoot><tr><td>India</td><td>${int(data.india.pop1971)}</td><td>${int(data.india.pop2011)}</td><td>${int(data.india.pop2026)}</td><td>${T("now")}</td><td>${T("next")}</td><td>${signed(T("d"))}</td><td>${d3.sum(rows, (r) => womenSeats(r.next))}</td><td>${int(data.india[base] / T("next"))}</td></tr></tfoot></table>` +
    `<p class="note">* Keeps today's seats under the "small states and UTs" rule. People per MP uses ${base === "pop2011" ? "2011" : "projected 2026"} population. State 2026 figures are rounded to thousands in the source.</p>`;
}

function drawRegions() {
  const el = regionEl, W = el.clientWidth, narrow = W < 560;
  const total = d3.sum(result, (r) => r.next);
  const reg = REGIONS.map((name) => {
    const rs = result.filter((r) => r.u.region === name);
    return { name, now: d3.sum(rs, (r) => r.now), next: d3.sum(rs, (r) => r.next), members: rs.map((r) => short(r.u.name)),
      pop: d3.sum(rs, (r) => r.u.pop2011) / data.india.pop2011 };
  }).map((r) => ({ ...r, a: r.now / 543 * 100, b: r.next / total * 100 }));
  const south = reg.find((r) => r.name === "South"), north = reg.find((r) => r.name === "North");
  $("regions-lede").innerHTML = `Under the scenario chosen above, the South (${south.members.join(", ")}) would go from <b>${south.a.toFixed(1)}%</b> of Lok Sabha seats to <b>${south.b.toFixed(1)}%</b>, ` +
    `and the North from <b>${north.a.toFixed(1)}%</b> to <b>${north.b.toFixed(1)}%</b>. Change the scenario and these move with it.`;
  $("region-note").textContent = "Regions here: North (Punjab, Haryana, Himachal, Uttarakhand, Uttar Pradesh, Rajasthan, Delhi, Chandigarh, J&K and Ladakh); Central (Madhya Pradesh, Chhattisgarh); East (Bihar, Jharkhand, Odisha, West Bengal, Andaman & Nicobar); Northeast (the eight states); West (Gujarat, Maharashtra, Goa, DNH and Daman & Diu); South (Andhra Pradesh, Telangana, Karnataka, Kerala, Tamil Nadu, Puducherry, Lakshadweep).";

  const M = { t: 8, r: 56, b: 8, l: narrow ? 92 : 120 }, gh = 44;
  const H = M.t + reg.length * gh + M.b;
  const x = d3.scaleLinear().domain([0, d3.max(reg, (r) => Math.max(r.a, r.b)) * 1.05]).range([M.l, W - M.r]);
  const svg = d3.select(el).html("").append("svg").attr("width", W).attr("height", H).attr("role", "img")
    .attr("aria-label", "Each region's share of Lok Sabha seats today and under the chosen scenario.");
  const g = svg.selectAll("g").data(reg).join("g").attr("class", "row").attr("transform", (_, i) => `translate(0,${M.t + i * gh})`);
  g.append("rect").attr("class", "hit").attr("width", W).attr("height", gh - 4).attr("rx", 3);
  g.append("text").attr("class", "row-label").attr("x", M.l - 10).attr("y", (gh - 4) / 2).attr("dy", ".35em").attr("text-anchor", "end").text((r) => r.name);
  for (const [k, y, col] of [["a", 4, C.today], ["b", 20, C.accent]]) {
    g.append("rect").attr("x", M.l).attr("y", y).attr("height", 14).attr("rx", 3).attr("fill", col).attr("width", (r) => Math.max(1, x(r[k]) - M.l));
    g.append("text").attr("class", "val").attr("x", (r) => x(r[k]) + 6).attr("y", y + 7).attr("dy", ".35em").text((r) => `${r[k].toFixed(1)}%`);
  }
  g.on("pointermove", (ev, r) => {
    const [px, py] = rel(ev, el.parentElement);
    rtip.show(`<b>${r.name}</b><div class="row"><span>Seats today</span><span>${r.now} (${r.a.toFixed(1)}%)</span></div>` +
      `<div class="row"><span>Scenario</span><span>${r.next} (${r.b.toFixed(1)}%)</span></div>` +
      `<div class="row"><span>Share of 2011 population</span><span>${(r.pop * 100).toFixed(1)}%</span></div><div class="dim">${esc(r.members.join(", "))}</div>`, px, py);
  }).on("pointerleave", () => rtip.hide());
}

update();
onResize(changeEl, () => { drawChange(); drawRegions(); });
