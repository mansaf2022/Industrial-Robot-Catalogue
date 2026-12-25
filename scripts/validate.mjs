// Loads data/*.csv, converts types using schema.json, and validates.
// Run directly:  node scripts/validate.mjs     (exit code 1 if there are errors)
// Used by build.mjs through the exported functions. No dependencies.
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { linkScope } from "../public/js/ui/control.js";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const schema = JSON.parse(readFileSync(join(ROOT, "schema.json"), "utf8"));
export const COLUMNS = Object.keys(schema.properties);
export const controllerSchema = JSON.parse(readFileSync(join(ROOT, "controllers.schema.json"), "utf8"));
const outsideSchema = JSON.parse(readFileSync(join(ROOT, "outside-controllers.schema.json"), "utf8"));
const linkSchema = JSON.parse(readFileSync(join(ROOT, "control-links.schema.json"), "utf8"));
const NOT_BRAND_FILES = ["brands.csv", "controllers.csv", "outside-controllers.csv", "control-links.csv"];
/** Facts a robot takes over from its controllers. */
export const FROM_CONTROLLER = ["networks", "options", "safety_functions", "safety_standards"];
const BRAND_COLUMNS = ["id", "name", "country", "website", "colour_hex"];

// ---------- CSV ----------
export function parseCSV(text) {
  text = text.replace(/^\uFEFF/, "");
  const rows = [];
  let row = [], field = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  const nonEmpty = rows.filter((r) => r.some((v) => v.trim() !== ""));
  if (!nonEmpty.length) return { header: [], records: [] };
  const header = nonEmpty[0].map((h) => h.trim());
  const records = nonEmpty.slice(1).map((r, n) => ({ line: n + 2, cells: Object.fromEntries(header.map((h, i) => [h, (r[i] ?? "").trim()])) }));
  return { header, records };
}

export function toCSV(rows, columns) {
  const esc = (v) => {
    if (v == null) return "";
    const s = Array.isArray(v) ? v.join("|") : String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [columns.join(","), ...rows.map((r) => columns.map((c) => esc(r[c])).join(","))].join("\r\n") + "\r\n";
}

// ---------- type conversion (driven by the schema) ----------
function coerceScalar(v, type) {
  if (type === "number" || type === "integer") { const n = Number(v); return v !== "" && !Number.isNaN(n) ? n : v; }
  if (type === "boolean") { const s = v.toLowerCase(); return ["true", "yes", "1"].includes(s) ? true : ["false", "no", "0"].includes(s) ? false : v; }
  return v;
}
export function coerce(cells, sch = schema) {
  const rec = {};
  for (const [k, raw] of Object.entries(cells)) {
    if (raw === "") continue;
    const p = sch.properties[k];
    if (!p) { rec[k] = raw; continue; } // unknown column -> additionalProperties error
    if (p.type === "array") rec[k] = raw.split("|").map((s) => s.trim()).filter(Boolean).map((s) => coerceScalar(s, p.items?.type));
    else rec[k] = coerceScalar(raw, p.type);
  }
  return rec;
}

// ---------- minimal JSON Schema validator (subset listed in schema.json) ----------
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + "T00:00:00Z")) && new Date(s + "T00:00:00Z").toISOString().startsWith(s);
const isUri = (s) => { try { return ["http:", "https:"].includes(new URL(s).protocol); } catch { return false; } };
function typeOk(t, v) {
  if (t === "integer") return Number.isInteger(v);
  if (t === "number") return typeof v === "number" && Number.isFinite(v);
  if (t === "array") return Array.isArray(v);
  if (t === "object") return v && typeof v === "object" && !Array.isArray(v);
  return typeof v === t;
}
export function check(s, v, path, errs) {
  if (s.allOf) s.allOf.forEach((sub) => check(sub, v, path, errs));
  if (s.if) { const e = []; check(s.if, v, path, e); if (!e.length && s.then) check(s.then, v, path, errs); }
  if (s.const !== undefined && v !== s.const) errs.push(`${path}: must be "${s.const}"`);
  if (s.enum && !s.enum.includes(v)) errs.push(`${path}: "${v}" is not one of ${s.enum.join(", ")}`);
  if (s.type && !typeOk(s.type, v)) { errs.push(`${path}: expected ${s.type}, got "${v}"`); return; }
  if (typeOk("object", v) && (s.properties || s.required)) {
    for (const r of s.required || []) if (v[r] === undefined) errs.push(`${path ? path + "." : ""}${r}: required`);
    for (const [k, val] of Object.entries(v)) {
      if (s.properties?.[k]) check(s.properties[k], val, k, errs);
      else if (s.additionalProperties === false) errs.push(`${k}: unknown column`);
    }
  }
  if (Array.isArray(v)) {
    if (s.minItems != null && v.length < s.minItems) errs.push(`${path}: needs at least ${s.minItems} item(s)`);
    if (s.maxItems != null && v.length > s.maxItems) errs.push(`${path}: at most ${s.maxItems} item(s)`);
    if (s.items) v.forEach((x, i) => check(s.items, x, `${path}[${i}]`, errs));
  }
  if (typeof v === "string") {
    if (s.minLength != null && v.length < s.minLength) errs.push(`${path}: empty`);
    if (s.pattern && !new RegExp(s.pattern).test(v)) errs.push(`${path}: "${v}" does not match ${s.pattern}`);
    if (s.format === "date" && !isDate(v)) errs.push(`${path}: "${v}" is not a YYYY-MM-DD date`);
    if (s.format === "uri" && !isUri(v)) errs.push(`${path}: "${v}" is not an http(s) URL`);
  }
  if (typeof v === "number") {
    if (s.minimum != null && v < s.minimum) errs.push(`${path}: ${v} < ${s.minimum}`);
    if (s.exclusiveMinimum != null && v <= s.exclusiveMinimum) errs.push(`${path}: must be > ${s.exclusiveMinimum}`);
    if (s.maximum != null && v > s.maximum) errs.push(`${path}: ${v} > ${s.maximum}`);
  }
}

