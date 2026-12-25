// Selection rules. Pure functions: no page access, so tests/select.test.mjs can cover them.
//
// Every rule returns a level:
//   pass     the published value meets the requirement
//   warn     it meets it, with something to check
//   fail     a published value rules the robot out. The only level that removes a robot
//   unknown  the maker's value is missing: "ask the maker". Never removes a robot, never counts as met
//   info     worth knowing, neither met nor missed
// A list a maker publishes (networks, options, environments) may be incomplete, so an item that is not
// on it is unknown, not fail. Mounting positions are the exception: makers list the allowed ones.
import { num, maxPayload, REACH_BASIS } from "../util.js";
import { TASKS, optionLabel } from "./questions.js";

export const G = 9.81;
export const DEFAULT_MARGIN = 30;  // %, rule of thumb
export const REACH_EDGE = 0.9;     // needing more than 90% of the published reach is flagged
export const CYCLE_RESERVE = 0.85; // plan for 85% of the time available, to leave room for stoppages
export const OVERSIZE = 5;         // a payload this many times the target is a point to check, so big robots don't outrank ones that suit the job

/** Numbers worked out from the answers. null when the answers needed are missing. */
export function derive(a) {
  const margin = 1 + (a.margin ?? DEFAULT_MARGIN) / 100;
  const load = a.part == null ? null : a.part + (a.grip ?? 0) + (a.extra ?? 0);
  const d = (a.dist ?? 0) / 1000, s = (a.side ?? 0) / 1000;
  const hasArm = load != null && a.dist != null;
  const hasSide = load != null && a.side != null;
  return {
    margin, load,
    target: load == null ? null : load * margin,
    // The load as a single point, measured from the flange. The wrist joints sit behind the flange and
    // the load has its own size, so the true figures are higher: these are minimums.
    bendMoment: hasArm ? load * G * Math.hypot(d, s) : null,
    rollMoment: hasSide ? load * G * s : null,
    bendInertia: hasArm ? load * (d * d + s * s) : null,
    rollInertia: hasSide ? load * s * s : null,
    seconds: a.ppm ? 60 / a.ppm : null,
    planSeconds: a.ppm ? (60 / a.ppm) * CYCLE_RESERVE : null,
  };
}

const res = (key, label, level, text) => ({ key, label, level, text });
const ASK = "not published, ask the maker";

function typeCheck(c, a) {
  const task = TASKS.find((t) => t.id === a.task);
  if (!task || task.id === "other") return null;
  const label = "Task", name = task.label.toLowerCase();
  const soldFor = { welding: ["arc-welding", "spot-welding"], painting: ["painting"], education: [] };
  if (c.uses?.includes(task.id)) return res("task", label, "pass", `the maker lists ${name}`);
  if (c.application) {
    return c.application.some((x) => soldFor[x]?.includes(task.id))
      ? res("task", label, "pass", `sold for ${c.application.join(", ")}`)
      : res("task", label, "warn", `the maker sells this model for ${c.application.join(", ")}`);
  }
  return task.types.includes(c.category)
    ? res("task", label, "pass", `a usual robot type for ${name}`)
    : res("task", label, "warn", `not the usual robot type for ${name}`);
}

// Two facts the data keeps only in its notes, in these fixed phrases.
const OPTIONAL_TURN = /Three axes, or four with the (optional rotation|rotational) axis/;
const MECHANICS_ONLY = /^Robot mechanics (only|without)/;

/** Some makers sell the arm alone, so the buyer must find a controller for it. */
const supplyCheck = (c) => (MECHANICS_ONLY.test(c.notes)
  ? res("supply", "Supply", "warn", "sold as robot mechanics. Plan a separate controller, and ask if motors are included") : null);

function axesCheck(c, a) {
  const need = { straight: 3, turn: 4, tilt: 5 }[a.motion];
  const label = "Movement";
  if (!need) return c.axes === 2 ? res("motion", label, "warn", "2 axes, so it moves in one vertical plane only") : null;
  if (need === 4 && c.axes === 3 && OPTIONAL_TURN.test(c.notes)) return res("motion", label, "warn", "3 axes. Turning needs the maker's optional fourth axis");
  if (c.axes < need) return res("motion", label, "fail", `${c.axes} axes, ${need} or more needed`);
  if (a.motion === "tilt" && c.axes === 5) return res("motion", label, "warn", "5 axes, so it can't reach every angle");
  return res("motion", label, "pass", `${c.axes} axes`);
}

