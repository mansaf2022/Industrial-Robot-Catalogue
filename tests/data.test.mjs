// Data rules, finder filters and spec text. Run with: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { loadData, ruleErrors, rangeWarnings, check, coerce, schema, controllerSchema, withController, linkErrors, FROM_CONTROLLER } from "../scripts/validate.mjs";
import { inCategory, maxPayload, payloadText } from "../public/js/util.js";
import { applyFilters, emptyFilters } from "../public/js/ui/filters.js";
import { specRows, missing } from "../public/js/ui/detail.js";
import { controlCard, linkScope } from "../public/js/ui/control.js";

const cells = {
  id: "x-1", brand: "x", family: "F", model: "One", category: "articulated", cobot: "false", status: "current", axes: "6",
  payload_max_kg: "10", reach_mm: "1000", reach_basis: "not-stated", source_url: "https://example.com/a", checked: "2026-12-23", verify: "false",
};
const bot = (over = {}) => ({ ...coerce(cells), ...over });
const schemaErrors = (r) => { const e = []; check(schema, r, "", e); return e; };
const filter = (bots, over) => applyFilters(bots, { ...emptyFilters(), ...over }, "all", () => ({ name: "X" })).map((c) => c.id);

test("the real data loads with no errors", () => {
  const { robots, errors } = loadData();
  assert.deepEqual(errors, []);
  assert.ok(robots.length > 0);
});

test("a complete row passes the schema", () => assert.deepEqual(schemaErrors(bot()), []));

test("a row without a source, or with an unknown column, fails", () => {
  const { source_url, ...noSource } = bot();
  assert.ok(schemaErrors(noSource).some((e) => e.includes("source_url")));
  assert.ok(schemaErrors(bot({ colour: "red" })).some((e) => e.includes("colour")));
});

test("lists are split and converted to numbers", () => assert.deepEqual(coerce({ wrist_moment_nm: "26|26|11" }).wrist_moment_nm, [26, 26, 11]));

test("payload rules", () => {
  assert.deepEqual(ruleErrors(bot()), []);
  assert.equal(ruleErrors(bot({ payload_max_kg: undefined })).length, 1);
  assert.equal(ruleErrors(bot({ payload_rated_kg: 12 })).length, 1);
});

test("cycle time needs its test move, verify needs a reason, collaborative speed needs a cobot", () => {
  assert.equal(ruleErrors(bot({ cycle_s: 0.4 })).length, 1);
  assert.equal(ruleErrors(bot({ verify: true })).length, 1);
  assert.equal(ruleErrors(bot({ collab_speed_mms: 1000 })).length, 1);
  assert.equal(ruleErrors(bot({ collab_speed_mms: 1000, cobot: true })).length, 0);
});

test("implausible values warn", () => {
  const now = new Date("2026-12-24");
  assert.deepEqual(rangeWarnings(bot(), now), []);
  assert.equal(rangeWarnings(bot({ reach_mm: 14410 }), now).length, 1);
  assert.equal(rangeWarnings(bot({ mass_kg: 1 }), now).length, 1);
  assert.equal(rangeWarnings(bot(), new Date("2029-01-01")).length, 1);
});

test("a cobot is listed under Cobots and under its mechanical type", () => {
  const c = bot({ cobot: true });
  assert.ok(inCategory(c, "cobot") && inCategory(c, "articulated") && inCategory(c, "all"));
  assert.ok(!inCategory(bot(), "cobot"));
});

test("payload text says which figure the maker publishes", () => {
  assert.equal(payloadText(bot()), "10 max");
  assert.equal(payloadText(bot({ payload_rated_kg: 5 })), "5 rated, 10 max");
  assert.equal(maxPayload(bot({ payload_max_kg: undefined, payload_rated_kg: 5 })), 5);
});

test("payload and reach needed keep robots that are exactly at the limit", () => {
  const bots = [bot(), bot({ id: "x-2", payload_max_kg: 9.9 }), bot({ id: "x-3", reach_mm: 999 })];
  assert.deepEqual(filter(bots, { pay: 10, reach: 1000 }), ["x-1"]);
});

test("a range filter leaves out robots with no published value", () => {
  const bots = [bot({ repeat_mm: 0.02 }), bot({ id: "x-2" })];
  assert.deepEqual(filter(bots, { ranges: { repeat: [0.01, 0.05] } }), ["x-1"]);
});

test("search covers cobot and variant names", () => {
  const bots = [bot({ cobot: true }), bot({ id: "x-2", variants: ["One Food"] })];
  assert.deepEqual(filter(bots, { q: "cobot" }), ["x-1"]);
  assert.deepEqual(filter(bots, { q: "food" }), ["x-2"]);
});

