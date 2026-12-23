// Filter sidebar: search, payload and reach needed, brand chips, checkbox groups and min-max sliders.
import { esc, num, brandStyle, maxPayload } from "../util.js";

/** Numeric sliders. Shown only if the values in the current tab differ. */
export const METRICS = [
  { key: "repeat", label: "Repeatability (± mm)", get: (c) => c.repeat_mm, digits: 3 },
  { key: "mass", label: "Robot mass (kg)", get: (c) => c.mass_kg, digits: 0 },
];
/** Checkbox groups. get() returns a list; a robot matches if it has any ticked value. */
export const GROUPS = [
  { key: "axes", label: "Axes", get: (c) => [String(c.axes)] },
  { key: "mounting", label: "Mounting", get: (c) => c.mounting || [] },
  { key: "ip", label: "Body protection", get: (c) => c.ip_body || [] },
  { key: "application", label: "Sold for", get: (c) => c.application || [] },
];
const SLIDER_STEPS = 200;

export function emptyFilters() {
  return { q: "", brands: new Set(), pay: null, reach: null, groups: Object.fromEntries(GROUPS.map((g) => [g.key, new Set()])), ranges: {} };
}

/** Apply every filter except the tab (already applied by the caller). */
export function applyFilters(bots, f, cat, brandOf) {
  const words = f.q.toLowerCase().split(/\s+/).filter(Boolean);
  return bots.filter((c) => {
    if (words.length) {
      const hay = [c.model, c.family, brandOf(c).name, c.id, ...(c.variants || []), ...(c.controller || []), ...(c.application || []), c.cobot ? "cobot collaborative" : ""].join(" ").toLowerCase();
      if (!words.every((w) => hay.includes(w))) return false;
    }
    if (f.brands.size && !f.brands.has(c.brand)) return false;
    if (f.pay != null && !(maxPayload(c) >= f.pay)) return false;
    if (f.reach != null && !(c.reach_mm >= f.reach)) return false;
    for (const g of GROUPS) if (f.groups[g.key].size && !g.get(c).some((v) => f.groups[g.key].has(v))) return false;
    for (const m of METRICS) {
      const r = f.ranges[m.key];
      if (!r) continue;
      const v = m.get(c);
      if (v == null || v < r[0] - 1e-9 || v > r[1] + 1e-9) return false;
    }
    return true;
  });
}

export function activeCount(f) {
  return (f.q ? 1 : 0) + f.brands.size + (f.pay != null) + (f.reach != null) + GROUPS.reduce((n, g) => n + f.groups[g.key].size, 0) + Object.keys(f.ranges).length;
}

const uniq = (a) => [...new Set(a)].sort((x, y) => x.localeCompare(y, undefined, { numeric: true }));

/** Build the sidebar for the robots in the current category. onChange(rerenderSidebar?) */
// Many brands: show the ones with most robots (plus any selected) until "Show all" is pressed.
const BRAND_LIMIT = 10;
let showAllBrands = false;
function brandChips(present, bots, f) {
  const count = new Map(present.map((b) => [b.id, bots.filter((c) => c.brand === b.id).length]));
  const top = new Set([...present].sort((a, b) => count.get(b.id) - count.get(a.id)).slice(0, BRAND_LIMIT).map((b) => b.id));
  const shown = showAllBrands || present.length <= BRAND_LIMIT + 2 ? present : present.filter((b) => top.has(b.id) || f.brands.has(b.id));
  const chips = shown.map((b) => {
    const on = f.brands.has(b.id);
    return `<button type="button" class="chip${on ? " on" : ""}" data-brand="${b.id}" aria-pressed="${on}" style="${brandStyle(b)}"><i></i>${esc(b.name)} <span class="count">${count.get(b.id)}</span></button>`;
  }).join("");
  const more = present.length - shown.length;
  return chips + (more > 0 ? `<button type="button" class="link" data-more-brands aria-expanded="false">+ ${more} more brands</button>`
    : showAllBrands && present.length > BRAND_LIMIT + 2 ? `<button type="button" class="link" data-more-brands aria-expanded="true">Show fewer</button>` : "");
}