function payloadCheck(c, a, r) {
  if (r.load == null) return null;
  const label = "Payload", max = maxPayload(c), rated = c.payload_rated_kg;
  const kg = (v) => `${num(v)} kg`;
  if (max == null) return res("payload", label, "unknown", ASK);
  if (r.load > max) return res("payload", label, "fail", `${kg(max)}, but the load is ${kg(r.load)}`);
  if (rated != null && r.load > rated) return res("payload", label, "warn", `${kg(r.load)} is above the rated ${kg(rated)}. The ${kg(max)} maximum has conditions`);
  if (max < r.target) return res("payload", label, "warn", `${kg(max)} carries ${kg(r.load)}, but with less spare than you asked for`);
  return res("payload", label, "pass", `${kg(max)} for ${kg(r.load)}`);
}

/** Published wrist limits run from joint 4 outwards. The last one is the flange's own rotation, the others bend. */
function wristCheck(c, r, { key, label, field, unit, digits, bend, roll }) {
  const articulated = c.category === "articulated";
  if (bend == null && roll == null) return null;
  if (!articulated && roll == null) return null; // a straight-down tool puts no load on the other types' one wrist axis
  const limits = c[field];
  if (!limits) {
    // SCARA, delta and palletising makers normally limit inertia, not moment.
    if (!articulated && field === "wrist_moment_nm") return null;
    return res(key, label, "unknown", ASK);
  }
  // Some makers leave out the flange rotation; then every published value is a bending joint.
  const rollAt = !articulated || limits.length >= Math.min(c.axes, 6) - 3 ? limits.length - 1 : -1;
  const loads = limits.map((limit, i) => ({ limit, joint: `J${4 + i}`, need: i === rollAt ? roll : bend })).filter((x) => x.need != null);
  if (!loads.length) return null;
  const worst = loads.reduce((m, x) => (x.need / x.limit > m.need / m.limit ? x : m));
  const text = `at least ${num(worst.need, digits)} of ${num(worst.limit, digits)} ${unit} on ${worst.joint}`;
  if (worst.need > worst.limit) return res(key, label, "fail", text);
  if (worst.need * r.margin > worst.limit) return res(key, label, "warn", `${text}, with less spare than you asked for`);
  return res(key, label, "pass", text);
}

function reachCheck(c, a) {
  if (a.reach == null) return null;
  const label = "Reach", mm = (v) => `${num(v, 0)} mm`;
  if (c.category === "delta") {
    // Delta makers usually give the working diameter, so only half counts from the centre.
    const half = c.reach_mm / 2;
    if (half >= a.reach) return res("reach", label, half * REACH_EDGE < a.reach ? "warn" : "pass", `at least ${mm(half)} from the centre`);
    if (c.reach_basis === "not-stated" && c.reach_mm >= a.reach) return res("reach", label, "unknown", `${mm(c.reach_mm)}, but ask the maker if that is the diameter`);
    return res("reach", label, "fail", `${mm(c.reach_mm)}${c.reach_basis === "working-diameter" ? " across" : ""}, ${mm(a.reach)} from the centre needed`);
  }
  if (c.reach_mm < a.reach) return res("reach", label, "fail", `${mm(c.reach_mm)}, ${mm(a.reach)} needed`);
  if (c.reach_mm * REACH_EDGE < a.reach) return res("reach", label, "warn", `${mm(c.reach_mm)}, so your furthest point is near its limit`);
  return res("reach", label, "pass", `${mm(c.reach_mm)} (${REACH_BASIS[c.reach_basis]})`);
}

function strokeCheck(c, a) {
  if (a.stroke == null || c.category !== "scara") return null;
  if (!c.stroke_mm) return res("stroke", "Vertical travel", "unknown", ASK);
  const max = Math.max(...c.stroke_mm);
  return res("stroke", "Vertical travel", max >= a.stroke ? "pass" : "fail", `${num(max, 0)} mm, ${num(a.stroke, 0)} mm needed`);
}

function mountCheck(c, a) {
  if (!a.mount) return null;
  const label = "Mounting", want = optionLabel("mount", a.mount).toLowerCase();
  if (!c.mounting) return res("mount", label, "unknown", ASK);
  if (c.mounting.includes(a.mount)) return res("mount", label, "pass", want);
  if (a.mount !== "floor" && c.mounting.includes("angle")) return res("mount", label, "unknown", `angle mounting is listed. Ask the maker about ${want}`);
  return res("mount", label, "fail", `the maker lists ${c.mounting.join(", ")} only`);
}

