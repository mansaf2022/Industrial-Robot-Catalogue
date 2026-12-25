// Questionnaire view: one step at a time with a live count, then a shortlist with reasons.
// All answers are in the page address, and also kept in this browser so a reload doesn't lose them.
import { esc, num, brandStyle, typeLabel, CONFIRM_NOTE, confirmNote } from "../util.js";
import { keySpec } from "./table.js";
import { pinButton } from "./compare.js";
import { renderFeedback, clearFeedback } from "./feedback.js";
import { STEPS, QUESTIONS, TASKS, readAnswers, writeAnswers, parseAnswer, mattersFor, answerText } from "../select/questions.js";
import { shortlist, DEFAULT_MARGIN } from "../select/engine.js";

const KEY = "robot-select";
const FIRST = 5, MORE = 20; // robots shown in full, and how many more each "Show more" adds
const LEVEL = { pass: "Met", warn: "Check", unknown: "Ask the maker", info: "Note", fail: "Not met" };
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString("en")} ${n === 1 ? one : many}`;

export const selectHash = (step, a) => { const q = writeAnswers(a); return `#/select/${step}${q ? `?${q}` : ""}`; };
const save = (a) => { try { localStorage.setItem(KEY, writeAnswers(a)); } catch {} };
export function savedAnswers() { try { return readAnswers(new URLSearchParams(localStorage.getItem(KEY) || "")); } catch { return {}; } }

/** ctx: { step, params, robots, brandOf, setHash, onCompare } */
export function renderSelect(root, ctx) {
  const fromUrl = readAnswers(ctx.params);
  const a = Object.keys(fromUrl).length ? fromUrl : savedAnswers();
  save(a);
  const go = (step) => { location.hash = selectHash(step, a); };
  const reset = () => { save({}); clearFeedback(); location.hash = "#/select/1"; };
  if (ctx.step === "result") {
    ctx.setHash(selectHash("result", a));
    renderResult(root, a, { ...ctx, go, reset });
    return;
  }
  const i = Math.min(Math.max(parseInt(ctx.step, 10) || 1, 1), STEPS.length) - 1;
  ctx.setHash(selectHash(i + 1, a));
  renderStep(root, a, i, { ...ctx, go, reset });
}

// ---------- steps ----------
const progress = (i, a) => `<ol class="steps">${STEPS.map((s, n) => {
  const done = s.questions.some((q) => a[q.id] !== undefined);
  return `<li><button type="button" data-go="${n + 1}"${n === i ? ' aria-current="step"' : ""} class="${done ? "done" : ""}">${esc(s.title)}${done ? '<span class="sr-only"> (answered)</span>' : ""}</button></li>`;
}).join("")}<li><button type="button" data-go="result"${i === -1 ? ' aria-current="step"' : ""}>Shortlist</button></li></ol>`;

function field(q, a) {
  const v = a[q.id], id = `q-${q.id}`, hints = [q.help && "help", mattersFor(q, a).length && "why"].filter(Boolean);
  const extra = `${q.help ? `<p class="q-help" id="${id}-help">${esc(q.help)}</p>` : ""}${mattersFor(q, a).length
    ? `<div class="q-why" id="${id}-why">${mattersFor(q, a).map((m) => `<p><strong>${esc(m.who)}:</strong> ${esc(m.text)}</p>`).join("")}</div>` : ""}`;
  const described = hints.length ? ` aria-describedby="${hints.map((h) => `${id}-${h}`).join(" ")}"` : "";
  if (q.type === "number") {
    return `<div class="q q-num"><label for="${id}">${esc(q.label)}</label>
      <div class="unit-input"><input id="${id}" data-q="${q.id}" type="number" inputmode="decimal" step="any"${q.any ? "" : ' min="0"'} value="${v ?? ""}" placeholder="${esc(q.placeholder ?? "")}"${described}><span>${esc(q.unit)}</span></div>
      <p class="q-error" id="${id}-error" role="alert" hidden></p>${extra}</div>`;
  }
  const type = q.type === "multi" ? "checkbox" : "radio", on = [].concat(v ?? []);
  return `<fieldset class="q"${described}><legend>${esc(q.label)}</legend>${extra}
    <div class="opts">${q.options.map((o) => `<label class="opt"><input type="${type}" name="${id}" data-q="${q.id}" value="${o.id}"${on.includes(o.id) ? " checked" : ""}><span>${esc(o.label)}${o.hint ? `<small>${esc(o.hint)}</small>` : ""}</span></label>`).join("")}</div>
    ${q.type === "choice" ? `<button type="button" class="link small" data-unset="${q.id}"${v === undefined ? " hidden" : ""}>Clear this answer</button>` : ""}</fieldset>`;
}

