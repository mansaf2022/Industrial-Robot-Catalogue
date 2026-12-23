// Results table: columns depend on the tab; click a header to sort,
// click (or Enter on) a row to show notes, variants and the source.
import { esc, num, typeLabel, maxPayload, payloadText, brandStyle, REACH_BASIS } from "../util.js";
import { pinButton } from "./compare.js";

const list = (a) => (a ? a.join(", ") : "");
const sub = (s) => (s ? `<div class="sub">${esc(s)}</div>` : "");

/** One-line summary of the most important specs. Also used by scripts/pages.mjs. */
/** "300 mm horizontal, 25 mm vertical, round trip, 2 kg" -> "300 mm, 2 kg". The robot page has the full test. */
const cycleLoad = (t) => { const mm = t.match(/^\d+ mm/), kg = t.match(/[\d.]+ kg/); return mm && kg ? `${mm[0]}, ${kg[0]}` : t; };
export const keySpec = (c) => `${payloadText(c)} kg · ${num(c.reach_mm, 0)} mm reach${c.repeat_mm ? ` · ±${num(c.repeat_mm, 3)} mm` : ""}`;

/** Column definitions. sort() returns a number or string; null sorts last. */
const COLS = {
  brand: { label: "Brand", sort: (c, b) => b.name, html: (c, b) => `<span class="brand-tag"><i></i>${esc(b.name)}</span>` },
  model: {
    label: "Model", sort: (c) => c.model,
    html: (c) => `<strong>${esc(c.model)}</strong>${c.verify ? ' <span class="verify" title="A value is inferred or the maker\'s documents disagree. See notes.">verify</span>' : ""}${c.status === "legacy" ? ' <span class="legacy">legacy</span>' : ""}${sub(c.family)}`,
  },
  category: { label: "Type", sort: typeLabel, html: (c) => esc(typeLabel(c)) },
  axes: { label: "Axes", num: true, sort: (c) => c.axes, html: (c) => String(c.axes) },
  payload: {
    label: "Payload kg", num: true, sort: maxPayload, title: "Largest published payload. Rated payload underneath where the maker gives both",
    html: (c) => `${num(maxPayload(c))}${c.payload_rated_kg != null && c.payload_max_kg != null && c.payload_rated_kg !== c.payload_max_kg ? sub(`rated ${num(c.payload_rated_kg)}`) : ""}`,
  },
  reach: { label: "Reach mm", num: true, sort: (c) => c.reach_mm, title: "Makers measure reach to different points", html: (c) => `${num(c.reach_mm, 0)}${c.reach_basis === "not-stated" ? "" : sub(REACH_BASIS[c.reach_basis])}` },
  repeat: { label: "Repeatability ± mm", num: true, sort: (c) => c.repeat_mm, html: (c) => num(c.repeat_mm, 3) },
  stroke: { label: "Vertical stroke mm", num: true, sort: (c) => c.stroke_mm && Math.max(...c.stroke_mm), html: (c) => (c.stroke_mm || []).join(" / ") },
  inertia: { label: "Load inertia kg·m²", num: true, sort: (c) => c.wrist_inertia_kgm2?.at(-1), title: "Maximum allowable at the last axis", html: (c) => num(c.wrist_inertia_kgm2?.at(-1), 4) },
  cycle: { label: "Cycle s", num: true, sort: (c) => c.cycle_s, title: "Only comparable when the test move and load are the same", html: (c) => (c.cycle_s ? `${num(c.cycle_s)}${sub(cycleLoad(c.cycle_test))}` : "") },
  mass: { label: "Robot mass kg", num: true, sort: (c) => c.mass_kg, html: (c) => num(c.mass_kg, 1) },
  collab: { label: "Collaborative speed mm/s", num: true, sort: (c) => c.collab_speed_mms, html: (c) => num(c.collab_speed_mms, 0) },
  ip: { label: "Body protection", sort: (c) => list(c.ip_body), html: (c) => esc(list(c.ip_body)) },
  mounting: { label: "Mounting", sort: (c) => list(c.mounting), html: (c) => esc(list(c.mounting)) },
  compare: { label: "Compare", sort: null, html: (c) => pinButton(c.id, true) },
};

