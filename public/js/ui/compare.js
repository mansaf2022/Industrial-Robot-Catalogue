// Compare: up to 4 pinned robots (kept in localStorage), a tray at the bottom of the page,
// and a side-by-side view with differences and the best values highlighted.
import { esc, num, typeLabel, brandStyle, maxPayload, confirmNote } from "../util.js";
import { specRows } from "./detail.js";

export const MAX = 4;
const KEY = "robot-compare"; // the camera catalogue uses "compare" on the same web address

// ---------- store ----------
export function getPinned() {
  try { const v = JSON.parse(localStorage.getItem(KEY) || "[]"); return Array.isArray(v) ? v.slice(0, MAX) : []; } catch { return []; }
}
function setPinned(ids) {
  try { localStorage.setItem(KEY, JSON.stringify(ids.slice(0, MAX))); } catch {}
  dispatchEvent(new CustomEvent("compare-change"));
}
export const isPinned = (id) => getPinned().includes(id);
/** Returns false (and does nothing) if the tray is full. */
export function togglePin(id) {
  const ids = getPinned();
  if (ids.includes(id)) { setPinned(ids.filter((x) => x !== id)); return true; }
  if (ids.length >= MAX) return false;
  setPinned([...ids, id]);
  return true;
}
export const replacePinned = (ids) => setPinned(ids);
export const clearPinned = () => setPinned([]);

/** Pin button HTML. State is synced by syncPins() after every change. */
export const pinButton = (id, compact = false) =>
  `<button type="button" class="pin${compact ? " compact" : ""}" data-pin="${esc(id)}" aria-pressed="false">${compact ? "+" : "+ Compare"}</button>`;

export function syncPins(root = document) {
  const ids = getPinned();
  root.querySelectorAll("[data-pin]").forEach((b) => {
    const on = ids.includes(b.dataset.pin);
    b.setAttribute("aria-pressed", on);
    const compact = b.classList.contains("compact");
    b.textContent = on ? (compact ? "✓" : "✓ In compare") : (compact ? "+" : "+ Compare");
    b.title = on ? "Remove from compare" : ids.length >= MAX ? `Compare holds up to ${MAX} robots` : "Add to compare";
    b.setAttribute("aria-label", `${on ? "Remove from" : "Add to"} compare`);
  });
}

// ---------- tray ----------
export function renderTray(el, { botMap, brandOf, hidden }) {
  const bots = getPinned().map((id) => botMap.get(id)).filter(Boolean);
  const show = bots.length > 0 && !hidden;
  el.hidden = !show;
  document.body.classList.toggle("has-tray", show);
  if (!show) { document.documentElement.style.setProperty("--tray-h", "0px"); return; }
  el.innerHTML = `
    <span class="tray-title">Compare <span class="count">${bots.length}/${MAX}</span></span>
    <ul class="tray-items">${bots.map((c) => {
      const b = brandOf(c);
      return `<li style="${brandStyle(b)}"><i></i><span>${esc(b.name)} ${esc(c.model)}</span>
        <button type="button" class="x" data-unpin="${esc(c.id)}" aria-label="Remove ${esc(c.model)} from compare">×</button></li>`;
    }).join("")}</ul>
    <div class="tray-actions">
      <button type="button" class="link" data-clear-compare>Clear</button>
      <a class="btn primary" href="#/compare?ids=${bots.map((c) => encodeURIComponent(c.id)).join(",")}"${bots.length < 2 ? ' aria-disabled="true"' : ""}>Compare →</a>
    </div>`;
  watchTrayHeight(el);
}

/** Keep --tray-h equal to the space the fixed tray takes, so page content and the
 *  Finder table's scroll area stop above it (it wraps to 2+ rows on narrow screens). */
let trayObserver;
function watchTrayHeight(el) {
  const set = () => {
    const r = el.getBoundingClientRect();
    const h = el.hidden ? 0 : Math.ceil(innerHeight - r.top + 8);
    document.documentElement.style.setProperty("--tray-h", `${Math.max(0, h)}px`);
  };
  set();
  if (!trayObserver && "ResizeObserver" in window) {
    trayObserver = new ResizeObserver(set);
    trayObserver.observe(el);
    addEventListener("resize", set);
  }
}