function renderStep(root, a, i, { robots, setHash, go, reset }) {
  const step = STEPS[i], last = i === STEPS.length - 1;
  root.innerHTML = `
    <div class="page-head"><h2 tabindex="-1" id="select-title">${i === 0 ? "Find a robot for your job" : esc(step.title)}</h2>
      <p class="muted">${i === 0 ? "Answer what you know about the project. Published robot data removes what can't do it, and you get a shortlist with reasons." : esc(step.intro)}</p></div>
    <nav aria-label="Questionnaire steps">${progress(i, a)}</nav>
    <div class="ask-grid">
      <form class="card ask" novalidate>
        <div class="q-list">${step.questions.map((q) => field(q, a)).join("")}</div>
        <div class="ask-nav">
          ${i ? `<button type="button" class="btn" data-go="${i}">Back</button>` : ""}
          <button type="submit" class="btn primary">${last ? "See the shortlist" : "Next"}</button>
          ${last ? "" : `<button type="button" class="link" data-go="result">Skip to the shortlist</button>`}
        </div>
      </form>
      <aside class="card so-far" aria-label="Result so far"><div id="so-far" aria-live="polite"></div>
        <button type="button" class="link small" data-reset>Start again</button></aside>
    </div>`;

  const update = () => {
    save(a);
    setHash(selectHash(i + 1, a));
    root.querySelector("#so-far").innerHTML = soFar(shortlist(robots, a), a, robots.length);
  };
  update();

  root.querySelector("form").addEventListener("submit", (e) => { e.preventDefault(); go(last ? "result" : i + 2); });
  root.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => go(b.dataset.go)));
  root.querySelector("[data-reset]").addEventListener("click", reset);
  root.querySelectorAll("[data-unset]").forEach((b) => b.addEventListener("click", () => {
    const boxes = [...root.querySelectorAll(`input[data-q="${b.dataset.unset}"]`)];
    boxes.forEach((x) => (x.checked = false));
    delete a[b.dataset.unset];
    b.hidden = true;
    boxes[0].focus();
    update();
  }));
  root.querySelectorAll("[data-q]").forEach((el) => el.addEventListener("input", () => {
    const q = QUESTIONS.find((x) => x.id === el.dataset.q);
    const raw = q.type === "number" ? el.value : [...root.querySelectorAll(`[data-q="${q.id}"]:checked`)].map((x) => x.value).join(",");
    const v = parseAnswer(q, raw);
    if (v === undefined) delete a[q.id]; else a[q.id] = v;
    if (q.type === "number") {
      const bad = v === undefined && (raw.trim() !== "" || el.validity.badInput);
      const err = root.querySelector(`#q-${q.id}-error`);
      err.hidden = !bad;
      err.textContent = bad ? (q.any ? "Enter a number." : `Enter a number ${q.zero ? "of 0 or more" : "above 0"}.`) : "";
      el.setAttribute("aria-invalid", bad);
    } else root.querySelector(`[data-unset="${q.id}"]`)?.removeAttribute("hidden");
    update();
  }));
}

