// Questionnaire rules. Run with: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { derive, evaluate, shortlist, ipLevel } from "../public/js/select/engine.js";
import { STEPS, QUESTIONS, INDUSTRIES, TASKS, readAnswers, writeAnswers, mattersFor } from "../public/js/select/questions.js";
import { feedbackText, formUrl, errorFormUrl } from "../public/js/ui/feedback.js";
import { loadData } from "../scripts/validate.mjs";

const { robots } = loadData();
const bot = (over = {}) => ({ id: "x-1", brand: "x", family: "F", model: "One", category: "articulated", cobot: false, status: "current", axes: 6,
  payload_max_kg: 10, reach_mm: 1000, reach_basis: "not-stated", ...over });
const level = (c, a, key) => evaluate(c, a).find((k) => k.key === key)?.level;
const near = (x, y) => assert.ok(Math.abs(x - y) < 0.01, `${x} is not ${y}`);

test("the worked example: 4 kg part, 3 kg gripper, 150 mm out, 10 a minute", () => {
  const r = derive({ part: 4, grip: 3, dist: 150, ppm: 10 });
  assert.equal(r.load, 7);
  near(r.target, 9.1);
  near(r.bendMoment, 10.3);
  assert.equal(r.seconds, 6);
  near(r.planSeconds, 5.1);
});

test("no answers: every robot fits and nothing is checked", () => {
  const s = shortlist(robots, {});
  assert.equal(s.fits.length, robots.length);
  assert.ok(s.fits.every((x) => x.pass + x.unknown + x.fail === 0));
});

test("a missing value is 'unknown': it never removes a robot and never counts as met", () => {
  const all = { part: 1, grip: 1, dist: 50, side: 10, reach: 500, stroke: 100, mount: "wall", rep: 0.05, ppm: 10, wet: "jets", clean: "5", tmin: 0, tmax: 40,
    env: ["food-grade"], net: ["profinet"], opt: ["vision"], safe: ["safe-zone"] };
  for (const category of ["articulated", "scara", "delta", "palletiser"]) {
    const checks = evaluate(bot({ category, reach_mm: 2000 }), all).filter((k) => !["payload", "reach", "size"].includes(k.key));
    assert.ok(checks.length > 8);
    assert.ok(checks.every((k) => k.level === "unknown"), category + JSON.stringify(checks.filter((k) => k.level !== "unknown")));
  }
});

test("an item missing from a maker's list is unknown, not a failure", () => {
  assert.equal(level(bot({ networks: ["profinet"] }), { net: ["ethercat"] }, "net.ethercat"), "unknown");
  assert.equal(level(bot({ networks: ["profinet"] }), { net: ["profinet"] }, "net.profinet"), "pass");
});

test("payload: over the limit fails, thin margin and above-rated are flagged", () => {
  assert.equal(level(bot(), { part: 10.1 }, "payload"), "fail");
  assert.equal(level(bot(), { part: 10 }, "payload"), "warn");
  assert.equal(level(bot(), { part: 7 }, "payload"), "pass");
  assert.equal(level(bot(), { part: 10, margin: 0 }, "payload"), "pass");
  assert.equal(level(bot({ payload_rated_kg: 5 }), { part: 6 }, "payload"), "warn");
  assert.equal(level(bot(), { grip: 50 }, "payload"), undefined); // no part weight yet
});

test("wrist: bending joints use the distance out, the last joint only the sideways offset", () => {
  const c = bot({ wrist_moment_nm: [26, 26, 11] });
  assert.equal(level(c, { part: 7, dist: 150 }, "moment"), "pass");
  assert.equal(level(c, { part: 7, dist: 350 }, "moment"), "warn"); // 24 of 26
  assert.equal(level(c, { part: 7, dist: 400 }, "moment"), "fail");
  assert.equal(level(c, { part: 7, dist: 50, side: 200 }, "moment"), "fail"); // 13.7 on J6
  assert.equal(level(bot({ category: "scara", wrist_inertia_kgm2: [0.05] }), { part: 2, dist: 100 }, "inertia"), undefined);
  assert.equal(level(bot({ category: "scara", wrist_inertia_kgm2: [0.05] }), { part: 2, side: 200 }, "inertia"), "fail");
  // 6 axes with two values: joint 6 is the one left out, so the second value still bends
  assert.equal(level(bot({ wrist_inertia_kgm2: [0.66, 0.05] }), { part: 7, dist: 100 }, "inertia"), "fail");
});

test("reach: exactly enough is kept but flagged, and a delta counts from its centre", () => {
  assert.equal(level(bot(), { reach: 1001 }, "reach"), "fail");
  assert.equal(level(bot(), { reach: 1000 }, "reach"), "warn");
  assert.equal(level(bot(), { reach: 900 }, "reach"), "pass");
  const delta = bot({ category: "delta" });
  assert.equal(level(delta, { reach: 400 }, "reach"), "pass");
  assert.equal(level(delta, { reach: 600 }, "reach"), "unknown");
  assert.equal(level({ ...delta, reach_basis: "working-diameter" }, { reach: 600 }, "reach"), "fail");
  assert.equal(level(delta, { reach: 1100 }, "reach"), "fail");
});