export const COLSETS = {
  all: ["brand", "model", "category", "axes", "payload", "reach", "repeat", "mass", "compare"],
  articulated: ["brand", "model", "axes", "payload", "reach", "repeat", "mass", "ip", "mounting", "compare"],
  cobot: ["brand", "model", "category", "payload", "reach", "repeat", "collab", "mass", "ip", "compare"],
  scara: ["brand", "model", "axes", "payload", "reach", "stroke", "repeat", "inertia", "cycle", "mass", "compare"],
  delta: ["brand", "model", "axes", "payload", "reach", "repeat", "mass", "ip", "compare"],
  palletiser: ["brand", "model", "axes", "payload", "reach", "repeat", "mass", "ip", "compare"],
};

export function sortRows(rows, sort, cat, brandOf) {
  const col = COLS[sort?.key];
  if (!col?.sort || !COLSETS[cat].includes(sort.key)) return rows;
  const dir = sort.dir === "desc" ? -1 : 1;
  return [...rows].sort((a, b) => {
    const x = col.sort(a, brandOf(a)), y = col.sort(b, brandOf(b));
    if (x == null || x === "") return 1;
    if (y == null || y === "") return -1;
    return (typeof x === "number" ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })) * dir;
  });
}

function detail(c, b) {
  const items = [
    c.variants && ["Also covers", list(c.variants)],
    c.controller && ["Controller", list(c.controller)],
    c.notes && ["Notes", c.notes],
    ["Source", `<a href="${esc(c.source_url)}" target="_blank" rel="noopener noreferrer">${esc(new URL(c.source_url).hostname)}</a> · checked ${esc(c.checked)}`, true],
  ].filter(Boolean);
  return `<dl class="detail">${items.map(([k, v, raw]) => `<dt>${k}</dt><dd>${raw ? v : esc(v)}</dd>`).join("")}</dl>
    <a class="btn small-btn" href="#/robot/${encodeURIComponent(c.id)}">Open robot page →</a>`;
}

export function renderTable(table, { rows, cat, sort, brandOf, open, onSort, onToggle }) {
  const cols = COLSETS[cat];
  const head = cols.map((k) => {
    const c = COLS[k];
    const active = sort?.key === k;
    const aria = active ? ` aria-sort="${sort.dir === "desc" ? "descending" : "ascending"}"` : "";
    const label = `${esc(c.label)}${active ? (sort.dir === "desc" ? " ▼" : " ▲") : ""}`;
    return `<th scope="col"${aria} class="${c.num ? "n" : ""}"${c.title ? ` title="${esc(c.title)}"` : ""}>${c.sort ? `<button type="button" data-sort="${k}">${label}</button>` : label}</th>`;
  }).join("");
  const body = rows.map((c) => {
    const b = brandOf(c);
    const isOpen = open.has(c.id);
    const cells = cols.map((k) => `<td class="c-${k}${COLS[k].num ? " n" : ""}">${COLS[k].html(c, b)}</td>`).join("");
    return `<tr class="row${isOpen ? " open" : ""}" data-id="${esc(c.id)}" tabindex="0" aria-expanded="${isOpen}" style="${brandStyle(b)}">${cells}</tr>` +
      (isOpen ? `<tr class="detail-row" style="${brandStyle(b)}"><td colspan="${cols.length}">${detail(c, b)}</td></tr>` : "");
  }).join("");
  table.innerHTML = `<thead><tr>${head}</tr></thead><tbody>${body}</tbody>`;

  table.querySelectorAll("th button").forEach((btn) => btn.addEventListener("click", () => onSort(btn.dataset.sort)));
  table.querySelectorAll("tr.row").forEach((tr) => {
    tr.addEventListener("click", (e) => { if (!e.target.closest("a, button")) onToggle(tr.dataset.id); });
    tr.addEventListener("keydown", (e) => {
      if (e.target !== tr) return; // let buttons inside the row handle their own keys
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onToggle(tr.dataset.id); }
    });
  });
}
