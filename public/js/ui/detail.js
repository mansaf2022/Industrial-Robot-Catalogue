// Robot page: every published spec, what the source did not give, and a simple reach drawing.
import { esc, num, typeLabel, payloadText, brandStyle, REACH_BASIS, confirmNote } from "../util.js";
import { pinButton } from "./compare.js";
import { controlCard } from "./control.js";
import { TASKS, INDUSTRIES, question } from "../select/questions.js";

// Data values as the questionnaire names them. A value it doesn't ask about is shown as words: "laser-processing" -> "Laser processing".
const words = (id) => id.charAt(0).toUpperCase() + id.slice(1).replace(/-/g, " ");
const ENV = { "food-grade": "Food grade", washdown: "Washdown", "explosion-proof": "Explosion-proof", cleanroom: "Cleanroom", esd: "Static-safe (ESD)", foundry: "Foundry" };
const named = (ids, options) => ids.map((id) => options.find((o) => o.id === id)?.label ?? words(id)).join(", ");
const list = (a) => (a ? a.join(", ") : null);
/** Joint 4 outwards: "J4 26, J5 26, J6 11". */
const perJoint = (a, unit, digits, first = 4) => `${a.map((v, i) => `J${first + i} ${num(v, digits)}`).join(", ")} ${unit}`;
// SCARA load inertia applies to the one rotating wrist axis (joint 4); other arms list joint 4 outwards.

/** [label, text] pairs. Also used by compare.js and scripts/pages.mjs. */
export function specRows(c) {
  return [
    ["Type", typeLabel(c)],
    ["Family", c.family],
    ["Status", c.status === "legacy" ? "Legacy (discontinued)" : "Current"],
    c.application && ["Sold for", list(c.application)],
    ["Axes", String(c.axes)],
    ["Payload", `${payloadText(c)} kg`.replace(/(rated|max) kg$/, "$1 (kg)")],
    ["Reach", `${num(c.reach_mm, 0)} mm (${REACH_BASIS[c.reach_basis]})`],
    c.stroke_mm && ["Vertical stroke", `${c.stroke_mm.join(" or ")} mm`],
    c.repeat_mm && ["Repeatability", `±${num(c.repeat_mm, 3)} mm`],
    c.wrist_moment_nm && ["Wrist load moment", perJoint(c.wrist_moment_nm, "N·m", 1)],
    c.wrist_inertia_kgm2 && ["Wrist load inertia", perJoint(c.wrist_inertia_kgm2, "kg·m²", 4)],
    c.mass_kg && ["Robot mass", `${num(c.mass_kg, 1)} kg`],
    c.mounting && ["Mounting", list(c.mounting)],
    c.ip_body && ["Protection (body)", list(c.ip_body)],
    c.ip_wrist && ["Protection (wrist)", list(c.ip_wrist)],
    c.cleanroom_iso && ["Cleanroom", `ISO class ${c.cleanroom_iso} version offered`],
    c.joint_speed_dps && ["Joint speeds", perJoint(c.joint_speed_dps, "°/s", 0, 1)],
    c.tcp_speed_mms && ["Max tool speed", `${num(c.tcp_speed_mms, 0)} mm/s`],
    c.collab_speed_mms && ["Collaborative speed", `up to ${num(c.collab_speed_mms, 0)} mm/s`],
    c.cycle_s && ["Cycle time", `${num(c.cycle_s)} s (${c.cycle_test})`],
    c.uses && ["Uses the maker states", named(c.uses, TASKS)],
    c.industries && ["Industries the maker states", named(c.industries, INDUSTRIES)],
    c.environments && ["Special versions", c.environments.map((e) => ENV[e] ?? words(e)).join(", ")],
    (c.temp_min_c != null || c.temp_max_c != null) && ["Ambient temperature", `${c.temp_min_c ?? "?"} to ${c.temp_max_c ?? "?"} °C`],
    c.networks && ["Networks", named(c.networks, question("net").options)],
    c.options && ["Options", named(c.options, question("opt").options)],
    c.safety_functions && ["Safety functions", named(c.safety_functions, question("safe").options)],
    c.safety_standards && ["Safety standards", list(c.safety_standards)],
    c.safety && ["Safety", c.safety],
    c.controller && ["Controller", list(c.controller)],
    c.variants && ["Also covers", list(c.variants)],
  ].filter(Boolean);
}