export function renderFilters(root, { bots, cat, f, brands, onChange }) {
  brands = [...brands].sort((a, b) => a.name.localeCompare(b.name));
  const present = brands.filter((b) => bots.some((c) => c.brand === b.id));
  const metrics = METRICS.map((m) => {
    const vals = bots.map(m.get).filter((v) => v != null);
    return { ...m, lo: Math.min(...vals), hi: Math.max(...vals), n: vals.length };
  }).filter((m) => m.n > 1 && m.hi > m.lo);

  const checks = (g) => {
    const values = uniq(bots.flatMap(g.get)), set = f.groups[g.key];
    return values.length < 2 ? "" : `
    <fieldset><legend>${g.label}</legend>
      ${values.map((v) => `<label class="check"><input type="checkbox" data-group="${g.key}" value="${esc(v)}"${set.has(v) ? " checked" : ""}> ${esc(v)}</label>`).join("")}
    </fieldset>`;
  };
  const need = (key, label, unit, help) => `<label class="field"><span>${label} (${unit})</span>
      <input type="number" data-need="${key}" min="0" step="any" placeholder="any" value="${f[key] ?? ""}" inputmode="decimal">
      <small>${help}</small></label>`;

  root.innerHTML = `
    <div class="filters-head">
      <h2>Filters</h2>
      <button type="button" class="link" data-clear>Clear all</button>
    </div>
    <label class="field"><span>Search</span>
      <input type="search" data-q placeholder="Model, family, controller…" value="${esc(f.q)}" autocomplete="off">
    </label>
    ${present.length ? `<fieldset><legend>Brand</legend><div class="chips">
      ${brandChips(present, bots, f)}
    </div></fieldset>` : ""}
    ${need("pay", "Payload needed", "kg", "Part plus gripper. Compared with the maximum payload.")}
    ${need("reach", "Reach needed", "mm", "Makers measure reach to different points. Leave a margin.")}
    ${metrics.map((m) => {
      const r = f.ranges[m.key] || [m.lo, m.hi];
      const step = (m.hi - m.lo) / SLIDER_STEPS;
      return `<fieldset class="range" data-metric="${m.key}" data-lo="${m.lo}" data-hi="${m.hi}"><legend>${m.label}</legend>
        <div class="range-vals"><output data-out="0">${num(r[0], m.digits)}</output> – <output data-out="1">${num(r[1], m.digits)}</output></div>
        <div class="dual">
          <input type="range" min="${m.lo}" max="${m.hi}" step="${step}" value="${r[0]}" data-i="0" aria-label="${m.label} minimum">
          <input type="range" min="${m.lo}" max="${m.hi}" step="${step}" value="${r[1]}" data-i="1" aria-label="${m.label} maximum">
        </div></fieldset>`;
    }).join("")}
    ${GROUPS.map(checks).join("")}
  `;

  // ---- events ----
  root.querySelector("[data-clear]").addEventListener("click", () => {
    Object.assign(f, emptyFilters());
    onChange(true);
  });
  const q = root.querySelector("[data-q]");
  q.addEventListener("input", () => { f.q = q.value; onChange(false); });
  root.querySelectorAll("[data-brand]").forEach((btn) => btn.addEventListener("click", () => {
    const id = btn.dataset.brand;
    f.brands.has(id) ? f.brands.delete(id) : f.brands.add(id);
    const on = f.brands.has(id);
    btn.classList.toggle("on", on); btn.setAttribute("aria-pressed", on);
    onChange(false);
  }));
  root.querySelector("[data-more-brands]")?.addEventListener("click", () => {
    showAllBrands = !showAllBrands;
    renderFilters(root, { bots, cat, f, brands, onChange });
    root.querySelector("[data-more-brands]")?.focus();
  });
  root.querySelectorAll("[data-need]").forEach((el) => el.addEventListener("input", () => {
    f[el.dataset.need] = Number(el.value) > 0 ? Number(el.value) : null;
    onChange(false);
  }));
  root.querySelectorAll("input[data-group]").forEach((cb) => cb.addEventListener("change", () => {
    const set = f.groups[cb.dataset.group];
    cb.checked ? set.add(cb.value) : set.delete(cb.value);
    onChange(false);
  }));
  root.querySelectorAll("fieldset.range").forEach((fs) => {
    const m = METRICS.find((x) => x.key === fs.dataset.metric);
    const lo = Number(fs.dataset.lo), hi = Number(fs.dataset.hi);
    const [a, b] = fs.querySelectorAll("input[type=range]");
    const update = (moved) => {
      let x = Number(a.value), y = Number(b.value);
      if (x > y) { if (moved === a) { y = x; b.value = y; } else { x = y; a.value = x; } }
      fs.querySelector('[data-out="0"]').textContent = num(x, m.digits);
      fs.querySelector('[data-out="1"]').textContent = num(y, m.digits);
      const tol = (hi - lo) / SLIDER_STEPS / 2;
      const full = x <= lo + tol && y >= hi - tol;
      if (full) delete f.ranges[m.key]; else f.ranges[m.key] = [x, y];
      onChange(false);
    };
    a.addEventListener("input", () => update(a));
    b.addEventListener("input", () => update(b));
  });
}