function repeatCheck(c, a) {
  if (a.rep == null) return null;
  if (c.repeat_mm == null) return res("rep", "Repeatability", "unknown", ASK);
  return res("rep", "Repeatability", c.repeat_mm <= a.rep ? "pass" : "fail", `±${num(c.repeat_mm, 3)} mm, ±${num(a.rep, 3)} mm needed`);
}

function cycleCheck(c, r) {
  if (r.seconds == null) return null;
  const label = "Speed";
  if (c.cycle_s == null) return res("ppm", label, "unknown", "no cycle time published. Ask the maker, and simulate it");
  const test = `${num(c.cycle_s)} s in the maker's test (${c.cycle_test})`;
  return c.cycle_s > r.planSeconds
    ? res("ppm", label, "warn", `${test}, and you have about ${num(r.planSeconds, 1)} s`)
    : res("ppm", label, "info", `${test}. Simulate your own move`);
}

function peopleCheck(c, a) {
  if (a.people !== "yes") return null;
  return c.cobot ? res("people", "People nearby", "pass", "sold for collaborative use. Still needs a risk assessment")
    : res("people", "People nearby", "fail", "not sold for collaborative use");
}

/** Does one IP code cover the need? IP codes are separate tests: 7 (immersion) and 9 (hot high pressure)
 *  don't include the water-jet tests 5 and 6 unless the maker gives both codes. */
export function ipLevel(code, need) {
  const m = /^IP(\d)(\d)/.exec(code);
  if (!m) return "unknown";
  const solid = +m[1], water = +m[2];
  if (need === "splash") return solid >= 5 && water >= 4 ? "pass" : "fail";
  if (need === "jets") return solid < 5 || water < 5 ? "fail" : water <= 6 ? "pass" : "warn";
  return water === 9 ? "pass" : "fail"; // washdown
}
const RANK = { pass: 0, warn: 1, fail: 2 };
const bestIp = (codes, need) => codes.map((c) => ipLevel(c, need)).sort((x, y) => RANK[x] - RANK[y])[0];

function ipCheck(c, a) {
  if (!a.wet || a.wet === "dry") return null;
  const label = "Protection";
  if (!c.ip_body) return res("wet", label, "unknown", c.environments?.includes("washdown") ? "the maker names wet use, but gives no rating here. Ask for it" : ASK);
  const body = bestIp(c.ip_body, a.wet), wrist = c.ip_wrist ? bestIp(c.ip_wrist, a.wet) : null;
  const level = wrist && RANK[wrist] > RANK[body] ? wrist : body;
  const codes = `${c.ip_body.join(" or ")} body${c.ip_wrist ? `, ${c.ip_wrist.join(" or ")} wrist` : ""}`;
  if (level === "warn") return res("wet", label, "warn", `${codes}. That isn't a water-jet rating, so confirm it`);
  if (level === "pass" && c.ip_body.length > 1) return res("wet", label, "pass", `${codes}. Confirm which version has it`);
  return res("wet", label, level, codes);
}

function cleanCheck(c, a) {
  if (!a.clean || a.clean === "none") return null;
  if (c.cleanroom_iso == null) return res("clean", "Cleanroom", "unknown", c.environments?.includes("cleanroom") ? "a cleanroom version exists. Ask the maker for its class" : ASK);
  const ok = c.cleanroom_iso <= Number(a.clean);
  return res("clean", "Cleanroom", ok ? "pass" : "fail", `ISO class ${c.cleanroom_iso} version, class ${a.clean} needed`);
}

function tempCheck(c, a) {
  if (a.tmin == null && a.tmax == null) return null;
  const label = "Temperature", lo = c.temp_min_c, hi = c.temp_max_c;
  const range = `${lo ?? "?"} to ${hi ?? "?"} °C`;
  if ((a.tmin != null && lo != null && a.tmin < lo) || (a.tmax != null && hi != null && a.tmax > hi)) return res("temp", label, "fail", `allowed ${range}`);
  if ((a.tmin != null && lo == null) || (a.tmax != null && hi == null)) return res("temp", label, "unknown", ASK);
  return res("temp", label, "pass", `allowed ${range}`);
}