/** Specs a buyer would look for that the source did not give. */
export function missing(c) {
  return [
    !c.repeat_mm && "repeatability",
    !c.mass_kg && "robot mass",
    !c.wrist_moment_nm && c.category === "articulated" && "wrist load moment",
    !c.wrist_inertia_kgm2 && c.category !== "delta" && "wrist load inertia",
    !c.stroke_mm && c.category === "scara" && "vertical stroke",
    !c.ip_body && "protection rating",
    !c.cycle_s && (c.category === "scara" || c.category === "delta") && "cycle time",
    c.reach_basis === "not-stated" && "what the reach figure is measured to",
  ].filter(Boolean);
}

export const COBOT_NOTE = "Sold for collaborative use. That does not make an application safe without guarding: the gripper, part, speed and layout all count, and the complete application needs its own risk assessment.";

/** Reach against a 1.8 m person, side view, to scale. Not a working envelope. */
export function reachDrawing(c) {
  if (c.category === "delta") return "";
  const W = 420, H = 230, floor = 200, person = 1800;
  const k = Math.min(300 / c.reach_mm, 170 / person, 170 / c.reach_mm); // px per mm
  const x = 330 - c.reach_mm * k, r = c.reach_mm * k;
  // A SCARA arm sweeps horizontally only, so from the side it is a flat band.
  const zone = c.category === "scara" ? `<rect x="${x}" y="${floor - 12}" width="${r}" height="12" class="beam vol"/>`
    : `<path d="M${x},${floor} L${x + r},${floor} A${r},${r} 0 0 0 ${x},${floor - r} Z" class="beam vol"/>`;
  return `<svg class="diagram" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`Reach of ${num(c.reach_mm, 0)} mm next to a 1.8 m person, to scale`)}" xmlns="http://www.w3.org/2000/svg">
    ${zone}
    <line x1="20" y1="${floor}" x2="${W - 20}" y2="${floor}" class="dim"/>
    <rect x="${x - 7}" y="${floor - 12}" width="14" height="12" class="bot"/>
    <g class="person"><circle cx="370" cy="${floor - person * k * 0.93}" r="${person * k * 0.07}"/><rect x="${370 - person * k * 0.12}" y="${floor - person * k * 0.84}" width="${person * k * 0.24}" height="${person * k * 0.84}" rx="${person * k * 0.08}"/></g>
    <text x="${x + r / 2}" y="${floor + 18}" text-anchor="middle">${num(c.reach_mm, 0)} mm</text>
    <text x="370" y="${floor + 18}" text-anchor="middle" class="small">1.8 m</text></svg>`;
}

export function renderRobot(root, { bot: c, brand: b, backHref, links, outside }) {
  const host = (() => { try { return new URL(c.source_url).hostname; } catch { return c.source_url; } })();
  const gaps = missing(c), drawing = reachDrawing(c);
  root.innerHTML = `
    <a class="back" href="${backHref}">← Back</a>
    <header class="bot-head" style="${brandStyle(b)}">
      <div>
        <span class="brand-pill">${esc(b.name)}</span>
        <h2>${esc(c.model)} ${c.verify ? '<span class="verify" title="A value is inferred or the maker\'s documents disagree">verify</span>' : ""}</h2>
        <p class="muted">${esc(c.family)} · ${esc(typeLabel(c))}</p>
      </div>
      <div class="head-actions no-print">
        ${pinButton(c.id)}
        <button type="button" class="btn" data-print>Print summary</button>
        <a class="btn" href="${esc(c.source_url)}" target="_blank" rel="noopener noreferrer">Source ↗</a>
      </div>
    </header>
    ${confirmNote()}
    <div class="bot-grid">
      <section class="card specs"><h3>Specifications</h3>
        <dl class="kv">${specRows(c).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>
        <p class="note">Source: <a href="${esc(c.source_url)}" target="_blank" rel="noopener noreferrer">${esc(host)}</a> · checked ${esc(c.checked)}</p>
      </section>
      <section class="card"><h3>Before you shortlist it</h3>
        ${c.cobot ? `<p>${esc(COBOT_NOTE)}</p>` : ""}
        ${c.notes ? `<p><strong>Notes:</strong> ${esc(c.notes)}</p>` : ""}
        ${gaps.length ? `<p><strong>Not found in the source:</strong> ${esc(gaps.join(", "))}.</p>` : ""}
        ${drawing ? `<div class="diagrams" style="${brandStyle(b)}">${drawing}</div><p class="note">Published reach to scale next to a 1.8 m person. This is not the working envelope: see the maker's drawing for that.</p>` : ""}
      </section>
      ${controlCard(c, links, outside)}
    </div>`;
  root.querySelector("[data-print]").addEventListener("click", () => print());
}