test("mounting uses the maker's list, and angle mounting leaves a question for walls", () => {
  assert.equal(level(bot({ mounting: ["floor"] }), { mount: "wall" }, "mount"), "fail");
  assert.equal(level(bot({ mounting: ["floor", "angle"] }), { mount: "wall" }, "mount"), "unknown");
  assert.equal(level(bot({ mounting: ["wall"] }), { mount: "wall" }, "mount"), "pass");
});

test("IP codes: immersion is not a jet test, and the wrist counts too", () => {
  assert.equal(ipLevel("IP54", "splash"), "pass");
  assert.equal(ipLevel("IP20", "splash"), "fail");
  assert.equal(ipLevel("IP65", "jets"), "pass");
  assert.equal(ipLevel("IP67", "jets"), "warn");
  assert.equal(ipLevel("IP54", "jets"), "fail");
  assert.equal(ipLevel("IP69K", "washdown"), "pass");
  assert.equal(ipLevel("IP67", "washdown"), "fail");
  assert.equal(level(bot({ ip_body: ["IP65"], ip_wrist: ["IP20"] }), { wet: "splash" }, "wet"), "fail");
});

test("explosion protection: a stated robot comes first, and is told to be confirmed", () => {
  const a = { task: "painting", env: ["explosion-proof"], part: 5 };
  const s = shortlist([bot({ id: "x-plain" }), bot({ id: "x-paint", payload_max_kg: 15, application: ["painting"], environments: ["explosion-proof"] })], a);
  assert.equal(s.fits[0].bot.id, "x-paint");
  assert.match(s.fits[0].checks.find((k) => k.key === "env.explosion-proof").text, /Confirm the zone/);
  assert.equal(level(bot({ environments: ["esd"] }), { env: ["esd", "explosion-proof"] }, "env.explosion-proof"), "unknown");
  assert.equal(level(bot({ environments: ["esd"] }), { env: ["esd"] }, "env.esd"), "pass");
});

test("a use the maker states counts even on a robot sold for one job", () =>
  assert.equal(level(bot({ application: ["painting"], uses: ["painting", "dispensing"] }), { task: "dispensing" }, "task"), "pass"));

test("cycle time never removes a robot and is never 'met'", () => {
  for (const ppm of [1, 30, 500]) for (const c of robots) assert.ok(!["fail", "pass"].includes(level(c, { ppm }, "ppm")));
});

test("the task only adds a point to check", () => {
  for (const t of TASKS) assert.equal(shortlist(robots, { task: t.id }).removed.length, 0);
  assert.equal(level(bot({ category: "scara" }), { task: "arc-welding" }, "task"), "warn");
  assert.equal(level(bot({ application: ["painting"] }), { task: "palletising" }, "task"), "warn");
});

test("industry never changes the result", () => {
  const ids = (a) => shortlist(robots, a).fits.map((x) => x.bot.id);
  for (const i of INDUSTRIES) assert.deepEqual(ids({ ind: i.id, part: 4, reach: 800 }), ids({ part: 4, reach: 800 }));
});

test("people nearby keeps cobots only", () => assert.ok(shortlist(robots, { people: "yes" }).fits.every((x) => x.bot.cobot)));

test("order: fewer open points, then fewer to check, then smaller", () => {
  const bots = [bot({ id: "x-big", payload_max_kg: 20, repeat_mm: 0.02 }), bot({ id: "x-ask" }), bot({ id: "x-tight", payload_max_kg: 5, repeat_mm: 0.02 }), bot({ id: "x-small", repeat_mm: 0.02 })];
  assert.deepEqual(shortlist(bots, { part: 5, rep: 0.05 }).fits.map((x) => x.bot.id), ["x-small", "x-big", "x-ask", "x-tight"]);
});

test("a robot with little published data does not lead over one with a single point to check", () => {
  const full = { repeat_mm: 0.02, mounting: ["floor"], ip_body: ["IP67"], wrist_moment_nm: [30, 30, 10], wrist_inertia_kgm2: [2, 2, 1] };
  const s = shortlist([bot({ id: "x-thin" }), bot({ id: "x-full", ...full })], { part: 5, dist: 50, rep: 0.05, mount: "floor", wet: "jets" });
  assert.deepEqual(s.fits.map((x) => [x.bot.id, x.warn, x.unknown]), [["x-full", 1, 0], ["x-thin", 0, 5]]);
});

test("with equal open points, a robot the maker names for the task comes first", () => {
  const s = shortlist([bot(), bot({ id: "x-named", payload_max_kg: 15, uses: ["machine-tending"] })], { task: "machine-tending", part: 5 });
  assert.equal(s.fits[0].bot.id, "x-named");
});

test("a robot far larger than the load is kept, but goes below one that suits it", () => {
  const s = shortlist([bot({ id: "x-huge", payload_max_kg: 200 }), bot({ id: "x-ask" })], { part: 5 });
  assert.deepEqual(s.fits.map((x) => [x.bot.id, x.warn]), [["x-ask", 0], ["x-huge", 1]]);
});