/** One result per item asked for, so each can be met or unknown on its own. */
const listChecks = (c, a, qid, field, met) => (a[qid] || []).map((id) => {
  const label = optionLabel(qid, id);
  return c[field]?.includes(id) ? res(`${qid}.${id}`, label, "pass", met) : res(`${qid}.${id}`, label, "unknown", `not stated, ask the maker`);
});

/** Explosion protection is certified per model, zone and country, so a published claim still needs confirming. */
const confirmExplosion = (k) => (k.key === "env.explosion-proof" && k.level === "pass"
  ? { ...k, text: "the maker states protection. Confirm the zone and certificate for this model and country" } : k);

function sizeNote(c, r) {
  const max = maxPayload(c);
  return r.target && max > r.target * OVERSIZE ? res("size", "Size", "warn", "much larger than this load needs") : null;
}

export function evaluate(c, a, r = derive(a)) {
  return [
    typeCheck(c, a), axesCheck(c, a), payloadCheck(c, a, r),
    wristCheck(c, r, { key: "moment", label: "Wrist moment", field: "wrist_moment_nm", unit: "N·m", digits: 1, bend: r.bendMoment, roll: r.rollMoment }),
    wristCheck(c, r, { key: "inertia", label: "Wrist inertia", field: "wrist_inertia_kgm2", unit: "kg·m²", digits: 4, bend: r.bendInertia, roll: r.rollInertia }),
    reachCheck(c, a), strokeCheck(c, a), mountCheck(c, a), repeatCheck(c, a), cycleCheck(c, r),
    peopleCheck(c, a), ipCheck(c, a), cleanCheck(c, a), tempCheck(c, a),
    ...listChecks(c, a, "env", "environments", "the maker offers this model or a version for it").map(confirmExplosion),
    ...listChecks(c, a, "net", "networks", "supported, may be an option"),
    ...listChecks(c, a, "opt", "options", "offered by the maker"),
    ...listChecks(c, a, "safe", "safety_functions", "offered by the maker"),
    supplyCheck(c),
    c.status === "legacy" ? res("status", "Availability", "warn", "discontinued by the maker") : null,
    sizeNote(c, r),
  ].filter(Boolean);
}

/**
 * Sort all robots against the answers.
 *  fits      not ruled out, best first: fewest open points (cautions plus unknowns, so a robot
 *           with little published data can't lead), then fewest cautions, then those the maker names for the task, then the smallest
 *  removed   ruled out by at least one published value
 *  gaps      things asked for that no fitting robot has a value for. Shown once, not on every robot
 *  reasons   per rule: how many robots it removed, and how many it alone removed
 */
export function shortlist(robots, a) {
  const r = derive(a);
  const all = robots.map((bot) => {
    const checks = evaluate(bot, a, r);
    const n = (level) => checks.filter((x) => x.level === level).length;
    return { bot, checks, pass: n("pass"), warn: n("warn"), fail: n("fail"), unknown: n("unknown") };
  });
  const fits = all.filter((x) => !x.fail), removed = all.filter((x) => x.fail);
  const stated = (x) => (x.bot.uses?.includes(a.task) ? 1 : 0);
  const size = (x) => maxPayload(x.bot) ?? Infinity;
  const open = (x) => x.warn + x.unknown;
  fits.sort((x, y) => open(x) - open(y) || x.warn - y.warn || stated(y) - stated(x) || size(x) - size(y) || x.bot.reach_mm - y.bot.reach_mm || x.bot.id.localeCompare(y.bot.id));

  const seen = new Map();
  for (const { checks } of fits) for (const k of checks) {
    const s = seen.get(k.key) ?? { key: k.key, label: k.label, n: 0, unknown: 0 };
    s.n++; if (k.level === "unknown") s.unknown++;
    seen.set(k.key, s);
  }
  const gaps = fits.length > 1 ? [...seen.values()].filter((s) => s.n === fits.length && s.unknown === s.n).map(({ key, label }) => ({ key, label })) : [];

  const by = new Map();
  for (const x of removed) for (const k of x.checks) if (k.level === "fail") {
    const s = by.get(k.key) ?? { key: k.key, label: k.label, count: 0, alone: 0 };
    s.count++; if (x.fail === 1) s.alone++;
    by.set(k.key, s);
  }
  return { need: r, fits, removed, gaps, reasons: [...by.values()].sort((x, y) => y.count - x.count) };
}