/** Figures worked out from the answers: [label, value, note]. */
function figures(need, a) {
  const missingWeights = [a.grip == null && "gripper", a.extra == null && "cables"].filter(Boolean);
  return [
    need.load != null && ["Load on the robot", `${num(need.load)} kg`, missingWeights.length ? `without ${missingWeights.join(" or ")}` : ""],
    need.load != null && ["Payload to look for", `${num(need.target, 1)} kg`, `with ${num(a.margin ?? DEFAULT_MARGIN, 0)}% spare`],
    need.bendMoment != null && ["Wrist moment", `${num(need.bendMoment, 1)} N·m or more`, "measured from the flange"],
    need.seconds != null && ["Time per part", `${num(need.seconds, 1)} s`, `plan for about ${num(need.planSeconds, 1)} s`],
  ].filter(Boolean);
}
const figureList = (rows) => (rows.length ? `<dl class="figs">${rows.map(([k, v, n]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}${n ? `<small>${esc(n)}</small>` : ""}</dd></div>`).join("")}</dl>` : "");

function soFar(s, a, total) {
  const task = TASKS.find((t) => t.id === a.task);
  const types = task?.types.map((t) => typeLabel({ category: t }));
  return `<p class="big-count"><strong>${s.fits.length.toLocaleString("en")}</strong> of ${total.toLocaleString("en")} robots still fit</p>
    ${types?.length ? `<p class="small">Usual types for ${esc(task.label.toLowerCase())}: ${esc(types.join(", "))}.</p>` : ""}
    ${figureList(figures(s.need, a))}
    ${s.reasons.length ? `<h3>Removed so far</h3>${reasonList(s.reasons.slice(0, 5))}` : ""}`;
}
const reasonList = (reasons) => `<ul class="cuts">${reasons.map((r) => `<li><span>${esc(r.label)}</span><b>${r.count}</b></li>`).join("")}</ul>`;

// ---------- result ----------
const checkList = (checks) => `<ul class="why">${checks.map((k) => `<li class="${k.level}"><span class="lvl">${LEVEL[k.level]}</span><span><strong>${esc(k.label)}:</strong> ${esc(k.text)}</span></li>`).join("")}</ul>`;
const ORDER = { fail: 0, warn: 1, unknown: 2, pass: 3, info: 4 };
const byLevel = (checks) => [...checks].sort((x, y) => ORDER[x.level] - ORDER[y.level]);

function robotCard(x, { brandOf, gapKeys, open }) {
  const b = brandOf(x.bot), checks = byLevel(x.checks.filter((k) => !gapKeys.has(k.key)));
  // Special versions, arms sold without a controller and optional axes come with conditions, and those are in the robot's notes.
  const showNotes = x.bot.notes && x.checks.some((k) => (k.key.startsWith("env.") && k.level !== "unknown") || k.key === "supply" || (k.key === "motion" && k.level === "warn"));
  const n = (l) => checks.filter((k) => k.level === l).length;
  const tally = [["ok", n("pass"), "met"], ["caution", n("warn"), "to check"], ["unknown", n("unknown"), "to ask"]]
    .filter(([, k]) => k).map(([cls, k, t]) => `<span class="badge ${cls}">${k} ${t}</span>`).join("");
  return `<li style="${brandStyle(b)}">
    <a class="ranked-link" href="#/robot/${encodeURIComponent(x.bot.id)}"><span class="ranked-main"><span class="brand-tag"><i></i>${esc(b.name)}</span> <strong>${esc(x.bot.model)}</strong> <span class="muted">${esc(typeLabel(x.bot))}</span></span></a>
    <span class="ranked-pin no-print">${pinButton(x.bot.id)}</span>
    <div class="ranked-vals">${esc(keySpec(x.bot))}${x.bot.verify ? ' <span class="verify" title="A value is inferred or the maker\'s documents disagree. See the robot page.">verify</span>' : ""}</div>
    ${checks.length ? `<details${open ? " open" : ""}><summary>${tally || "Notes"}</summary>${checkList(checks)}${showNotes ? `<p class="note"><strong>Notes:</strong> ${esc(x.bot.notes)}</p>` : ""}</details>` : ""}</li>`;
}

function summaryRows(a) {
  return STEPS.map((s, i) => ({ step: i + 1, title: s.title, rows: s.questions.filter((q) => a[q.id] !== undefined).map((q) => [q.label, answerText(q, a[q.id])]) }));
}

/** Plain text for an email or a project file. */
export function resultText(s, a, brandOf) {
  const line = (x) => `- ${brandOf(x.bot).name} ${x.bot.model}: ${keySpec(x.bot)}\n${byLevel(x.checks).map((k) => `    ${LEVEL[k.level]}: ${k.label}, ${k.text}`).join("\n")}\n    Source: ${x.bot.source_url}`;
  return [
    "Robot requirement", ...summaryRows(a).flatMap((g) => g.rows.map(([k, v]) => `- ${k}: ${v}`)),
    ...figures(s.need, a).map(([k, v, n]) => `- ${k}: ${v}${n ? ` (${n})` : ""}`),
    "", `Shortlist (first ${Math.min(FIRST, s.fits.length)} of ${s.fits.length} that fit)`, ...s.fits.slice(0, FIRST).map(line),
    "", CONFIRM_NOTE, "This is a first selection from published data. Simulate the cell, assess the risks of the whole application, and test with real parts before ordering.",
  ].join("\n");
}

function renderResult(root, a, { robots, brandOf, go, reset, onCompare, feedbackForm }) {
  const s = shortlist(robots, a), gapKeys = new Set(s.gaps.map((g) => g.key));
  const answered = Object.keys(a).length;
  const key = [a.part == null && ["part weight", 2], a.reach == null && ["reach", 3]].filter(Boolean);
  let shown = FIRST;
  const alone = s.reasons.filter((r) => r.alone).sort((x, y) => y.alone - x.alone);
  root.innerHTML = `
    <div class="page-head"><h2 tabindex="-1" id="select-title">${!answered ? "No answers yet" : s.fits.length ? `${plural(s.fits.length, "robot fits", "robots fit")} what you told us` : "No robot fits all of this"}</h2>
      <p class="muted">${!answered ? "Every robot still fits. Answer a few questions to get a shortlist." : s.fits.length ? "First come the robots with the fewest open points (to check or to ask), then those the maker names for your task, then the smallest." : "Change the requirement that matters least, or ask a maker about a special version."}</p></div>
    <nav aria-label="Questionnaire steps">${progress(-1, a)}</nav>
    ${s.fits.length && answered ? confirmNote() : ""}
    ${key.length && answered ? `<p class="callout">Without the ${key.map(([t, n]) => `<button type="button" class="link" data-go="${n}">${t}</button>`).join(" and the ")}, this list is only a rough start.</p>` : ""}
    ${!s.fits.length && alone.length ? `<section class="card near"><h3>What stands in the way</h3><ul>${alone.map((r) => `<li>Only <strong>${esc(r.label.toLowerCase())}</strong> rules out ${plural(r.alone, "robot")}.</li>`).join("")}</ul></section>` : ""}
    <div class="ask-grid result-grid">
      <div>
        ${s.gaps.length ? `<p class="callout"><strong>Ask the maker about these.</strong> No fitting robot has a published value here yet: ${esc(s.gaps.map((g) => g.label).join(", "))}.</p>` : ""}
        ${s.fits.length && answered ? `<ol class="ranked" id="fits"></ol><div class="ask-nav no-print"><button type="button" class="btn" data-more></button></div>` : ""}
        ${!answered ? `<p><button type="button" class="btn primary" data-go="1">Start the questions</button></p>` : ""}
        ${s.removed.length ? `<details class="card gone"><summary>${plural(s.removed.length, "robot")} removed, and why</summary>
          <p class="note">A robot is removed only when a published value misses your requirement. One robot can miss several.</p>
          ${reasonList(s.reasons)}<ul class="gone-list">${s.removed.map((x) => `<li><a href="#/robot/${encodeURIComponent(x.bot.id)}">${esc(brandOf(x.bot).name)} ${esc(x.bot.model)}</a> <span class="muted">${esc(x.checks.filter((k) => k.level === "fail").map((k) => `${k.label}: ${k.text}`).join(" · "))}</span></li>`).join("")}</ul></details>` : ""}
      </div>
      <aside class="side">
        <section class="card"><h3>Your requirement</h3>
          ${figureList(figures(s.need, a))}
          ${summaryRows(a).filter((g) => g.rows.length).map((g) => `<div class="sum"><div class="sum-head"><h4>${esc(g.title)}</h4><button type="button" class="link small no-print" data-go="${g.step}">Change</button></div>
            <dl>${g.rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl></div>`).join("")}
          <div class="head-actions no-print">
            ${s.fits.length > 1 && answered ? `<button type="button" class="btn" data-compare>Compare the first ${Math.min(3, s.fits.length)}</button>` : ""}
            ${answered ? `<button type="button" class="btn" data-copy>Copy as text</button><button type="button" class="btn" data-print>Print</button>` : ""}
            <button type="button" class="link small" data-reset>Start again</button>
          </div></section>
        <section class="card"><h3>Before you order</h3>
          <ol class="next"><li><strong>Ask the maker</strong> about every open point.</li><li><strong>Simulate</strong> the cell with the real load, tool and layout.</li>
          <li><strong>Check the wrist properly.</strong> The moment and inertia here are minimums. The maker's load tool gives the real figure.</li>
          <li><strong>Assess the risks</strong> of the whole application, cobot or not.</li><li><strong>Test</strong> with real parts.</li></ol></section>
      </aside>
    </div>
    ${answered ? '<section class="card feedback no-print" id="feedback" aria-label="Feedback"></section>' : ""}`;
  if (answered) renderFeedback(root.querySelector("#feedback"), {
    a, requirement: summaryRows(a).flatMap((g) => g.rows), total: s.fits.length, form: feedbackForm,
    robots: s.fits.slice(0, FIRST).map((x) => `${brandOf(x.bot).name} ${x.bot.model}`),
  });

  const list = root.querySelector("#fits"), more = root.querySelector("[data-more]");
  const draw = () => {
    if (!list) return;
    list.innerHTML = s.fits.slice(0, shown).map((x, n) => robotCard(x, { brandOf, gapKeys, open: n < 3 })).join("");
    const left = s.fits.length - shown;
    more.parentElement.hidden = left <= 0;
    more.textContent = `Show ${Math.min(MORE, left)} more of ${left}`;
    dispatchEvent(new CustomEvent("compare-change"));
  };
  draw();
  more?.addEventListener("click", () => {
    const from = shown;
    shown += MORE;
    draw();
    list.children[from]?.querySelector("a")?.focus();
  });
  root.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => go(b.dataset.go)));
  root.querySelector("[data-reset]").addEventListener("click", reset);
  root.querySelector("[data-print]")?.addEventListener("click", () => print());
  root.querySelector("[data-compare]")?.addEventListener("click", () => onCompare(s.fits.slice(0, 3).map((x) => x.bot.id)));
  root.querySelector("[data-copy]")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    try { await navigator.clipboard.writeText(resultText(s, a, brandOf)); btn.textContent = "Copied"; } catch { btn.textContent = "Copy failed"; }
    setTimeout(() => (btn.textContent = "Copy as text"), 2000);
  });
}