// ---------- load everything ----------
export function loadData(dataDir = join(ROOT, "data")) {
  const errors = [], warnings = [];
  const brandsFile = join(dataDir, "brands.csv");
  const b = parseCSV(readFileSync(brandsFile, "utf8"));
  for (const c of BRAND_COLUMNS) if (!b.header.includes(c)) errors.push(`brands.csv: missing column ${c}`);
  const brands = b.records.map(({ line, cells }) => {
    if (!/^[a-z0-9-]+$/.test(cells.id)) errors.push(`brands.csv:${line}: bad id "${cells.id}"`);
    if (!/^#[0-9a-fA-F]{6}$/.test(cells.colour_hex)) errors.push(`brands.csv:${line}: colour_hex must be #RRGGBB`);
    if (cells.website && !isUri(cells.website)) errors.push(`brands.csv:${line}: website is not a URL`);
    return { id: cells.id, name: cells.name, country: cells.country, website: cells.website, colour_hex: cells.colour_hex };
  });
  const brandIds = new Set(brands.map((x) => x.id));

  const robots = [];
  const files = readdirSync(dataDir).filter((f) => f.endsWith(".csv") && !NOT_BRAND_FILES.includes(f) && !f.startsWith("_"));
  for (const file of files) {
    const { header, records } = parseCSV(readFileSync(join(dataDir, file), "utf8"));
    for (const h of header) if (!COLUMNS.includes(h)) errors.push(`${file}: unknown column "${h}"`);
    for (const { line, cells } of records) {
      const rec = coerce(cells);
      const where = `${file}:${line}${rec.id ? ` (${rec.id})` : ""}`;
      const errs = [];
      check(schema, rec, "", errs);
      if (rec.brand && !brandIds.has(rec.brand)) errs.push(`brand "${rec.brand}" is not in brands.csv`);
      if (rec.brand && file !== rec.brand + ".csv") errs.push(`brand "${rec.brand}" is in the wrong file (expected ${rec.brand}.csv)`);
      errs.push(...ruleErrors(rec));
      if (rec.id && rec.brand && !rec.id.startsWith(rec.brand + "-")) errs.push(`id must start with "${rec.brand}-"`);
      errs.forEach((e) => errors.push(`${where}: ${e}`));
      warnings.push(...rangeWarnings(rec).map((w) => `${where}: ${w}`));
      robots.push({ ...rec, _where: where });
    }
  }
  const seen = new Map();
  for (const c of robots) {
    if (!c.id) continue;
    if (seen.has(c.id)) errors.push(`duplicate id "${c.id}" in ${seen.get(c.id)} and ${c._where}`);
    else seen.set(c.id, c._where);
  }
  const controllers = loadControllers(dataDir, brandIds, errors);
  const known = new Set(controllers.map((c) => controllerKey(c.brand, c.name)));
  const unknown = new Set(robots.flatMap((r) => (r.controller || []).map((n) => controllerKey(r.brand, n))).filter((k) => !known.has(k)));
  unknown.forEach((k) => warnings.push(`controllers.csv: no row for ${k}`));
  const outside = loadTable(dataDir, "outside-controllers.csv", outsideSchema, errors, sharedRuleErrors);
  const links = loadTable(dataDir, "control-links.csv", linkSchema, errors, (l) => linkErrors(l, { brandIds, robots, outside }));
  return { brands, controllers, outside, links, robots: robots.map(({ _where, ...c }) => c), errors, warnings };
}

// ---------- controllers ----------
const controllerKey = (brand, name) => `${brand} ${name}`;

function loadControllers(dataDir, brandIds, errors) {
  const file = "controllers.csv";
  const { header, records } = parseCSV(readFileSync(join(dataDir, file), "utf8"));
  for (const h of header) if (!controllerSchema.properties[h]) errors.push(`${file}: unknown column "${h}"`);
  const seen = new Set();
  return records.map(({ line, cells }) => {
    const rec = coerce(cells, controllerSchema);
    const errs = [];
    check(controllerSchema, rec, "", errs);
    if (rec.brand && !brandIds.has(rec.brand)) errs.push(`brand "${rec.brand}" is not in brands.csv`);
    const key = controllerKey(rec.brand, rec.name);
    if (seen.has(key)) errs.push(`duplicate controller "${key}"`);
    seen.add(key);
    errs.push(...sharedRuleErrors(rec));
    errs.forEach((e) => errors.push(`${file}:${line}: ${e}`));
    return rec;
  });
}

// ---------- outside controllers and control links ----------
function loadTable(dataDir, file, sch, errors, rules) {
  const { header, records } = parseCSV(readFileSync(join(dataDir, file), "utf8"));
  for (const h of header) if (!sch.properties[h]) errors.push(`${file}: unknown column "${h}"`);
  const seen = new Set();
  return records.map(({ line, cells }) => {
    const rec = coerce(cells, sch);
    const errs = [];
    check(sch, rec, "", errs);
    if (seen.has(rec.id)) errs.push(`duplicate id "${rec.id}"`);
    seen.add(rec.id);
    errs.push(...rules(rec));
    errs.forEach((e) => errors.push(`${file}:${line} (${rec.id}): ${e}`));
    return rec;
  });
}

/** Every name in a link must exist, so that a typo can't quietly drop robots from its scope. */
export function linkErrors(link, { brandIds, robots, outside }) {
  const e = sharedRuleErrors(link);
  if (!brandIds.has(link.brand)) e.push(`brand "${link.brand}" is not in brands.csv`);
  const mine = robots.filter((r) => r.brand === link.brand);
  const known = {
    controllers: mine.flatMap((r) => r.controller || []), families: mine.map((r) => r.family), robots: mine.map((r) => r.id),
    excluded_families: mine.map((r) => r.family), outside_controllers: outside.map((o) => o.id),
  };
  for (const [k, names] of Object.entries(known)) for (const n of link[k] || []) if (!names.includes(n)) e.push(`${k}: "${n}" is not in the data`);
  if (link.route === "built-in" && link.outside_controllers) e.push("outside_controllers: not for route built-in");
  if (link.route !== "built-in" && !link.outside_controllers && !(link.route === "commands" && link.networks)) e.push("outside_controllers: needed, unless the source names only the network of a PLC that sends commands");
  if (link.route !== "drives" && link.maker_controller_stays === false) e.push(`route ${link.route} always needs the maker's controller`);
  if (link.excluded_families && !link.excluded_note) e.push("excluded_families needs excluded_note");
  if (link.robots_not_stated) {
    if (link.controllers || link.families || link.robots || link.excluded_families) e.push("robots_not_stated can't be used with a scope");
    if (!link.verify) e.push("robots_not_stated needs verify=true");
  } else if (!mine.some((r) => linkScope(link, r) === "in")) e.push("no robot is in its scope");
  return e;
}

/** The robot with its controllers' networks, options and safety facts added to its own. */
export function withController(robot, controllers) {
  const mine = controllers.filter((c) => c.brand === robot.brand && robot.controller?.includes(c.name));
  const out = { ...robot };
  for (const k of FROM_CONTROLLER) {
    const all = [...new Set([robot, ...mine].flatMap((x) => x[k] || []))];
    if (all.length) out[k] = all;
  }
  return out;
}

// ---------- rules that schema.json can't express (these fail the build) ----------
function sharedRuleErrors(c) {
  const e = [];
  if (c.temp_min_c != null && c.temp_max_c != null && c.temp_min_c >= c.temp_max_c) e.push("temp_min_c is not below temp_max_c");
  if (c.verify === true && !c.notes) e.push("verify=true needs a reason in notes");
  return e;
}
export function ruleErrors(c) {
  const e = sharedRuleErrors(c);
  if (c.payload_rated_kg == null && c.payload_max_kg == null) e.push("needs payload_rated_kg or payload_max_kg");
  if (c.payload_rated_kg != null && c.payload_max_kg != null && c.payload_max_kg < c.payload_rated_kg) e.push("payload_max_kg is below payload_rated_kg");
  if (c.cycle_s != null && !c.cycle_test) e.push("cycle_s needs cycle_test (the move and load it was measured with)");
  if (c.collab_speed_mms != null && c.cobot !== true) e.push("collab_speed_mms is only for cobots");
  return e;
}

// ---------- plausibility warnings (do not fail the build) ----------
export function rangeWarnings(c, now = new Date()) {
  const w = [];
  const pay = c.payload_max_kg ?? c.payload_rated_kg;
  if (pay > 2500) w.push(`payload ${pay} kg looks implausible`);
  if (c.reach_mm != null && (c.reach_mm < 100 || c.reach_mm > 5000)) w.push(`reach_mm ${c.reach_mm} outside 100-5000`);
  if (c.repeat_mm != null && (c.repeat_mm < 0.003 || c.repeat_mm > 0.6)) w.push(`repeat_mm ${c.repeat_mm} outside 0.003-0.6`);
  if (c.mass_kg != null && c.mass_kg < pay) w.push(`mass_kg ${c.mass_kg} is below the payload`);
  if (c.wrist_moment_nm && c.wrist_inertia_kgm2 && c.wrist_moment_nm.length !== c.wrist_inertia_kgm2.length) w.push("wrist moment and inertia cover a different number of axes");
  if (c.category === "scara" && !c.stroke_mm) w.push("SCARA with no stroke_mm");
  if (c.checked && /^\d{4}-\d{2}-\d{2}$/.test(c.checked)) {
    const months = (now - new Date(c.checked + "T00:00:00Z")) / (30.44 * 864e5);
    if (months > 18) w.push(`checked ${c.checked} is older than 18 months`);
    if (months < -0.5) w.push(`checked ${c.checked} is in the future`);
  }
  return w;
}

/** How often each optional field is filled, per brand, in percent. */
export function fieldCoverage(brands, robots) {
  const fields = COLUMNS.filter((k) => !schema.required.includes(k) && !["notes", "variants", "application"].includes(k));
  const pct = (rows, k) => (rows.length ? `${Math.round((100 * rows.filter((r) => r[k] != null).length) / rows.length)}%` : "-");
  const lines = [`${"field".padEnd(20)}${brands.map((b) => b.id.padStart(18)).join("")}${"all".padStart(8)}`];
  for (const k of fields) lines.push(`${k.padEnd(20)}${brands.map((b) => pct(robots.filter((r) => r.brand === b.id), k).padStart(18)).join("")}${pct(robots, k).padStart(8)}`);
  return lines.join("\n");
}

// ---------- coverage report ----------
export function coverage(brands, robots) {
  const cats = schema.properties.category.enum;
  const lines = [`${"brand".padEnd(14)}${cats.map((c) => c.padStart(12)).join("")}${"total".padStart(8)}${"verify".padStart(9)}  oldest checked`];
  for (const b of brands) {
    const mine = robots.filter((c) => c.brand === b.id);
    if (!mine.length) { lines.push(`${b.id.padEnd(14)}  (no robots yet)`); continue; }
    const v = mine.filter((c) => c.verify).length;
    const oldest = mine.map((c) => c.checked).filter(Boolean).sort()[0] || "-";
    lines.push(`${b.id.padEnd(14)}${cats.map((cat) => String(mine.filter((c) => c.category === cat).length || "").padStart(12)).join("")}${String(mine.length).padStart(8)}${(Math.round((100 * v) / mine.length) + "%").padStart(9)}  ${oldest}`);
  }
  const v = robots.filter((c) => c.verify).length;
  lines.push(`${"TOTAL".padEnd(14)}${cats.map((cat) => String(robots.filter((c) => c.category === cat).length).padStart(12)).join("")}${String(robots.length).padStart(8)}${((robots.length ? Math.round((100 * v) / robots.length) : 0) + "%").padStart(9)}`);
  return lines.join("\n");
}

export function report({ errors, warnings }) {
  warnings.forEach((w) => console.warn("WARN  " + w));
  errors.forEach((e) => console.error("ERROR " + e));
  console.log(`\n${errors.length} error(s), ${warnings.length} warning(s)`);
}

// ---------- CLI ----------
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const data = loadData();
  console.log(coverage(data.brands, data.robots) + "\n");
  if (process.argv.includes("--fields")) console.log(fieldCoverage(data.brands, data.robots.map((r) => withController(r, data.controllers))) + "\n");
  report(data);
  process.exit(data.errors.length ? 1 : 0);
}