test("unpublished values are listed as missing and never shown as a spec", () => {
  const labels = specRows(bot()).map(([k]) => k);
  assert.ok(!labels.includes("Repeatability"));
  assert.ok(missing(bot()).includes("repeatability"));
  assert.ok(!missing(bot({ repeat_mm: 0.02 })).includes("repeatability"));
});

test("a robot takes over its own controllers' facts, without repeats, and nobody else's", () => {
  const controllers = [
    { brand: "x", name: "C1", networks: ["profinet"], options: ["vision"] },
    { brand: "x", name: "C2", networks: ["ethercat"] },
    { brand: "y", name: "C1", networks: ["cc-link"] },
  ];
  const r = withController(bot({ controller: ["C1"], options: ["vision", "force-sensing"] }), controllers);
  assert.deepEqual(r.networks, ["profinet"]);
  assert.deepEqual(r.options, ["vision", "force-sensing"]);
  assert.ok(!("safety_functions" in r));
});

test("robots and controllers use the same words for shared fields", () => {
  for (const k of FROM_CONTROLLER) assert.deepEqual(schema.properties[k].items, controllerSchema.properties[k].items, k);
});

test("a temperature range must run from low to high", () => {
  assert.equal(ruleErrors(bot({ temp_min_c: 0, temp_max_c: 45 })).length, 0);
  assert.equal(ruleErrors(bot({ temp_min_c: 45, temp_max_c: 0 })).length, 1);
});

const link = (over = {}) => ({ id: "l", brand: "x", method: "M", route: "commands", maker_controller_stays: true, controllers: ["C1"], outside_controllers: ["o"], source_url: "https://example.com/l", checked: "2026-12-25", verify: false, ...over });
const outside = [{ id: "o", maker: "Acme", name: "P1", kind: "plc" }];

test("a control link reaches only the robots that meet every part of its scope", () => {
  const r = bot({ controller: ["C1"] });
  assert.equal(linkScope(link(), r), "in");
  assert.equal(linkScope(link(), bot()), null); // the robot's controller isn't known
  assert.equal(linkScope(link({ brand: "y" }), r), null);
  assert.equal(linkScope(link({ families: ["G"] }), r), null);
  assert.equal(linkScope(link({ robots: ["x-2"] }), r), null);
  assert.equal(linkScope(link({ excluded_families: ["F"] }), r), "excluded");
});

test("a control link with an unknown name, no robots or a wrong route fails", () => {
  const ctx = { brandIds: new Set(["x"]), robots: [bot({ controller: ["C1"] })], outside };
  assert.deepEqual(linkErrors(link(), ctx), []);
  assert.ok(linkErrors(link({ controllers: ["C1", "C9"] }), ctx).some((e) => e.includes("C9")));
  assert.ok(linkErrors(link({ outside_controllers: ["nope"] }), ctx).some((e) => e.includes("nope")));
  assert.ok(linkErrors(link({ excluded_families: ["F"], excluded_note: "no" }), ctx).some((e) => e.includes("no robot")));
  assert.ok(linkErrors(link({ maker_controller_stays: false }), ctx).length);
  assert.ok(linkErrors(link({ route: "built-in" }), ctx).length);
  const { outside_controllers, ...anyPlc } = link();
  assert.ok(linkErrors(anyPlc, ctx).length);
  assert.deepEqual(linkErrors({ ...anyPlc, networks: ["cc-link"] }, ctx), []);
  assert.match(controlCard(bot({ controller: ["C1"] }), [{ ...anyPlc, networks: ["cc-link"] }], outside), /A PLC on this network/);
  const { controllers, ...open } = link({ robots_not_stated: true, verify: true, notes: "why" });
  assert.deepEqual(linkErrors(open, ctx), []);
  assert.ok(linkErrors({ ...open, verify: false }, ctx).length);
  assert.equal(linkScope(open, bot()), "ask");
  assert.match(controlCard(bot(), [open], outside), /None recorded yet[\s\S]*Ask about: M/);
});

test("the robot page says when the maker's controller is still needed, and never reads no link as impossible", () => {
  const r = bot({ controller: ["C1"] });
  assert.match(controlCard(r, [link()], outside), /Still needed: C1/);
  assert.match(controlCard(r, [link({ route: "drives", maker_controller_stays: false })], outside), /Not needed/);
  assert.match(controlCard(bot(), [link()], outside), /None recorded yet/);
  assert.match(controlCard(r, [link({ excluded_families: ["F"], excluded_note: "Not for F." })], outside), /Not for F\./);
});