test("something no fitting robot publishes is reported once as a gap", () => {
  const s = shortlist([bot(), bot({ id: "x-2" })], { env: ["esd"], part: 1 });
  assert.deepEqual(s.gaps.map((g) => g.key), ["env.esd"]);
});

test("removal reasons count robots, and those removed by one rule only", () => {
  const s = shortlist([bot({ payload_max_kg: 1 }), bot({ id: "x-2", payload_max_kg: 1, reach_mm: 100 })], { part: 5, reach: 500 });
  assert.equal(s.fits.length, 0);
  assert.deepEqual(s.reasons.map((r) => [r.key, r.count, r.alone]), [["payload", 2, 1], ["reach", 1, 0]]);
});

test("answers survive the page address; bad values are dropped", () => {
  const a = { ind: "food", task: "packing", part: 0.5, side: 0, tmin: -20, net: ["profinet", "ethercat"] };
  assert.deepEqual(readAnswers(new URLSearchParams(writeAnswers(a))), a);
  assert.deepEqual(readAnswers(new URLSearchParams("part=-3&reach=abc&ind=nope&net=x,profinet&margin=0")), { margin: 0, net: ["profinet"] });
});

test("question ids are unique, and notes point to real industries and tasks", () => {
  assert.equal(new Set(QUESTIONS.map((q) => q.id)).size, QUESTIONS.length);
  const ids = new Set([...INDUSTRIES, ...TASKS].map((x) => x.id));
  for (const q of QUESTIONS) for (const k of Object.keys(q.matters || {})) assert.ok(ids.has(k), `${q.id}: ${k}`);
  assert.equal(mattersFor(STEPS[4].questions[1], { ind: "food" }).length, 1);
});

test("feedback holds what was typed, and the answer code brings the same requirement back", () => {
  const a = { task: "packing", part: 2 };
  const data = { a, requirement: [["Heaviest part", "2 kg"]], robots: ["X One"], total: 3 };
  const text = feedbackText({ job: "Boxes", missing: " " }, data);
  assert.ok(text.includes("Boxes") && text.includes("- X One") && !text.includes("missing or wrong"));
  assert.deepEqual(readAnswers(new URLSearchParams(text.split("Answer code: ")[1])), a);
  assert.ok(!feedbackText({ job: "Boxes" }, { ...data, include: false }).includes("Heaviest part"));
});

test("the feedback form link carries the requirement in place of TEST", () => {
  const data = { a: { part: 2 }, requirement: [["Heaviest part", "2 kg & more"]], robots: ["X One"], total: 3 };
  const base = "https://docs.google.com/forms/d/e/abc/viewform?usp=pp_url";
  const u = new URL(formUrl(`${base}&entry.11=Yes&entry.22=TEST`, data));
  assert.ok(u.searchParams.get("entry.22").includes("- Heaviest part: 2 kg & more\n") && u.searchParams.get("entry.22").includes("X One"));
  assert.equal(u.searchParams.get("entry.11"), "Yes");
  const long = formUrl(`${base}&entry.22=TEST`, { ...data, requirement: [["Q", "x".repeat(9000)]] });
  assert.ok(long.length < 6000 && new URL(long).searchParams.get("entry.22").includes("Answer code: part=2"));
  for (const bad of ["", undefined, base, "https://evil.example/forms/?entry.2=TEST", "javascript:alert(1)", "http://docs.google.com/forms/?entry.2=TEST"]) assert.equal(formUrl(bad, data), null);
});

test("arms sold without a controller, optional fourth axes and flat-moving deltas are flagged", () => {
  const level = (over, a, key) => evaluate(bot(over), a).find((k) => k.key === key)?.level;
  assert.equal(level({ notes: "Robot mechanics only; it can be combined with any control platform." }, {}, "supply"), "warn");
  assert.equal(level({ notes: "Robot mechanics without motors or controller. Article 1." }, {}, "supply"), "warn");
  assert.equal(level({ notes: "Good mechanics." }, {}, "supply"), undefined);
  const three = { category: "delta", axes: 3 };
  assert.equal(level({ ...three, notes: "Three axes, or four with the rotational axis." }, { motion: "turn" }, "motion"), "warn");
  assert.equal(level({ ...three, notes: "Three axes, or four with the optional rotation axis (stated)." }, { motion: "turn" }, "motion"), "warn");
  assert.equal(level(three, { motion: "turn" }, "motion"), "fail");
  assert.equal(level({ category: "delta", axes: 2 }, {}, "motion"), "warn");
  assert.equal(level({ category: "delta", axes: 2 }, { motion: "straight" }, "motion"), "fail");
});

test("the error report opens the same form", () => {
  const u = new URL(errorFormUrl("https://docs.google.com/forms/d/e/abc/viewform?usp=pp_url&entry.22=TEST"));
  assert.ok(u.searchParams.get("entry.22").startsWith("Error report\nRobot:"));
  assert.equal(errorFormUrl(""), null);
});

test("the start page opens on the questionnaire", () => {
  const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
  assert.ok(html.includes('id="view-select"') && html.includes('href="#/select"'));
});