// ---------- compare view ----------
/** Which published value is "best". Only where higher or lower is clearly better. */
const BEST = {
  Payload: { val: maxPayload, better: "high", hint: "higher maximum is better" },
  Repeatability: { val: (c) => c.repeat_mm, better: "low" },
  "Robot mass": { val: (c) => c.mass_kg, better: "low" },
};
const LABELS = ["Type", "Family", "Status", "Sold for", "Axes", "Payload", "Reach", "Vertical stroke", "Repeatability", "Wrist load moment", "Wrist load inertia",
  "Robot mass", "Mounting", "Protection (body)", "Protection (wrist)", "Cleanroom", "Joint speeds", "Max tool speed", "Collaborative speed", "Cycle time",
  "Uses the maker states", "Industries the maker states", "Special versions", "Ambient temperature", "Networks", "Options", "Safety functions", "Safety standards", "Safety", "Controller"];
const specOf = (c, label) => specRows(c).find(([k]) => k === label)?.[1] ?? null;
const ROWS = [
  ...LABELS.map((label) => ({ label, get: (c) => specOf(c, label), ...BEST[label] })),
  { label: "Data", get: (c) => (c.verify ? "Contains a 'verify' value" : "From maker's documents"), raw: (c) => (c.verify ? '<span class="verify">verify</span> see notes' : "From maker's documents") },
  { label: "Notes", get: (c) => c.notes, cls: "notes" },
  { label: "Source", get: (c) => c.source_url, raw: (c) => { let h = c.source_url; try { h = new URL(c.source_url).hostname; } catch {} return `<a href="${esc(c.source_url)}" target="_blank" rel="noopener noreferrer">${esc(h)}</a><div class="sub">checked ${esc(c.checked)}</div>`; } },
];

export function renderCompare(root, { bots, brandOf, onRemove }) {
  if (bots.length === 0) {
    root.innerHTML = `<div class="page-head"><h2>Compare</h2></div>
      <p class="empty">Nothing to compare yet. Use <strong>+ Compare</strong> in your shortlist, in the list of all robots, or on a robot page to pin up to ${MAX} robots.</p>`;
    return;
  }
  const head = `<tr><th scope="col"><span class="sr-only">Spec</span></th>${bots.map((c) => {
    const b = brandOf(c);
    return `<th scope="col" style="${brandStyle(b)}" class="cmp-head">
      <span class="brand-tag"><i></i>${esc(b.name)}</span>
      <a href="#/robot/${encodeURIComponent(c.id)}"><strong>${esc(c.model)}</strong></a>
      <button type="button" class="link small no-print" data-remove="${esc(c.id)}">Remove</button></th>`;
  }).join("")}</tr>`;

  const specHtml = ROWS.map((r) => {
    const vals = bots.map((c) => r.get(c));
    if (vals.every((v) => v == null || v === "")) return "";
    const differs = new Set(vals.map((v) => v ?? "")).size > 1;
    let best = null;
    if (r.better && r.val) {
      const nums = bots.map((c) => r.val(c)).filter((v) => v != null);
      if (nums.length >= 2 && new Set(nums).size > 1) best = r.better === "high" ? Math.max(...nums) : Math.min(...nums);
    }
    return `<tr class="${differs ? "diff" : "same"}${r.cls ? " " + r.cls : ""}"><th scope="row">${esc(r.label)}${r.better ? `<div class="sub">${r.hint || (r.better === "high" ? "higher is better" : "lower is better")}</div>` : ""}</th>${bots.map((c, i) => {
      const isBest = best != null && r.val(c) === best;
      const content = r.raw ? r.raw(c) : vals[i] == null || vals[i] === "" ? '<span class="muted">–</span>' : esc(vals[i]);
      return `<td class="${isBest ? "best" : ""}">${content}${isBest ? ' <span class="best-tag">best</span>' : ""}</td>`;
    }).join("")}</tr>`;
  }).join("");

  root.innerHTML = `
    <div class="page-head"><h2>Compare ${bots.length} robot${bots.length === 1 ? "" : "s"}</h2>
      <p class="muted">Rows that differ are marked. Makers measure reach and cycle time in different ways, so those are not ranked.</p></div>
    ${confirmNote()}
    <div class="card-bar no-print">
      <label class="check"><input type="checkbox" data-only-diff> Only show rows that differ</label>
      <button type="button" class="btn" data-print>Print / save as PDF</button>
    </div>
    <div class="table-wrap cmp-wrap"><table class="cmp" style="--n:${bots.length}"><thead>${head}</thead><tbody>${specHtml}</tbody></table></div>`;

  root.querySelector("[data-only-diff]").addEventListener("change", (e) => root.querySelector("table.cmp").classList.toggle("only-diff", e.target.checked));
  root.querySelector("[data-print]").addEventListener("click", () => print());
  root.querySelectorAll("[data-remove]").forEach((b) => b.addEventListener("click", () => onRemove(b.dataset.remove)));
}
